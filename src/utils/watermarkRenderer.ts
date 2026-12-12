import { WatermarkConfig } from '../types/queue.ts';
import { sanitizeLocalImageDataUrl } from './mediaSecurity.ts';

export function hasActiveWatermark(watermark?: WatermarkConfig): boolean {
  if (!watermark || !watermark.enabled) return false;
  const mode = watermark.mode || 'text';
  if (mode === 'logo') return Boolean(watermark.logoDataUrl);
  if (mode === 'tiled') return Boolean(watermark.text.trim() || watermark.logoDataUrl);
  return Boolean(watermark.text.trim());
}

/**
 * Loads an ImageBitmap strictly from a validated local base64 image data URL
 * (works in both Window and Worker contexts without permitting outbound network requests).
 */
export async function loadWatermarkLogoBitmap(dataUrl?: string): Promise<ImageBitmap | null> {
  if (!dataUrl || typeof createImageBitmap !== 'function') return null;
  const safeDataUrl = sanitizeLocalImageDataUrl(dataUrl);
  if (!safeDataUrl) return null;
  try {
    const res = await fetch(safeDataUrl);
    const blob = await res.blob();
    return await createImageBitmap(blob);
  } catch {
    return null;
  }
}

/**
 * Draws a text, logo image, or diagonal tiled watermark onto a 2D canvas context.
 * Shared across live previews, image exports, WebCodecs video frames, and FFmpeg PNG overlays.
 */
