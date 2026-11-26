import { PDFDocument } from 'pdf-lib';
import { decodeHeicToBitmap, isHeicFile } from './wasmImageCodecs.ts';
import { sanitizeSvgMarkup } from './mediaSecurity.ts';

export type PdfPageSize = 'a4' | 'letter' | 'fit';
export type PdfOrientation = 'auto' | 'portrait' | 'landscape';
export type PdfMarginPreset = 'none' | 'small' | 'medium';
export type PdfFitMode = 'contain' | 'cover';

export interface ImagesToPdfOptions {
  pageSize: PdfPageSize;
  orientation: PdfOrientation;
  margin: PdfMarginPreset;
  fitMode: PdfFitMode;
  filename?: string;
}

export interface PdfPageLayout {
  pageWidth: number;
  pageHeight: number;
  drawX: number;
  drawY: number;
  drawWidth: number;
  drawHeight: number;
}

const PAGE_DIMENSIONS_PT: Record<'a4' | 'letter', { w: number; h: number }> = {
  a4: { w: 595.28, h: 841.89 },
  letter: { w: 612, h: 792 },
};

const MARGIN_PT: Record<PdfMarginPreset, number> = {
  none: 0,
  small: 24,
  medium: 48,
};

/**
 * Pure PDF page geometry calculator (in PDF points, 72 pt = 1 in).
 */
export function computePdfPageLayout(
  imgWidth: number,
  imgHeight: number,
  options: Pick<ImagesToPdfOptions, 'pageSize' | 'orientation' | 'margin' | 'fitMode'>
): PdfPageLayout {
  const safeW = Math.max(1, imgWidth);
  const safeH = Math.max(1, imgHeight);
  const margin = MARGIN_PT[options.margin] ?? 24;

  if (options.pageSize === 'fit') {
    const pageWidth = safeW + margin * 2;
    const pageHeight = safeH + margin * 2;
    return {
      pageWidth,
      pageHeight,
      drawX: margin,
      drawY: margin,
      drawWidth: safeW,
      drawHeight: safeH,
    };
  }

  const base = PAGE_DIMENSIONS_PT[options.pageSize] || PAGE_DIMENSIONS_PT.a4;
  const isImgLandscape = safeW > safeH;
  const useLandscape =
    options.orientation === 'landscape' ||
    (options.orientation === 'auto' && isImgLandscape);

  const pageWidth = useLandscape ? base.h : base.w;
  const pageHeight = useLandscape ? base.w : base.h;
  const availW = Math.max(16, pageWidth - margin * 2);
  const availH = Math.max(16, pageHeight - margin * 2);

  const scale =
    options.fitMode === 'cover'
      ? Math.max(availW / safeW, availH / safeH)
      : Math.min(availW / safeW, availH / safeH);

  const drawWidth = safeW * scale;
  const drawHeight = safeH * scale;
  const drawX = (pageWidth - drawWidth) / 2;
  const drawY = (pageHeight - drawHeight) / 2;

  return {
    pageWidth,
    pageHeight,
    drawX,
    drawY,
    drawWidth,
    drawHeight,
  };
}

function isSvgFile(file: File): boolean {
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return mime === 'image/svg+xml' || ext === 'svg';
}

