import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib';

// ---------------------------------------------------------------------------
// 1. PIXEL-BY-PIXEL VISUAL IMAGE DIFF QA ENGINE
// ---------------------------------------------------------------------------

export interface ImageDiffOptions {
  /** Per-channel Euclidean tolerance (0..80) below which pixels count as matching */
  tolerance: number;
  highlightRgb: [number, number, number];
  dimUnchanged: boolean;
}

export interface DiffRegionBox {
  x: number;
  y: number;
  w: number;
  h: number;
  changedPct: number;
}

export interface ImageDiffReport {
  width: number;
  height: number;
  totalPixels: number;
  changedPixels: number;
  diffPercent: number;
  mse: number;
  psnrDb: number;
  maxDelta: number;
  diffRegions: DiffRegionBox[];
  heatmapRgba: Uint8ClampedArray;
}

/**
 * Clusters changed pixels into tight axis-aligned bounding boxes using coarse-grid BFS
 * so nearby sub-pixel shifts collapse into one actionable defect region.
 */
export function clusterDiffRegions(
  changedMask: Uint8Array,
  width: number,
  height: number,
  cellSize?: number,
  maxRegions: number = 24
): DiffRegionBox[] {
  if (width <= 0 || height <= 0) return [];
  const totalPixels = width * height;
  const cell = Math.max(4, Math.min(16, cellSize ?? Math.max(4, Math.floor(Math.min(width, height) / 64))));
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const active = new Uint8Array(cols * rows);

  for (let cy = 0; cy < rows; cy++) {
    const y0 = cy * cell;
    const y1 = Math.min(height, y0 + cell);
    for (let cx = 0; cx < cols; cx++) {
      const x0 = cx * cell;
      const x1 = Math.min(width, x0 + cell);
      let found = false;
      for (let y = y0; y < y1 && !found; y++) {
        const rowOff = y * width;
        for (let x = x0; x < x1; x++) {
          if (changedMask[rowOff + x]) {
            found = true;
            break;
          }
        }
      }
      if (found) active[cy * cols + cx] = 1;
    }
  }

  const visited = new Uint8Array(cols * rows);
  const regions: DiffRegionBox[] = [];
  const queue: number[] = [];

  for (let sy = 0; sy < rows; sy++) {
    for (let sx = 0; sx < cols; sx++) {
      const start = sy * cols + sx;
      if (!active[start] || visited[start]) continue;
      visited[start] = 1;
      queue.length = 0;
      queue.push(start);

      let minX = width;
      let minY = height;
      let maxX = -1;
      let maxY = -1;
      let clusterPixels = 0;

      for (let head = 0; head < queue.length; head++) {
        const idx = queue[head];
        const cx = idx % cols;
        const cy = (idx - cx) / cols;

        const x0 = cx * cell;
        const y0 = cy * cell;
        const x1 = Math.min(width, x0 + cell);
        const y1 = Math.min(height, y0 + cell);

        for (let y = y0; y < y1; y++) {
          const rowOff = y * width;
          for (let x = x0; x < x1; x++) {
            if (changedMask[rowOff + x]) {
              clusterPixels++;
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }

        // 8-neighborhood connects diagonal UI edges cleanly
        for (let dy = -1; dy <= 1; dy++) {
          const ny = cy + dy;
          if (ny < 0 || ny >= rows) continue;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = cx + dx;
            if (nx < 0 || nx >= cols) continue;
            const nIdx = ny * cols + nx;
            if (active[nIdx] && !visited[nIdx]) {
              visited[nIdx] = 1;
              queue.push(nIdx);
            }
          }
        }
      }

      if (clusterPixels > 0 && maxX >= minX && maxY >= minY) {
        regions.push({
          x: minX,
          y: minY,
          w: maxX - minX + 1,
          h: maxY - minY + 1,
          changedPct: Number(((clusterPixels / totalPixels) * 100).toFixed(3)),
        });
      }
    }
  }

  regions.sort((a, b) => b.changedPct - a.changedPct);
  return regions.slice(0, maxRegions);
}

export function buildImageDiffQaJson(
  report: ImageDiffReport,
  meta?: { before?: string; after?: string; tolerance?: number }
) {
  return {
    schema: 'stator.visual-qa.v1',
    before: meta?.before ?? null,
    after: meta?.after ?? null,
    dimensions: { width: report.width, height: report.height },
    tolerance: meta?.tolerance ?? null,
    psnrDb: report.psnrDb,
    mse: report.mse,
    changedPct: report.diffPercent,
    changedPixels: report.changedPixels,
    maxChannelDelta: report.maxDelta,
    diffRegions: report.diffRegions,
  };
}

/**
 * Compares two same-sized RGBA pixel buffers, returning PSNR, changed-pixel %, and a visual heatmap buffer.
 */
export function computePixelImageDiff(
  rgbaA: Uint8ClampedArray,
  rgbaB: Uint8ClampedArray,
  width: number,
  height: number,
  options: ImageDiffOptions
): ImageDiffReport {
  const totalPixels = Math.max(1, width * height);
  const heatmapRgba = new Uint8ClampedArray(width * height * 4);
  const changedMask = new Uint8Array(width * height);
  const tol = Math.max(0, options.tolerance);
  const [hr, hg, hb] = options.highlightRgb;

  let changedPixels = 0;
  let sumSq = 0;
  let maxDelta = 0;

  for (let i = 0; i < totalPixels; i++) {
    const p = i * 4;
    const dr = rgbaA[p] - rgbaB[p];
    const dg = rgbaA[p + 1] - rgbaB[p + 1];
    const db = rgbaA[p + 2] - rgbaB[p + 2];
    const da = rgbaA[p + 3] - rgbaB[p + 3];

    sumSq += (dr * dr + dg * dg + db * db) / 3;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db + da * da * 0.25);
    if (dist > maxDelta) maxDelta = dist;

    if (dist > tol) {
      changedPixels++;
      changedMask[i] = 1;
      const intensity = Math.min(1, 0.45 + (dist / 255) * 0.55);
      heatmapRgba[p] = Math.round(hr * intensity + rgbaB[p] * (1 - intensity) * 0.2);
      heatmapRgba[p + 1] = Math.round(hg * intensity + rgbaB[p + 1] * (1 - intensity) * 0.2);
      heatmapRgba[p + 2] = Math.round(hb * intensity + rgbaB[p + 2] * (1 - intensity) * 0.2);
      heatmapRgba[p + 3] = 255;
    } else if (options.dimUnchanged) {
      const luma = Math.round(0.299 * rgbaA[p] + 0.587 * rgbaA[p + 1] + 0.114 * rgbaA[p + 2]);
      const dim = Math.round(luma * 0.28 + 14);
      heatmapRgba[p] = dim;
      heatmapRgba[p + 1] = dim;
      heatmapRgba[p + 2] = dim;
      heatmapRgba[p + 3] = 255;
    } else {
      heatmapRgba[p] = rgbaA[p];
      heatmapRgba[p + 1] = rgbaA[p + 1];
      heatmapRgba[p + 2] = rgbaA[p + 2];
      heatmapRgba[p + 3] = rgbaA[p + 3];
    }
  }

  const mse = sumSq / totalPixels;
  const psnrDb = mse <= 1e-9 ? 99.9 : Number((10 * Math.log10((255 * 255) / mse)).toFixed(2));
  const diffPercent = Number(((changedPixels / totalPixels) * 100).toFixed(3));
  const diffRegions = changedPixels > 0 ? clusterDiffRegions(changedMask, width, height) : [];

  return {
    width,
    height,
    totalPixels,
    changedPixels,
    diffPercent,
    mse: Number(mse.toFixed(3)),
    psnrDb,
    maxDelta: Number(maxDelta.toFixed(1)),
    diffRegions,
    heatmapRgba,
  };
}