export function drawWatermarkLayer(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  watermark?: WatermarkConfig,
  logoSource?: CanvasImageSource | null
): void {
  if (!hasActiveWatermark(watermark) || !watermark) return;

  const mode = watermark.mode || 'text';
  const opacity = Math.min(1, Math.max(0.08, watermark.opacity ?? 0.7));
  const scale = Math.min(2.5, Math.max(0.4, watermark.scale ?? 1));
  const fillColor =
    watermark.color && /^#[0-9a-fA-F]{3,8}$/.test(watermark.color) ? watermark.color : '#FFFFFF';
  const text = watermark.text.trim().slice(0, 64);

  const minSide = Math.min(width, height);
  const baseFontSize = Math.max(14, Math.min(96, Math.round(minSide * 0.042 * scale)));
  const margin = Math.max(16, Math.round(minSide * 0.035));

  ctx.save();
  ctx.globalAlpha = opacity;

  // DIAGONAL TILED MODE
  if (mode === 'tiled') {
    const angleDeg = Math.max(-60, Math.min(60, watermark.angle ?? -30));
    const rad = (angleDeg * Math.PI) / 180;
    const stepX = Math.max(140, Math.round(baseFontSize * 8.5));
    const stepY = Math.max(96, Math.round(baseFontSize * 4.5));
    const diag = Math.hypot(width, height);

    ctx.translate(width / 2, height / 2);
    ctx.rotate(rad);

    if (logoSource) {
      const { dw, dh } = resolveLogoDrawSize(logoSource, Math.round(minSide * 0.14 * scale));
      for (let y = -diag; y <= diag; y += Math.max(stepY, dh + 48)) {
        for (let x = -diag; x <= diag; x += Math.max(stepX, dw + 64)) {
          ctx.drawImage(logoSource, x - dw / 2, y - dh / 2, dw, dh);
        }
      }
    } else if (text) {
      ctx.font = `600 ${baseFontSize}px "Plus Jakarta Sans", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = fillColor;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = Math.max(3, Math.round(baseFontSize * 0.2));
      for (let y = -diag; y <= diag; y += stepY) {
        const rowOffset = Math.abs(Math.round(y / stepY)) % 2 === 0 ? 0 : stepX / 2;
        for (let x = -diag; x <= diag; x += stepX) {
          ctx.fillText(text, x + rowOffset, y);
        }
      }
    }
    ctx.restore();
    return;
  }

  const hasCustomCoords =
    typeof watermark.customX === 'number' &&
    typeof watermark.customY === 'number' &&
    Number.isFinite(watermark.customX) &&
    Number.isFinite(watermark.customY);

  // LOGO IMAGE MODE
  if (mode === 'logo' && logoSource) {
    const targetMax = Math.max(32, Math.round(minSide * 0.18 * scale));
    const { dw, dh } = resolveLogoDrawSize(logoSource, targetMax);
    let x = width - margin - dw;
    let y = height - margin - dh;

    if (hasCustomCoords) {
      const cx = Math.max(0.05, Math.min(0.95, watermark.customX!)) * width;
      const cy = Math.max(0.05, Math.min(0.95, watermark.customY!)) * height;
      x = Math.max(4, Math.min(width - dw - 4, cx - dw / 2));
      y = Math.max(4, Math.min(height - dh - 4, cy - dh / 2));
    } else {
      switch (watermark.position) {
        case 'top-left':
          x = margin;
          y = margin;
          break;
        case 'top-right':
          x = width - margin - dw;
          y = margin;
          break;
        case 'bottom-left':
          x = margin;
          y = height - margin - dh;
          break;
        case 'center':
          x = (width - dw) / 2;
          y = (height - dh) / 2;
          break;
        default:
          x = width - margin - dw;
          y = height - margin - dh;
          break;
      }
    }

    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 8;
    ctx.drawImage(logoSource, x, y, dw, dh);
    ctx.restore();
    return;
  }

  // STANDARD TEXT MODE
  if (text) {
    ctx.font = `600 ${baseFontSize}px "Plus Jakarta Sans", sans-serif`;
    ctx.textBaseline = 'middle';

    let x = width - margin;
    let y = height - margin - baseFontSize / 2;
    let align: CanvasTextAlign = 'right';

    if (hasCustomCoords) {
      x = Math.max(0.05, Math.min(0.95, watermark.customX!)) * width;
      y = Math.max(0.05, Math.min(0.95, watermark.customY!)) * height;
      align = 'center';
    } else {
      switch (watermark.position) {
        case 'top-left':
          x = margin;
          y = margin + baseFontSize / 2;
          align = 'left';
          break;
        case 'top-right':
          x = width - margin;
          y = margin + baseFontSize / 2;
          align = 'right';
          break;
        case 'bottom-left':
          x = margin;
          y = height - margin - baseFontSize / 2;
          align = 'left';
          break;
        case 'center':
          x = width / 2;
          y = height / 2;
          align = 'center';
          break;
        default:
          x = width - margin;
          y = height - margin - baseFontSize / 2;
          align = 'right';
          break;
      }
    }

    ctx.textAlign = align;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = Math.max(4, Math.round(baseFontSize * 0.25));
    ctx.fillStyle = fillColor;
    ctx.fillText(text, x, y);
  }

  ctx.restore();
}

function resolveLogoDrawSize(
  source: CanvasImageSource,
  maxSide: number
): { dw: number; dh: number } {
  const rawW =
    (source as any).naturalWidth ||
    (source as any).width ||
    (source as any).videoWidth ||
    maxSide;
  const rawH =
    (source as any).naturalHeight ||
    (source as any).height ||
    (source as any).videoHeight ||
    maxSide;
  const ratio = Math.min(maxSide / Math.max(1, rawW), maxSide / Math.max(1, rawH));
  return {
    dw: Math.max(16, Math.round(rawW * ratio)),
    dh: Math.max(16, Math.round(rawH * ratio)),
  };
}

/**
 * Renders a transparent PNG overlay of the active watermark for FFmpeg video compositing
 * via `overlay=0:0`, guaranteeing 100% parity between image and video watermarks without fontconfig.
 */
export async function renderWatermarkOverlayPng(
  width: number,
  height: number,
  watermark: WatermarkConfig
): Promise<Uint8Array | null> {
  if (!hasActiveWatermark(watermark)) return null;
  const w = Math.max(64, Math.round(width));
  const h = Math.max(64, Math.round(height));

  const logoBmp = watermark.logoDataUrl
    ? await loadWatermarkLogoBitmap(watermark.logoDataUrl)
    : null;

  try {
    if (typeof OffscreenCanvas !== 'undefined') {
      const oc = new OffscreenCanvas(w, h);
      const ctx = oc.getContext('2d');
      if (!ctx) return null;
      drawWatermarkLayer(ctx, w, h, watermark, logoBmp);
      const blob = await oc.convertToBlob({ type: 'image/png' });
      return new Uint8Array(await blob.arrayBuffer());
    }

    if (typeof document !== 'undefined') {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      drawWatermarkLayer(ctx, w, h, watermark, logoBmp);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png')
      );
      if (!blob) return null;
      return new Uint8Array(await blob.arrayBuffer());
    }
    return null;
  } finally {
    logoBmp?.close();
  }
}
