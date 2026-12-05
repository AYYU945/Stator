import { PresetSettings } from '../types/queue.ts';
import {
  resolveOrientedTargetDimensions,
  resolveSourceCropRect,
  rgbaToBmpBlob,
  rgbaToTiffBlob,
  pngBuffersToIcoBlob,
  drawTransformedSource,
} from '../utils/imageEncoder.ts';
import { hasActiveWatermark, loadWatermarkLogoBitmap } from '../utils/watermarkRenderer.ts';
import {
  decodeHeicToBitmap,
  encodeAvifWasm,
  isHeicFile,
  optimizePngWasm,
  quantizeRgbaForPngQuality,
} from '../utils/wasmImageCodecs.ts';
import { computeAdaptiveImageScaleStep } from '../utils/compressionEngine.ts';

interface WorkerRequest {
  id: string;
  file: File | Blob;
  targetFormat: string;
  preset?: PresetSettings;
}

const LOSSY_MIME_FORMATS = new Set(['image/jpeg', 'image/webp', 'image/avif']);

function resolveMimeType(targetFormat: string): string {
  const target = (targetFormat || '').toUpperCase();
  if (target.includes('JPEG') || target.includes('JPG')) return 'image/jpeg';
  if (target.includes('WEBP')) return 'image/webp';
  if (target.includes('AVIF')) return 'image/avif';
  return 'image/png';
}