// ---------------------------------------------------------------------------
// 2. EXIF PRIVACY SCRUBBER + CLEAN PNG TEXT METADATA INJECTOR
// ---------------------------------------------------------------------------

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Pure PNG tEXt chunk injector so users can scrub all GPS/camera EXIF while optionally
 * writing clean Copyright / Description attribution into the resulting PNG.
 */
export function injectPngTextChunks(
  pngBytes: Uint8Array,
  entries: Array<{ keyword: string; text: string }>
): Uint8Array {
  const valid = entries.filter((e) => e.keyword.trim() && e.text.trim());
  if (valid.length === 0 || pngBytes.length < 33) return pngBytes;

  // Verify PNG signature
  if (pngBytes[0] !== 137 || pngBytes[1] !== 80 || pngBytes[2] !== 78 || pngBytes[3] !== 71) {
    return pngBytes;
  }

  // Insert clean tEXt chunks right after IHDR (byte 8 + 4 len + 4 type + 13 data + 4 crc = 33)
  const insertPos = 33;
  const encoder = new TextEncoder();
  const builtChunks: Uint8Array[] = [];

  for (const entry of valid) {
    const kw = encoder.encode(entry.keyword.trim().slice(0, 79));
    const val = encoder.encode(entry.text.trim().slice(0, 1000));
    const data = new Uint8Array(kw.length + 1 + val.length);
    data.set(kw, 0);
    data[kw.length] = 0;
    data.set(val, kw.length + 1);

    const chunk = new Uint8Array(12 + data.length);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, data.length, false);
    chunk[4] = 116; // 't'
    chunk[5] = 69; // 'E'
    chunk[6] = 88; // 'X'
    chunk[7] = 116; // 't'
    chunk.set(data, 8);
    const crcVal = crc32(chunk.subarray(4, 8 + data.length));
    view.setUint32(8 + data.length, crcVal, false);
    builtChunks.push(chunk);
  }

  const extraLen = builtChunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(pngBytes.length + extraLen);
  out.set(pngBytes.subarray(0, insertPos), 0);
  let cursor = insertPos;
  for (const ch of builtChunks) {
    out.set(ch, cursor);
    cursor += ch.length;
  }
  out.set(pngBytes.subarray(insertPos), cursor);
  return out;
}

