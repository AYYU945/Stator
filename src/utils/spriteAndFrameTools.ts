import JSZip from 'jszip';

export interface SpriteCellRect {
  index: number;
  col: number;
  row: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteCutConfig {
  mode: 'grid' | 'tileSize';
  cols: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
  marginX?: number;
  marginY?: number;
  spacingX?: number;
  spacingY?: number;
}

/**
 * Pure deterministic grid calculator for cutting a sprite sheet into ordered tile rectangles.
 */
export function computeSpriteCutCells(
  sheetWidth: number,
  sheetHeight: number,
  config: SpriteCutConfig
): SpriteCellRect[] {
  if (sheetWidth <= 0 || sheetHeight <= 0) return [];
  const marginX = Math.max(0, Math.round(config.marginX || 0));
  const marginY = Math.max(0, Math.round(config.marginY || 0));
  const spacingX = Math.max(0, Math.round(config.spacingX || 0));
  const spacingY = Math.max(0, Math.round(config.spacingY || 0));

  const usableW = Math.max(1, sheetWidth - marginX * 2);
  const usableH = Math.max(1, sheetHeight - marginY * 2);

  let cols = 1;
  let rows = 1;
  let tileW = usableW;
  let tileH = usableH;

  if (config.mode === 'grid') {
    cols = Math.max(1, Math.min(64, Math.round(config.cols || 1)));
    rows = Math.max(1, Math.min(64, Math.round(config.rows || 1)));
    tileW = Math.max(1, Math.floor((usableW - spacingX * (cols - 1)) / cols));
    tileH = Math.max(1, Math.floor((usableH - spacingY * (rows - 1)) / rows));
  } else {
    tileW = Math.max(4, Math.min(sheetWidth, Math.round(config.tileWidth || 64)));
    tileH = Math.max(4, Math.min(sheetHeight, Math.round(config.tileHeight || 64)));
    cols = Math.max(1, Math.floor((usableW + spacingX) / (tileW + spacingX)));
    rows = Math.max(1, Math.floor((usableH + spacingY) / (tileH + spacingY)));
  }

  const cells: SpriteCellRect[] = [];
  let index = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = marginX + c * (tileW + spacingX);
      const y = marginY + r * (tileH + spacingY);
      if (x + tileW <= sheetWidth + 1 && y + tileH <= sheetHeight + 1) {
        cells.push({
          index: index++,
          col: c,
          row: r,
          x,
          y,
          w: Math.min(tileW, sheetWidth - x),
          h: Math.min(tileH, sheetHeight - y),
        });
      }
    }
  }
  return cells;
}

/**
 * Cuts a local sprite sheet image file into individual frame PNG or WebP Files.
 */
export async function cutSpriteSheetToFrames(
  sheetFile: File,
  config: SpriteCutConfig,
  outputMime: 'image/png' | 'image/webp' = 'image/png',
  skipEmptyTiles: boolean = true
): Promise<Array<{ file: File; previewUrl: string; width: number; height: number }>> {
  const bmp = await createImageBitmap(sheetFile);
  try {
    const cells = computeSpriteCutCells(bmp.width, bmp.height, config);
    const ext = outputMime === 'image/webp' ? 'webp' : 'png';
    const stem = sheetFile.name.replace(/\.[^/.]+$/, '') || 'sprite';
    const results: Array<{ file: File; previewUrl: string; width: number; height: number }> = [];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable for sprite sheet cutting.');

    for (const cell of cells) {
      canvas.width = cell.w;
      canvas.height = cell.h;
      ctx.clearRect(0, 0, cell.w, cell.h);
      ctx.drawImage(bmp, cell.x, cell.y, cell.w, cell.h, 0, 0, cell.w, cell.h);

      if (skipEmptyTiles) {
        const pixels = ctx.getImageData(0, 0, cell.w, cell.h).data;
        let hasOpaque = false;
        for (let i = 3; i < pixels.length; i += 16) {
          if (pixels[i] > 4) {
            hasOpaque = true;
            break;
          }
        }
        if (!hasOpaque) continue;
      }

      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, outputMime, 0.92));
      if (!blob) continue;
      const frameFile = new File(
        [blob],
        `${stem}_frame_${String(results.length + 1).padStart(3, '0')}.${ext}`,
        { type: outputMime }
      );
      results.push({
        file: frameFile,
        previewUrl: URL.createObjectURL(blob),
        width: cell.w,
        height: cell.h,
      });
    }

    return results;
  } finally {
    bmp.close();
  }
}

/**
 * Extracts image files in natural sorted order from a user-uploaded .zip archive.
 */
export async function extractImagesFromZipArchive(zipFile: File): Promise<File[]> {
  const zip = await JSZip.loadAsync(zipFile);
  const entries = Object.values(zip.files)
    .filter((entry) => !entry.dir && /\.(png|jpe?g|webp|bmp|gif|avif)$/i.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));

  const files: File[] = [];
  for (const entry of entries) {
    const ext = entry.name.split('.').pop()?.toLowerCase() || 'png';
    const mime =
      ext === 'jpg' || ext === 'jpeg'
        ? 'image/jpeg'
        : ext === 'webp'
        ? 'image/webp'
        : ext === 'gif'
        ? 'image/gif'
        : ext === 'avif'
        ? 'image/avif'
        : 'image/png';
    const blob = await entry.async('blob');
    const cleanName = entry.name.split('/').pop() || entry.name;
    files.push(new File([blob], cleanName, { type: mime }));
  }
  return files;
}

