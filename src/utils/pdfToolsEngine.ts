import { PDFDocument, degrees } from 'pdf-lib';
import JSZip from 'jszip';

export interface PdfPageOp {
  /** 0-based page index in the source PDF */
  pageIndex: number;
  /** Additional clockwise rotation in degrees (0, 90, 180, 270) */
  rotationDeg: number;
}

export interface PdfPageThumb {
  pageNumber: number; // 1-based
  pageIndex: number; // 0-based
  previewUrl: string;
  width: number;
  height: number;
}

/**
 * Pure parser for page range strings like "1-3, 5, 7-9" into sorted unique 1-based page numbers.
 */
export function parsePageRangeExpression(expr: string, totalPages: number): number[] {
  const maxP = Math.max(1, Math.floor(totalPages));
  const clean = (expr || '').trim();
  if (!clean) {
    return Array.from({ length: maxP }, (_, i) => i + 1);
  }
  const selected = new Set<number>();
  for (const token of clean.split(',')) {
    const part = token.trim();
    if (!part) continue;
    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/);
    if (rangeMatch) {
      let start = Math.max(1, Math.min(maxP, parseInt(rangeMatch[1], 10)));
      let end = Math.max(1, Math.min(maxP, parseInt(rangeMatch[2], 10)));
      if (start > end) [start, end] = [end, start];
      for (let p = start; p <= end; p++) selected.add(p);
    } else if (/^\d+$/.test(part)) {
      const p = parseInt(part, 10);
      if (p >= 1 && p <= maxP) selected.add(p);
    }
  }
  return Array.from(selected).sort((a, b) => a - b);
}

/**
 * Merges multiple PDF files 100% locally using pdf-lib.
 */
export async function mergePdfFiles(
  files: File[]
): Promise<{ blob: Blob; url: string; totalPages: number; filename: string }> {
  if (files.length === 0) throw new Error('Add at least one PDF file to merge.');
  const merged = await PDFDocument.create();
  for (const file of files) {
    const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
    const indices = src.getPageIndices();
    const copied = await merged.copyPages(src, indices);
    copied.forEach((p) => merged.addPage(p));
  }
  const bytes = await merged.save();
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  return {
    blob,
    url: URL.createObjectURL(blob),
    totalPages: merged.getPageCount(),
    filename: `stator_merged_${files.length}files.pdf`,
  };
}

/**
 * Rebuilds a PDF by extracting, reordering, and/or rotating specific pages.
 */
export async function rebuildPdfPages(
  file: File,
  pageOps: PdfPageOp[]
): Promise<{ blob: Blob; url: string; pageCount: number; filename: string }> {
  if (pageOps.length === 0) throw new Error('Select at least one page to keep.');
  const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const maxIdx = src.getPageCount() - 1;
  const validOps = pageOps.filter((op) => op.pageIndex >= 0 && op.pageIndex <= maxIdx);
  const copied = await out.copyPages(
    src,
    validOps.map((op) => op.pageIndex)
  );
  copied.forEach((page, i) => {
    const extraRot = ((validOps[i].rotationDeg % 360) + 360) % 360;
    if (extraRot !== 0) {
      const existing = page.getRotation().angle;
      page.setRotation(degrees((existing + extraRot) % 360));
    }
    out.addPage(page);
  });

  const bytes = await out.save();
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const stem = file.name.replace(/\.pdf$/i, '') || 'document';
  return {
    blob,
    url: URL.createObjectURL(blob),
    pageCount: out.getPageCount(),
    filename: `${stem}_edited.pdf`,
  };
}

async function loadPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  // Configure self-hosted Vite module worker cleanly (CSP worker-src 'self' blob:)
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url
    ).toString();
  }
  return pdfjs;
}

/**
 * Generates visual thumbnails for all pages in a PDF using pdfjs-dist locally.
 */
export async function renderPdfThumbnails(
  file: File,
  maxPages: number = 40
): Promise<{ totalPages: number; thumbs: PdfPageThumb[] }> {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const totalPages = doc.numPages;
  const count = Math.min(totalPages, maxPages);
  const thumbs: PdfPageThumb[] = [];

  for (let p = 1; p <= count; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 0.42 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(40, Math.round(viewport.width));
    canvas.height = Math.max(40, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.8));
      if (blob) {
        thumbs.push({
          pageNumber: p,
          pageIndex: p - 1,
          previewUrl: URL.createObjectURL(blob),
          width: canvas.width,
          height: canvas.height,
        });
      }
    }
    page.cleanup();
  }

  await (doc as unknown as { destroy?: () => Promise<void> }).destroy?.();
  return { totalPages, thumbs };
}

/**
 * Renders selected PDF pages to crisp PNG, JPEG, or WebP images and packages them into a ZIP.
 */
export async function exportPdfPagesAsImages(
  file: File,
  pageNumbers: number[],
  scale: 1 | 2,
  mime: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png',
  onProgress?: (pct: number) => void
): Promise<{ images: Array<{ name: string; blob: Blob; url: string }>; zipBlob: Blob; zipFilename: string }> {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const validPages = pageNumbers.filter((p) => p >= 1 && p <= doc.numPages);
  const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
  const stem = file.name.replace(/\.pdf$/i, '') || 'pdf';

  const zip = new JSZip();
  const images: Array<{ name: string; blob: Blob; url: string }> = [];

  for (let i = 0; i < validPages.length; i++) {
    const pageNum = validPages[i];
    const page = await doc.getPage(pageNum);
    const viewport = page.getViewport({ scale: scale * 1.5 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(64, Math.round(viewport.width));
    canvas.height = Math.max(64, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas } as any).promise;
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, 0.92));
      if (blob) {
        const name = `${stem}_page_${String(pageNum).padStart(3, '0')}.${ext}`;
        images.push({ name, blob, url: URL.createObjectURL(blob) });
        zip.file(name, await blob.arrayBuffer());
      }
    }
    page.cleanup();
    onProgress?.(Math.round(((i + 1) / Math.max(1, validPages.length)) * 100));
  }

  await (doc as unknown as { destroy?: () => Promise<void> }).destroy?.();
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return {
    images,
    zipBlob,
    zipFilename: `${stem}_pages_${ext}.zip`,
  };
}