/**
 * Strips all EXIF, GPS, IPTC, XMP, and camera serial metadata by re-encoding raw pixel data locally.
 */
export async function scrubImageMetadataLocal(
  file: File,
  options: {
    outputFormat: 'PNG' | 'JPEG' | 'WEBP';
    quality: number; // 0.6..1.0
    copyright?: string;
    description?: string;
  }
): Promise<{ blob: Blob; file: File; url: string; outputName: string }> {
  const bmp = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable.');
    ctx.drawImage(bmp, 0, 0);

    const mime =
      options.outputFormat === 'JPEG'
        ? 'image/jpeg'
        : options.outputFormat === 'WEBP'
        ? 'image/webp'
        : 'image/png';
    const ext = options.outputFormat === 'JPEG' ? 'jpg' : options.outputFormat === 'WEBP' ? 'webp' : 'png';

    let blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, options.quality));
    if (!blob) throw new Error('Failed to encode scrubbed image.');

    if (options.outputFormat === 'PNG' && (options.copyright?.trim() || options.description?.trim())) {
      const raw = new Uint8Array(await blob.arrayBuffer());
      const withText = injectPngTextChunks(raw, [
        { keyword: 'Copyright', text: options.copyright || '' },
        { keyword: 'Description', text: options.description || '' },
      ]);
      blob = new Blob([withText.buffer as ArrayBuffer], { type: 'image/png' });
    }

    const stem = file.name.replace(/\.[^/.]+$/, '') || 'image';
    const outputName = `${stem}_clean.${ext}`;
    const cleanFile = new File([blob], outputName, { type: mime });
    return {
      blob,
      file: cleanFile,
      url: URL.createObjectURL(blob),
      outputName,
    };
  } finally {
    bmp.close();
  }
}

// ---------------------------------------------------------------------------
// 3. PDF SIGNER, WATERMARK & IMAGES-TO-PDF COMPOSER (100% LOCAL PDF-LIB)
// ---------------------------------------------------------------------------

export interface PdfSignWatermarkOptions {
  signaturePngBytes?: Uint8Array | null;
  signaturePlacement: 'first' | 'last' | 'all';
  sigXFrac: number; // 0..1 from left
  sigYFrac: number; // 0..1 from bottom
  sigWidthFrac: number; // 0.1..0.5 of page width
  stampText?: string;
  watermarkText?: string;
  watermarkOpacity?: number; // 0.05..0.5
  watermarkTiled?: boolean;
}