/**
 * Packages an array of frame files into a downloadable ZIP archive.
 */
export async function packageFramesToZip(
  files: File[],
  zipFilename: string = 'stator_frames.zip'
): Promise<{ blob: Blob; url: string; filename: string }> {
  const zip = new JSZip();
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    zip.file(f.name || `frame_${String(i + 1).padStart(4, '0')}.png`, await f.arrayBuffer());
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  return {
    blob,
    url: URL.createObjectURL(blob),
    filename: zipFilename,
  };
}

export interface FrameDiffCandidate {
  durationMs: number;
  rgba: Uint8ClampedArray | Uint8Array;
}

/**
 * Removes near-duplicate consecutive animation frames while folding dropped frame durations
 * into the previous retained frame so total animation timing remains accurate.
 * `threshold` is mean absolute RGB channel delta (0..255), typical values 2..15.
 */
export function cullDuplicateAnimationFrames<T extends FrameDiffCandidate>(
  frames: T[],
  threshold: number = 4
): { retained: T[]; droppedCount: number } {
  if (frames.length <= 2) {
    return { retained: [...frames], droppedCount: 0 };
  }

  const retained: T[] = [{ ...frames[0] }];
  let droppedCount = 0;
  const safeThreshold = Math.max(0.5, Math.min(80, threshold));

  for (let i = 1; i < frames.length; i++) {
    const prev = retained[retained.length - 1];
    const curr = frames[i];

    if (prev.rgba.length !== curr.rgba.length || prev.rgba.length === 0) {
      retained.push({ ...curr });
      continue;
    }

    // Stride-sampled mean absolute delta across RGBA channels for fast perceptual diffing
    const stride = Math.max(4, Math.floor(prev.rgba.length / 4096) * 4);
    let diffSum = 0;
    let samples = 0;
    for (let p = 0; p < prev.rgba.length; p += stride) {
      diffSum +=
        Math.abs(prev.rgba[p] - curr.rgba[p]) +
        Math.abs(prev.rgba[p + 1] - curr.rgba[p + 1]) +
        Math.abs(prev.rgba[p + 2] - curr.rgba[p + 2]) +
        Math.abs(prev.rgba[p + 3] - curr.rgba[p + 3]);
      samples += 4;
    }
    const meanDelta = samples > 0 ? diffSum / samples : 255;

    if (meanDelta <= safeThreshold) {
      prev.durationMs += curr.durationMs;
      droppedCount++;
    } else {
      retained.push({ ...curr });
    }
  }

  return { retained, droppedCount };
}

export interface DecodedAnimationFrame {
  file: File;
  previewUrl: string;
  durationMs: number;
  width: number;
  height: number;
}

/**
 * Fast native browser ImageDecoder frame extractor for GIF, Animated WebP, APNG, and Animated AVIF.
 * Returns null if ImageDecoder is unavailable or cannot decode the file so caller can fall back to FFmpeg.
 */
export async function extractFramesWithImageDecoder(
  file: File,
  outputMime: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png',
  maxFrames: number = 240,
  onProgress?: (pct: number) => void
): Promise<DecodedAnimationFrame[] | null> {
  const ImageDecoderCtor = (globalThis as any).ImageDecoder;
  if (typeof ImageDecoderCtor !== 'function') return null;

  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const mime =
    file.type ||
    (ext === 'gif'
      ? 'image/gif'
      : ext === 'webp'
      ? 'image/webp'
      : ext === 'apng' || ext === 'png'
      ? 'image/png'
      : ext === 'avif'
      ? 'image/avif'
      : '');
  if (!mime) return null;

  try {
    const supported = await ImageDecoderCtor.isTypeSupported(mime);
    if (!supported) return null;

    const buffer = await file.arrayBuffer();
    const decoder = new ImageDecoderCtor({ data: buffer, type: mime });
    await decoder.tracks.ready;
    const track = decoder.tracks.selectedTrack;
    const frameCount = Math.min(maxFrames, Math.max(1, track?.frameCount || 1));

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      decoder.close();
      return null;
    }

    const outExt = outputMime === 'image/jpeg' ? 'jpg' : outputMime === 'image/webp' ? 'webp' : 'png';
    const stem = file.name.replace(/\.[^/.]+$/, '') || 'anim';
    const frames: DecodedAnimationFrame[] = [];

    for (let i = 0; i < frameCount; i++) {
      const result = await decoder.decode({ frameIndex: i });
      const vf = result.image;
      const w = vf.displayWidth || vf.codedWidth;
      const h = vf.displayHeight || vf.codedHeight;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.clearRect(0, 0, w, h);
      if (outputMime === 'image/jpeg') {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, w, h);
      }
      ctx.drawImage(vf, 0, 0, w, h);
      const durationMs = Math.max(20, Math.round((vf.duration || 100_000) / 1000));
      vf.close();

      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, outputMime, 0.92));
      if (blob) {
        const frameFile = new File(
          [blob],
          `${stem}_frame_${String(i + 1).padStart(4, '0')}.${outExt}`,
          { type: outputMime }
        );
        frames.push({
          file: frameFile,
          previewUrl: URL.createObjectURL(blob),
          durationMs,
          width: w,
          height: h,
        });
      }
      onProgress?.(Math.round(((i + 1) / frameCount) * 100));
    }

    decoder.close();
    return frames;
  } catch {
    return null;
  }
}