async function encodeCanvasOnce(
  canvas: OffscreenCanvas,
  mimeType: string,
  qualityFraction: number,
  qualityPercent: number
): Promise<{ blob: Blob; engineUsed: 'canvas' | 'wasm-codec' }> {
  if (mimeType === 'image/avif') {
    try {
      const nativeBlob = await canvas.convertToBlob({ type: 'image/avif', quality: qualityFraction });
      if (nativeBlob && nativeBlob.size > 0 && nativeBlob.type.toLowerCase() === 'image/avif') {
        return { blob: nativeBlob, engineUsed: 'canvas' };
      }
    } catch {
      // Fall through to self-hosted libaom WASM encoder
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('OffscreenCanvas 2D unavailable for AVIF WASM encode');
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const avifBlob = await encodeAvifWasm(imageData, qualityPercent);
    return { blob: avifBlob, engineUsed: 'wasm-codec' };
  }

  if (mimeType === 'image/png') {
    let sourceCanvas = canvas;
    if (qualityPercent < 95) {
      const qCanvas = new OffscreenCanvas(canvas.width, canvas.height);
      const qCtx = qCanvas.getContext('2d');
      if (qCtx) {
        qCtx.drawImage(canvas, 0, 0);
        const imgData = qCtx.getImageData(0, 0, qCanvas.width, qCanvas.height);
        quantizeRgbaForPngQuality(imgData.data, qualityPercent);
        qCtx.putImageData(imgData, 0, 0);
        sourceCanvas = qCanvas;
      }
    }
    const rawPngBlob = await sourceCanvas.convertToBlob({ type: 'image/png' });
    if (!rawPngBlob || rawPngBlob.size === 0) {
      throw new Error('Encoder returned empty output for image/png.');
    }
    try {
      const rawBytes = new Uint8Array(await rawPngBlob.arrayBuffer());
      const optimizedBytes = await optimizePngWasm(rawBytes, qualityPercent);
      if (optimizedBytes.byteLength < rawBytes.byteLength) {
        const outBytes = new Uint8Array(optimizedBytes.byteLength);
        outBytes.set(optimizedBytes);
        return {
          blob: new Blob([outBytes], { type: 'image/png' }),
          engineUsed: 'wasm-codec',
        };
      }
    } catch {
      // Graceful fallback to raw PNG if OxiPNG WASM fails
    }
    return { blob: rawPngBlob, engineUsed: 'canvas' };
  }

  const blob = await canvas.convertToBlob({ type: mimeType, quality: qualityFraction });
  if (!blob || blob.size === 0) {
    throw new Error(`Encoder returned empty output for ${mimeType}.`);
  }
  if (blob.type && blob.type.toLowerCase() !== mimeType) {
    throw new Error(
      `This browser does not support native ${mimeType.replace('image/', '').toUpperCase()} encoding (returned ${blob.type}).`
    );
  }
  return { blob, engineUsed: 'canvas' };
}

async function encodeWithAdaptiveBudget(
  sourceCanvas: OffscreenCanvas,
  mimeType: string,
  baseQualityFraction: number,
  baseQualityPercent: number,
  targetMaxSizeMb?: number
): Promise<{
  blob: Blob;
  width: number;
  height: number;
  engineUsed: 'canvas' | 'wasm-codec';
}> {
  let activeWidth = sourceCanvas.width;
  let activeHeight = sourceCanvas.height;

  const initial = await encodeCanvasOnce(
    sourceCanvas,
    mimeType,
    baseQualityFraction,
    baseQualityPercent
  );

  if (!targetMaxSizeMb || targetMaxSizeMb <= 0) {
    return {
      blob: initial.blob,
      width: activeWidth,
      height: activeHeight,
      engineUsed: initial.engineUsed,
    };
  }

  const maxBytes = targetMaxSizeMb * 1024 * 1024;
  if (initial.blob.size <= maxBytes) {
    return {
      blob: initial.blob,
      width: activeWidth,
      height: activeHeight,
      engineUsed: initial.engineUsed,
    };
  }

  let bestBlob = initial.blob;
  let bestEngine = initial.engineUsed;
  let bestWidth = activeWidth;
  let bestHeight = activeHeight;

  // Stage 1: 6-step binary search on quality (lossy formats & quantized PNG)
  if (LOSSY_MIME_FORMATS.has(mimeType) || mimeType === 'image/png') {
    let low = 0.12;
    let high = Math.max(0.14, baseQualityFraction);
    for (let step = 0; step < 6; step++) {
      const mid = Number(((low + high) / 2).toFixed(3));
      const cand = await encodeCanvasOnce(sourceCanvas, mimeType, mid, Math.round(mid * 100));
      if (cand.blob.size <= maxBytes) {
        bestBlob = cand.blob;
        bestEngine = cand.engineUsed;
        low = mid;
      } else {
        high = mid;
        if (cand.blob.size < bestBlob.size) {
          bestBlob = cand.blob;
          bestEngine = cand.engineUsed;
        }
      }
    }
  }

  // Stage 2: Adaptive smart downscaling if quality floor still exceeds target MB budget
  let scale = 1;
  const minQualityFrac = LOSSY_MIME_FORMATS.has(mimeType) ? 0.45 : 0.6;
  for (let pass = 0; pass < 5 && bestBlob.size > maxBytes; pass++) {
    const nextScale = computeAdaptiveImageScaleStep(bestBlob.size, maxBytes, scale);
    if (nextScale >= scale - 0.01) break;
    scale = nextScale;

    const scaledW = Math.max(160, Math.round(sourceCanvas.width * scale));
    const scaledH = Math.max(160, Math.round(sourceCanvas.height * scale));
    if (scaledW === bestWidth && scaledH === bestHeight) break;

    const scaledCanvas = new OffscreenCanvas(scaledW, scaledH);
    const sCtx = scaledCanvas.getContext('2d');
    if (!sCtx) break;
    sCtx.imageSmoothingEnabled = true;
    sCtx.imageSmoothingQuality = 'high';
    sCtx.drawImage(sourceCanvas, 0, 0, scaledW, scaledH);

    // Try a balanced quality at the reduced dimensions, then lower if needed
    const tryQuality = Math.min(baseQualityFraction, Math.max(minQualityFrac, 0.72));
    const cand = await encodeCanvasOnce(
      scaledCanvas,
      mimeType,
      tryQuality,
      Math.round(tryQuality * 100)
    );
    if (cand.blob.size < bestBlob.size) {
      bestBlob = cand.blob;
      bestEngine = cand.engineUsed;
      bestWidth = scaledW;
      bestHeight = scaledH;
    }

    if (bestBlob.size > maxBytes && LOSSY_MIME_FORMATS.has(mimeType)) {
      const floorCand = await encodeCanvasOnce(scaledCanvas, mimeType, 0.22, 22);
      if (floorCand.blob.size < bestBlob.size) {
        bestBlob = floorCand.blob;
        bestEngine = floorCand.engineUsed;
        bestWidth = scaledW;
        bestHeight = scaledH;
      }
    }
  }

  return {
    blob: bestBlob,
    width: bestWidth,
    height: bestHeight,
    engineUsed: bestEngine,
  };
}

async function decodeInputBitmap(file: File | Blob): Promise<{
  bitmap: ImageBitmap;
  usedWasmDecoder: boolean;
}> {
  if (isHeicFile(file)) {
    const bitmap = await decodeHeicToBitmap(file);
    return { bitmap, usedWasmDecoder: true };
  }
  try {
    const bitmap = await createImageBitmap(file);
    return { bitmap, usedWasmDecoder: false };
  } catch (err) {
    // Fallback attempt via libheif in case a HEIC blob lacked MIME/extension
    try {
      const bitmap = await decodeHeicToBitmap(file);
      return { bitmap, usedWasmDecoder: true };
    } catch {
      throw err;
    }
  }
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const { id, file, targetFormat, preset } = e.data;
  try {
    const { bitmap, usedWasmDecoder } = await decodeInputBitmap(file);
    const logoBitmap =
      hasActiveWatermark(preset?.watermark) && preset?.watermark?.logoDataUrl
        ? await loadWatermarkLogoBitmap(preset.watermark.logoDataUrl)
        : null;
    try {
      const rotation = preset?.rotation || 0;
      const flipH = Boolean(preset?.flipH);

      const crop = resolveSourceCropRect(
        bitmap.width,
        bitmap.height,
        preset?.cropRect,
        preset?.aspectCrop
      );

      const { w: targetWidth, h: targetHeight } = resolveOrientedTargetDimensions(
        crop.sw,
        crop.sh,
        preset?.imageResize || 'original',
        rotation,
        preset?.customWidth,
        preset?.customHeight,
        preset?.resizePercent
      );

      const offscreen = new OffscreenCanvas(targetWidth, targetHeight);
      const ctx = offscreen.getContext('2d');
      if (!ctx) {
        throw new Error('OffscreenCanvas 2D context is unavailable.');
      }

      const targetUpper = (targetFormat || '').toUpperCase();
      const forceWhiteBg =
        preset?.preserveTransparency === false ||
        targetUpper.includes('JPEG') ||
        targetUpper.includes('JPG') ||
        targetUpper.includes('BMP');

      drawTransformedSource(
        ctx,
        bitmap,
        targetWidth,
        targetHeight,
        rotation,
        flipH,
        !forceWhiteBg,
        crop,
        preset?.adjustments,
        preset?.watermark,
        logoBitmap,
        {
          flipV: Boolean(preset?.flipV),
          customAngle: preset?.customAngle || 0,
          rotateFillColor: preset?.rotateFillColor,
          effects: preset?.effects,
        }
      );

      let blob: Blob;
      let outWidth = targetWidth;
      let outHeight = targetHeight;
      let engineUsed: 'canvas' | 'wasm-codec' = usedWasmDecoder ? 'wasm-codec' : 'canvas';

      if (targetUpper.includes('BMP')) {
        const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
        blob = rgbaToBmpBlob(imageData.data, targetWidth, targetHeight);
      } else if (targetUpper.includes('TIFF') || targetUpper.includes('TIF')) {
        const imageData = ctx.getImageData(0, 0, targetWidth, targetHeight);
        blob = rgbaToTiffBlob(imageData.data, targetWidth, targetHeight);
      } else if (targetUpper.includes('ICO')) {
        const sizes = [16, 32, 48];
        const pngEntries: Array<{ size: number; data: Uint8Array }> = [];
        for (const size of sizes) {
          const subCanvas = new OffscreenCanvas(size, size);
          const subCtx = subCanvas.getContext('2d');
          if (!subCtx) throw new Error('OffscreenCanvas 2D unavailable for ICO mipmap');
          subCtx.imageSmoothingEnabled = true;
          subCtx.imageSmoothingQuality = 'high';
          subCtx.drawImage(offscreen, 0, 0, size, size);
          const subBlob = await subCanvas.convertToBlob({ type: 'image/png' });
          pngEntries.push({ size, data: new Uint8Array(await subBlob.arrayBuffer()) });
        }
        blob = pngBuffersToIcoBlob(pngEntries);
      } else {
        const mimeType = resolveMimeType(targetFormat);
        const qualityPercent = Math.min(100, Math.max(10, preset?.imageQuality ?? 90));
        const qualityFraction = Math.min(1, Math.max(0.1, qualityPercent / 100));
        const encoded = await encodeWithAdaptiveBudget(
          offscreen,
          mimeType,
          qualityFraction,
          qualityPercent,
          preset?.targetMaxSizeMb
        );
        blob = encoded.blob;
        outWidth = encoded.width;
        outHeight = encoded.height;
        engineUsed = usedWasmDecoder || encoded.engineUsed === 'wasm-codec' ? 'wasm-codec' : 'canvas';
      }

      self.postMessage({
        id,
        success: true,
        blob,
        width: outWidth,
        height: outHeight,
        sizeBytes: blob.size,
        engineUsed,
      });
    } finally {
      bitmap.close();
      logoBitmap?.close();
    }
  } catch (err: any) {
    self.postMessage({
      id,
      success: false,
      error: err?.message || 'Worker image conversion failed',
    });
  }
};