async function rasterizeViaHtmlImage(blob: Blob, fallbackName: string): Promise<Uint8Array> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`Unable to decode image ${fallbackName} for PDF export.`));
      el.src = objectUrl;
    });
    const w = Math.max(1, Math.min(8192, img.naturalWidth || img.width || 1024));
    const h = Math.max(1, Math.min(8192, img.naturalHeight || img.height || 1024));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable for PDF embedding.');
    ctx.drawImage(img, 0, 0, w, h);
    const pngBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    if (!pngBlob) throw new Error(`Failed to rasterize ${fallbackName} for PDF.`);
    return new Uint8Array(await pngBlob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function rasterizeToCleanPng(file: File): Promise<Uint8Array> {
  if (isSvgFile(file)) {
    const rawSvg = await file.text();
    const safeSvg = sanitizeSvgMarkup(rawSvg);
    if (!safeSvg) {
      throw new Error(`SVG file ${file.name} contained no renderable vector content.`);
    }
    const cleanSvgBlob = new Blob([safeSvg], { type: 'image/svg+xml;charset=utf-8' });
    return await rasterizeViaHtmlImage(cleanSvgBlob, file.name);
  }

  try {
    const bmp = isHeicFile(file)
      ? await decodeHeicToBitmap(file)
      : await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable for PDF embedding.');
      ctx.drawImage(bmp, 0, 0);
      const pngBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
      if (!pngBlob) throw new Error(`Failed to rasterize ${file.name} for PDF.`);
      return new Uint8Array(await pngBlob.arrayBuffer());
    } finally {
      bmp.close();
    }
  } catch {
    return await rasterizeViaHtmlImage(file, file.name);
  }
}

async function prepareEmbeddableImageBytes(
  file: File
): Promise<{ kind: 'png' | 'jpg'; bytes: Uint8Array }> {
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';

  if (mime === 'image/jpeg' || mime === 'image/jpg' || ext === 'jpg' || ext === 'jpeg') {
    return { kind: 'jpg', bytes: new Uint8Array(await file.arrayBuffer()) };
  }
  if (mime === 'image/png' || ext === 'png') {
    return { kind: 'png', bytes: new Uint8Array(await file.arrayBuffer()) };
  }

  // Transcode WebP / AVIF / BMP / GIF / SVG / HEIC into a clean PNG buffer locally via canvas
  return { kind: 'png', bytes: await rasterizeToCleanPng(file) };
}

/**
 * Compiles ordered local image files into a single multi-page PDF document entirely in browser memory.
 */
export async function buildImagesToPdf(
  files: File[],
  options: ImagesToPdfOptions,
  onProgress?: (pct: number, label: string) => void
): Promise<{
  blob: Blob;
  url: string;
  filename: string;
  pageCount: number;
  sizeBytes: number;
}> {
  if (!files || files.length === 0) {
    throw new Error('Select at least 1 image to export as PDF.');
  }

  const pdfDoc = await PDFDocument.create();
  pdfDoc.setCreator('Stator Local Media Studio');
  pdfDoc.setProducer('Stator (pdf-lib)');

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.(Math.round((i / files.length) * 85), `Embedding ${file.name} (${i + 1}/${files.length})`);

    const prepared = await prepareEmbeddableImageBytes(file);
    let embedded;
    try {
      embedded =
        prepared.kind === 'png'
          ? await pdfDoc.embedPng(prepared.bytes)
          : await pdfDoc.embedJpg(prepared.bytes);
    } catch {
      // Fallback for palette/interlaced/OxiPNG or non-baseline JPEGs unsupported by pdf-lib directly
      const cleanPng = await rasterizeToCleanPng(file);
      embedded = await pdfDoc.embedPng(cleanPng);
    }

    const layout = computePdfPageLayout(embedded.width, embedded.height, options);
    const page = pdfDoc.addPage([layout.pageWidth, layout.pageHeight]);
    page.drawImage(embedded, {
      x: layout.drawX,
      y: layout.drawY,
      width: layout.drawWidth,
      height: layout.drawHeight,
    });
  }

  onProgress?.(92, 'Finalizing PDF stream…');
  const pdfBytes = await pdfDoc.save();
  const safeCopy = new Uint8Array(pdfBytes);
  const blob = new Blob([safeCopy.buffer as ArrayBuffer], { type: 'application/pdf' });
  const rawName = (options.filename || `stator_images_${files.length}_pages`).trim();
  const cleanName = rawName.toLowerCase().endsWith('.pdf') ? rawName : `${rawName}.pdf`;

  onProgress?.(100, 'PDF Ready');
  return {
    blob,
    url: URL.createObjectURL(blob),
    filename: cleanName,
    pageCount: files.length,
    sizeBytes: blob.size,
  };
}