export async function signAndWatermarkPdfLocal(
  file: File,
  options: PdfSignWatermarkOptions
): Promise<{ blob: Blob; url: string; filename: string; pageCount: number }> {
  const srcBytes = await file.arrayBuffer();
  const doc = await PDFDocument.load(srcBytes, { ignoreEncryption: true });
  const pages = doc.getPages();
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const sigImg =
    options.signaturePngBytes && options.signaturePngBytes.byteLength > 0
      ? await doc.embedPng(options.signaturePngBytes)
      : null;

  const wmText = (options.watermarkText || '').trim();
  const stamp = (options.stampText || '').trim();
  const wmOpacity = Math.max(0.04, Math.min(0.6, options.watermarkOpacity ?? 0.16));

  pages.forEach((page, idx) => {
    const { width, height } = page.getSize();

    // Watermark text (single diagonal or tiled)
    if (wmText) {
      const fontSize = Math.max(22, Math.min(54, Math.round(width * 0.068)));
      if (options.watermarkTiled) {
        const stepX = Math.max(180, width * 0.42);
        const stepY = Math.max(150, height * 0.28);
        for (let y = 60; y < height; y += stepY) {
          for (let x = 30; x < width; x += stepX) {
            page.drawText(wmText, {
              x,
              y,
              size: Math.round(fontSize * 0.62),
              font,
              color: rgb(0.35, 0.36, 0.4),
              opacity: wmOpacity,
              rotate: degrees(32),
            });
          }
        }
      } else {
        const tw = font.widthOfTextAtSize(wmText, fontSize);
        page.drawText(wmText, {
          x: Math.max(24, (width - tw * 0.7) / 2),
          y: height * 0.44,
          size: fontSize,
          font,
          color: rgb(0.35, 0.36, 0.4),
          opacity: wmOpacity,
          rotate: degrees(35),
        });
      }
    }

    const shouldSignPage =
      options.signaturePlacement === 'all' ||
      (options.signaturePlacement === 'first' && idx === 0) ||
      (options.signaturePlacement === 'last' && idx === pages.length - 1);

    if (shouldSignPage) {
      const targetW = Math.max(70, Math.min(width * 0.55, width * options.sigWidthFrac));
      const baseX = Math.max(16, Math.min(width - targetW - 16, width * options.sigXFrac));
      const baseY = Math.max(24, Math.min(height - 90, height * options.sigYFrac));

      if (sigImg) {
        const aspect = sigImg.height / Math.max(1, sigImg.width);
        const targetH = targetW * aspect;
        page.drawImage(sigImg, {
          x: baseX,
          y: baseY,
          width: targetW,
          height: targetH,
        });
      }

      if (stamp) {
        page.drawText(stamp, {
          x: baseX,
          y: Math.max(12, baseY - 14),
          size: 9.5,
          font,
          color: rgb(0.22, 0.24, 0.28),
          opacity: 0.85,
        });
      }
    }
  });

  const outBytes = await doc.save();
  const blob = new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  const stem = file.name.replace(/\.pdf$/i, '') || 'document';
  return {
    blob,
    url: URL.createObjectURL(blob),
    filename: `${stem}_signed.pdf`,
    pageCount: pages.length,
  };
}

export interface ImagesToPdfOptions {
  pageSize: 'a4' | 'letter' | 'fit';
  orientation: 'portrait' | 'landscape';
  marginPt: number; // 0..72
  fitMode: 'contain' | 'cover';
}

export async function buildPdfFromImagesLocal(
  files: File[],
  options: ImagesToPdfOptions
): Promise<{ blob: Blob; url: string; filename: string; pageCount: number }> {
  if (files.length === 0) {
    throw new Error('Select at least one image to build a PDF.');
  }
  const doc = await PDFDocument.create();

  for (const file of files) {
    // Normalize any browser-supported image (WebP/AVIF/BMP/PNG/JPEG) cleanly into PNG or JPEG bytes
    let imgBytes: Uint8Array;
    let isJpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name);
    if (isJpeg || file.type === 'image/png' || /\.png$/i.test(file.name)) {
      imgBytes = new Uint8Array(await file.arrayBuffer());
    } else {
      const bmp = await createImageBitmap(file);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D unavailable');
        ctx.drawImage(bmp, 0, 0);
        const pngBlob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
        if (!pngBlob) throw new Error(`Could not rasterize ${file.name}`);
        imgBytes = new Uint8Array(await pngBlob.arrayBuffer());
        isJpeg = false;
      } finally {
        bmp.close();
      }
    }

    const embedded = isJpeg ? await doc.embedJpg(imgBytes) : await doc.embedPng(imgBytes);
    const iw = embedded.width;
    const ih = embedded.height;

    let pw: number;
    let ph: number;
    if (options.pageSize === 'fit') {
      pw = iw + options.marginPt * 2;
      ph = ih + options.marginPt * 2;
    } else {
      const baseW = options.pageSize === 'letter' ? 612 : 595.28;
      const baseH = options.pageSize === 'letter' ? 792 : 841.89;
      pw = options.orientation === 'landscape' ? baseH : baseW;
      ph = options.orientation === 'landscape' ? baseW : baseH;
    }

    const page = doc.addPage([pw, ph]);
    const availW = Math.max(32, pw - options.marginPt * 2);
    const availH = Math.max(32, ph - options.marginPt * 2);

    const scale =
      options.fitMode === 'cover'
        ? Math.max(availW / iw, availH / ih)
        : Math.min(availW / iw, availH / ih);

    const drawW = iw * scale;
    const drawH = ih * scale;
    const dx = (pw - drawW) / 2;
    const dy = (ph - drawH) / 2;

    page.drawImage(embedded, {
      x: dx,
      y: dy,
      width: drawW,
      height: drawH,
    });
  }

  const outBytes = await doc.save();
  const blob = new Blob([outBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
  return {
    blob,
    url: URL.createObjectURL(blob),
    filename: `stator_images_${files.length}pages.pdf`,
    pageCount: doc.getPageCount(),
  };
}
