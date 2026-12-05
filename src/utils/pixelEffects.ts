import {
  BgRemovalConfig,
  CensorRegion,
  MediaAdjustments,
  MediaEffectsConfig,
} from '../types/queue.ts';
import {
  buildCutoutImageData,
  computeBackgroundRemovalMask,
  perceptualColorDistance,
} from './bgRemoverEngine.ts';

export function hasActiveMediaEffects(effects?: MediaEffectsConfig): boolean {
  if (!effects) return false;
  return Boolean(
    effects.colorMode !== 'none' ||
      Math.abs(effects.hueRotate || 0) >= 1 ||
      effects.stylePreset !== 'none' ||
      (effects.pixelArtSize || 0) >= 2 ||
      (effects.halftoneSize || 0) >= 3 ||
      (effects.noiseAmount || 0) >= 1 ||
      (effects.distortion !== 'none' && (effects.distortionStrength || 0) > 0) ||
      (effects.borderRadiusPx || 0) > 0 ||
      (effects.borderWidthPx || 0) > 0 ||
      effects.reflectionEnabled ||
      effects.bgRemoval?.enabled ||
      (effects.censorRegions && effects.censorRegions.length > 0)
  );
}

/**
 * Returns true when any active effect requires pixel-buffer canvas rendering
 * (cannot be represented accurately by CSS filters alone).
 */
export function hasPixelOnlyEffects(effects?: MediaEffectsConfig): boolean {
  if (!effects) return false;
  return Boolean(
    effects.bgRemoval?.enabled ||
      (effects.pixelArtSize || 0) >= 2 ||
      (effects.halftoneSize || 0) >= 3 ||
      (effects.noiseAmount || 0) >= 1 ||
      (effects.distortion !== 'none' && (effects.distortionStrength || 0) > 0) ||
      effects.stylePreset === 'posterize' ||
      effects.stylePreset === 'solarize' ||
      effects.stylePreset === 'emboss' ||
      effects.reflectionEnabled
  );
}

/**
 * Builds a CSS filter preview string combining tonal adjustments with instant CSS-compatible effects
 * for responsive stage rendering (pixel-exact effects run on export & live canvas preview).
 */
export function buildEffectsCssFilter(
  adj?: MediaAdjustments,
  effects?: MediaEffectsConfig
): string {
  const parts: string[] = [];
  if (adj) {
    if (adj.exposure !== 0) parts.push(`brightness(${(1 + adj.exposure / 100).toFixed(2)})`);
    if (adj.contrast !== 0) parts.push(`contrast(${(1 + adj.contrast / 100).toFixed(2)})`);
    if (adj.saturation !== 0) parts.push(`saturate(${Math.max(0, 1 + adj.saturation / 100).toFixed(2)})`);
    if (adj.blur > 0) parts.push(`blur(${adj.blur.toFixed(1)}px)`);
  }
  if (effects) {
    if (effects.colorMode === 'grayscale') parts.push('grayscale(1)');
    else if (effects.colorMode === 'sepia') parts.push('sepia(1)');
    else if (effects.colorMode === 'monochrome') parts.push('grayscale(1) contrast(3.2)');
    else if (effects.colorMode === 'invert') parts.push('invert(1)');

    if (Math.abs(effects.hueRotate || 0) >= 1) {
      parts.push(`hue-rotate(${Math.round(effects.hueRotate)}deg)`);
    }

    if (effects.stylePreset === 'vintage') parts.push('sepia(0.45) contrast(1.08) saturate(0.82)');
    else if (effects.stylePreset === 'lomo') parts.push('contrast(1.35) saturate(1.35)');
    else if (effects.stylePreset === 'polaroid') parts.push('contrast(0.95) brightness(1.08) sepia(0.22)');
    else if (effects.stylePreset === 'noir') parts.push('grayscale(1) contrast(1.45) brightness(0.94)');
  }
  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function parseHexColor(hex: string): [number, number, number] {
  const clean = (hex || '#FFFFFF').replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16) || 255,
      parseInt(clean[1] + clean[1], 16) || 255,
      parseInt(clean[2] + clean[2], 16) || 255,
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
    ];
  }
  return [255, 255, 255];
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Detects a tight non-empty bounding box by trimming either transparent edges (alpha <= 8)
 * or uniform solid background margins matching the top-left corner within `tolerance`.
 */
export function detectAutoCropBounds(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  tolerance: number = 16
): { x: number; y: number; w: number; h: number } | null {
  if (width < 4 || height < 4) return null;

  // Check if border pixels are predominantly transparent
  const cornerIdx = [
    0,
    (width - 1) * 4,
    (height - 1) * width * 4,
    ((height - 1) * width + (width - 1)) * 4,
  ];
  const transparentCorners = cornerIdx.filter((i) => rgba[i + 3] <= 10).length;
  const trimByAlpha = transparentCorners >= 2;

  const refR = rgba[0];
  const refG = rgba[1];
  const refB = rgba[2];
  const tolSq = Math.max(0, tolerance) * Math.max(0, tolerance) * 3;

  const isMarginPixel = (idx: number): boolean => {
    const a = rgba[idx + 3];
    if (trimByAlpha) return a <= 10;
    if (a <= 10) return true;
    const dr = rgba[idx] - refR;
    const dg = rgba[idx + 1] - refG;
    const db = rgba[idx + 2] - refB;
    return dr * dr + dg * dg + db * db <= tolSq;
  };

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * width * 4;
    for (let x = 0; x < width; x++) {
      const idx = rowOffset + x * 4;
      if (!isMarginPixel(idx)) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  const w = maxX - minX + 1;
  const h = maxY - minY + 1;
  if (w >= width && h >= height) return null;
  return { x: minX, y: minY, w: Math.max(2, w), h: Math.max(2, h) };
}

/**
 * Removes a target solid/chroma background color with perceptual distance & smooth alpha feathering.
 */
export function applyChromaBgRemoval(
  data: Uint8ClampedArray,
  bg: BgRemovalConfig
): void {
  if (!bg.enabled) return;
  const [tr, tg, tb] = parseHexColor(bg.targetColor);
  // Redmean perceptual max distance is ~765
  const maxDist = (Math.max(1, bg.tolerance) / 100) * 420;
  const featherSpan = (Math.max(0, bg.feather) / 100) * 210;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const dist = perceptualColorDistance(data[i], data[i + 1], data[i + 2], tr, tg, tb);
    if (dist <= maxDist) {
      data[i + 3] = 0;
    } else if (featherSpan > 0 && dist < maxDist + featherSpan) {
      const alphaScale = (dist - maxDist) / featherSpan;
      data[i + 3] = clampByte(data[i + 3] * alphaScale);
    }
  }
}

function applyHueRotation(data: Uint8ClampedArray, degrees: number): void {
  const rad = (degrees * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const m00 = 0.213 + cos * 0.787 - sin * 0.213;
  const m01 = 0.715 - cos * 0.715 - sin * 0.715;
  const m02 = 0.072 - cos * 0.072 + sin * 0.928;
  const m10 = 0.213 - cos * 0.213 + sin * 0.143;
  const m11 = 0.715 + cos * 0.285 + sin * 0.14;
  const m12 = 0.072 - cos * 0.072 - sin * 0.283;
  const m20 = 0.213 - cos * 0.213 - sin * 0.787;
  const m21 = 0.715 - cos * 0.715 + sin * 0.715;
  const m22 = 0.072 + cos * 0.928 + sin * 0.072;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    data[i] = clampByte(r * m00 + g * m01 + b * m02);
    data[i + 1] = clampByte(r * m10 + g * m11 + b * m12);
    data[i + 2] = clampByte(r * m20 + g * m21 + b * m22);
  }
}

function applyDistortion(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  mode: 'swirl' | 'wave' | 'implode',
  strengthPercent: number
): void {
  const src = new Uint8ClampedArray(data);
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(cx, cy);
  const k = Math.max(0.05, Math.min(1, strengthPercent / 100));

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sx = x;
      let sy = y;

      if (mode === 'swirl') {
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < radius && radius > 0) {
          const factor = 1 - dist / radius;
          const angle = factor * factor * k * Math.PI * 2.2;
          const c = Math.cos(angle);
          const s = Math.sin(angle);
          sx = cx + dx * c - dy * s;
          sy = cy + dx * s + dy * c;
        }
      } else if (mode === 'implode') {
        const dx = x - cx;
        const dy = y - cy;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < radius && dist > 0.001 && radius > 0) {
          const norm = dist / radius;
          const warped = Math.pow(norm, 1 + k * 1.4) * radius;
          const ratio = warped / dist;
          sx = cx + dx * ratio;
          sy = cy + dy * ratio;
        }
      } else if (mode === 'wave') {
        const amp = Math.max(2, width * 0.045 * k);
        const freq = (Math.PI * 2 * 3) / Math.max(1, height);
        sx = x + Math.sin(y * freq) * amp;
        sy = y + Math.cos(x * freq * 0.7) * (amp * 0.35);
      }

      const ix = Math.max(0, Math.min(width - 1, Math.round(sx)));
      const iy = Math.max(0, Math.min(height - 1, Math.round(sy)));
      const dstIdx = (y * width + x) * 4;
      const srcIdx = (iy * width + ix) * 4;
      data[dstIdx] = src[srcIdx];
      data[dstIdx + 1] = src[srcIdx + 1];
      data[dstIdx + 2] = src[srcIdx + 2];
      data[dstIdx + 3] = src[srcIdx + 3];
    }
  }
}

function applyCensorRegion(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  region: CensorRegion
): void {
  const rx = Math.max(0, Math.min(width - 1, Math.round(region.x * width)));
  const ry = Math.max(0, Math.min(height - 1, Math.round(region.y * height)));
  const rw = Math.max(2, Math.min(width - rx, Math.round(region.w * width)));
  const rh = Math.max(2, Math.min(height - ry, Math.round(region.h * height)));
  const strength = Math.max(4, Math.min(40, Math.round(region.strength || 14)));

  if (region.mode === 'pixelate') {
    for (let by = ry; by < ry + rh; by += strength) {
      for (let bx = rx; bx < rx + rw; bx += strength) {
        const bw = Math.min(strength, ry + rh - by);
        const bh = Math.min(strength, rx + rw - bx);
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        for (let y = by; y < by + bw; y++) {
          for (let x = bx; x < bx + bh; x++) {
            const idx = (y * width + x) * 4;
            r += data[idx];
            g += data[idx + 1];
            b += data[idx + 2];
            count++;
          }
        }
        if (count === 0) continue;
        const ar = Math.round(r / count);
        const ag = Math.round(g / count);
        const ab = Math.round(b / count);
        for (let y = by; y < by + bw; y++) {
          for (let x = bx; x < bx + bh; x++) {
            const idx = (y * width + x) * 4;
            data[idx] = ar;
            data[idx + 1] = ag;
            data[idx + 2] = ab;
          }
        }
      }
    }
    return;
  }

  // Fast separable 2-pass box blur inside the privacy region
  const radius = Math.max(2, Math.min(20, Math.round(strength / 2)));
  const temp = new Uint8ClampedArray(rw * rh * 4);

  // Horizontal pass
  for (let y = 0; y < rh; y++) {
    const sy = ry + y;
    for (let x = 0; x < rw; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let cnt = 0;
      const xStart = Math.max(0, x - radius);
      const xEnd = Math.min(rw - 1, x + radius);
      for (let kx = xStart; kx <= xEnd; kx++) {
        const idx = (sy * width + (rx + kx)) * 4;
        r += data[idx];
        g += data[idx + 1];
        b += data[idx + 2];
        a += data[idx + 3];
        cnt++;
      }
      const tidx = (y * rw + x) * 4;
      temp[tidx] = Math.round(r / cnt);
      temp[tidx + 1] = Math.round(g / cnt);
      temp[tidx + 2] = Math.round(b / cnt);
      temp[tidx + 3] = Math.round(a / cnt);
    }
  }

  // Vertical pass
  for (let y = 0; y < rh; y++) {
    const sy = ry + y;
    for (let x = 0; x < rw; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let cnt = 0;
      const yStart = Math.max(0, y - radius);
      const yEnd = Math.min(rh - 1, y + radius);
      for (let ky = yStart; ky <= yEnd; ky++) {
        const tidx = (ky * rw + x) * 4;
        r += temp[tidx];
        g += temp[tidx + 1];
        b += temp[tidx + 2];
        a += temp[tidx + 3];
        cnt++;
      }
      const idx = (sy * width + (rx + x)) * 4;
      data[idx] = Math.round(r / cnt);
      data[idx + 1] = Math.round(g / cnt);
      data[idx + 2] = Math.round(b / cnt);
      data[idx + 3] = Math.round(a / cnt);
    }
  }
}

/**
 * Deterministic in-place RGBA pixel processor implementing the full Ezgif Effects suite.
 */
export function applyPixelEffectsBuffer(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  effects: MediaEffectsConfig
): void {
  if (!effects) return;

  // 1. Background removal (Smart Subject v2 by default, or manual Color Key)
  if (effects.bgRemoval?.enabled) {
    const bgMode = effects.bgRemoval.mode || 'smart';
    if (bgMode === 'smart' && width >= 4 && height >= 4) {
      const res = computeBackgroundRemovalMask(data, width, height, {
        mode: 'smart-matting',
        sensitivity: Math.max(5, Math.min(95, effects.bgRemoval.tolerance ?? 36)),
        edgeSoftness: Math.min(8, Math.round((effects.bgRemoval.feather ?? 4) / 3)),
        despillStrength: 40,
        edgeProtect: effects.bgRemoval.edgeProtect ?? 55,
      });
      const cutout = buildCutoutImageData(data, res.alphaMask, res.bgRgb, 40, width, height);
      data.set(cutout);
    } else {
      applyChromaBgRemoval(data, effects.bgRemoval);
    }
  }

  // 2. Geometric distortion
  if (effects.distortion !== 'none' && (effects.distortionStrength || 0) > 0) {
    applyDistortion(data, width, height, effects.distortion, effects.distortionStrength);
  }

  // 3. Hue rotation
  if (Math.abs(effects.hueRotate || 0) >= 1) {
    applyHueRotation(data, effects.hueRotate);
  }

  // 4. Color mode + stylized presets
  const cm = effects.colorMode;
  const sp = effects.stylePreset;
  const posterLevels = Math.max(2, Math.min(16, Math.round(effects.posterizeLevels || 6)));
  const posterStep = 255 / (posterLevels - 1);

  if (cm !== 'none' || (sp !== 'none' && sp !== 'emboss')) {
    for (let i = 0; i < data.length; i += 4) {
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];

      if (cm === 'grayscale') {
        const l = 0.299 * r + 0.587 * g + 0.114 * b;
        r = g = b = l;
      } else if (cm === 'sepia') {
        const nr = r * 0.393 + g * 0.769 + b * 0.189;
        const ng = r * 0.349 + g * 0.686 + b * 0.168;
        const nb = r * 0.272 + g * 0.534 + b * 0.131;
        r = nr;
        g = ng;
        b = nb;
      } else if (cm === 'monochrome') {
        const l = 0.299 * r + 0.587 * g + 0.114 * b;
        r = g = b = l >= 128 ? 255 : 0;
      } else if (cm === 'invert') {
        r = 255 - r;
        g = 255 - g;
        b = 255 - b;
      }

      if (sp === 'vintage') {
        r = r * 1.06 + 12;
        g = g * 0.98 + 6;
        b = b * 0.82 + 8;
      } else if (sp === 'lomo') {
        r = (r - 128) * 1.32 + 128 + 8;
        g = (g - 128) * 1.24 + 128;
        b = (b - 128) * 1.18 + 128 - 6;
      } else if (sp === 'polaroid') {
        r = r * 1.08 + 14;
        g = g * 1.04 + 10;
        b = b * 0.94 + 16;
      } else if (sp === 'noir') {
        const l = 0.299 * r + 0.587 * g + 0.114 * b;
        const c = (l - 128) * 1.45 + 122;
        r = g = b = c;
      } else if (sp === 'posterize') {
        r = Math.round(r / posterStep) * posterStep;
        g = Math.round(g / posterStep) * posterStep;
        b = Math.round(b / posterStep) * posterStep;
      } else if (sp === 'solarize') {
        r = r > 128 ? 255 - r : r;
        g = g > 128 ? 255 - g : g;
        b = b > 128 ? 255 - b : b;
      }

      data[i] = clampByte(r);
      data[i + 1] = clampByte(g);
      data[i + 2] = clampByte(b);
    }
  }

  // 5. Emboss 3x3 directional kernel
  if (sp === 'emboss' && width > 2 && height > 2) {
    const src = new Uint8ClampedArray(data);
    const stride = width * 4;
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const idx = y * stride + x * 4;
        const tl = (y - 1) * stride + (x - 1) * 4;
        const br = (y + 1) * stride + (x + 1) * 4;
        for (let c = 0; c < 3; c++) {
          data[idx + c] = clampByte(128 + (src[br + c] - src[tl + c]) * 1.5);
        }
      }
    }
  }

  // 6. Pixel Art Mosaic Quantizer
  if ((effects.pixelArtSize || 0) >= 2) {
    const block = Math.max(2, Math.min(32, Math.round(effects.pixelArtSize)));
    for (let by = 0; by < height; by += block) {
      for (let bx = 0; bx < width; bx += block) {
        const bh = Math.min(block, height - by);
        const bw = Math.min(block, width - bx);
        let r = 0;
        let g = 0;
        let b = 0;
        let a = 0;
        let cnt = 0;
        for (let y = by; y < by + bh; y++) {
          for (let x = bx; x < bx + bw; x++) {
            const idx = (y * width + x) * 4;
            r += data[idx];
            g += data[idx + 1];
            b += data[idx + 2];
            a += data[idx + 3];
            cnt++;
          }
        }
        // Subtle 6-bit retro palette snapping for crisp pixel art look
        const qr = Math.round(r / cnt / 32) * 32;
        const qg = Math.round(g / cnt / 32) * 32;
        const qb = Math.round(b / cnt / 32) * 32;
        const qa = Math.round(a / cnt);
        for (let y = by; y < by + bh; y++) {
          for (let x = bx; x < bx + bw; x++) {
            const idx = (y * width + x) * 4;
            data[idx] = clampByte(qr);
            data[idx + 1] = clampByte(qg);
            data[idx + 2] = clampByte(qb);
            data[idx + 3] = clampByte(qa);
          }
        }
      }
    }
  }

  // 7. Halftone Dot Matrix
  if ((effects.halftoneSize || 0) >= 3) {
    const cell = Math.max(3, Math.min(16, Math.round(effects.halftoneSize)));
    const half = cell / 2;
    const maxR = half * 1.08;
    for (let cy = 0; cy < height; cy += cell) {
      for (let cx = 0; cx < width; cx += cell) {
        const ch = Math.min(cell, height - cy);
        const cw = Math.min(cell, width - cx);
        let lumaSum = 0;
        let cnt = 0;
        for (let y = cy; y < cy + ch; y++) {
          for (let x = cx; x < cx + cw; x++) {
            const idx = (y * width + x) * 4;
            lumaSum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
            cnt++;
          }
        }
        const avgLuma = cnt > 0 ? lumaSum / cnt : 255;
        const dotR = maxR * (1 - avgLuma / 255);
        const dotRSq = dotR * dotR;
        const centerX = cx + half;
        const centerY = cy + half;
        for (let y = cy; y < cy + ch; y++) {
          for (let x = cx; x < cx + cw; x++) {
            const dx = x - centerX;
            const dy = y - centerY;
            const inside = dx * dx + dy * dy <= dotRSq;
            const val = inside ? 22 : 244;
            const idx = (y * width + x) * 4;
            data[idx] = val;
            data[idx + 1] = val;
            data[idx + 2] = val;
          }
        }
      }
    }
  }

  // 8. Film Grain / Noise (deterministic LCG)
  if ((effects.noiseAmount || 0) >= 1) {
    const amp = (effects.noiseAmount / 100) * 65;
    let seed = 133791;
    for (let i = 0; i < data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = ((seed / 0xffffffff) - 0.5) * 2 * amp;
      data[i] = clampByte(data[i] + n);
      data[i + 1] = clampByte(data[i + 1] + n);
      data[i + 2] = clampByte(data[i + 2] + n);
    }
  }

  // 9. Selective Blur / Pixelate Censor Regions
  if (effects.censorRegions && effects.censorRegions.length > 0) {
    for (const region of effects.censorRegions) {
      applyCensorRegion(data, width, height, region);
    }
  }
}

/**
 * Applies rounded corner masking, solid frame borders, and optional bottom mirror reflection.
 */
export function applyCanvasDecorations(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  width: number,
  height: number,
  effects?: MediaEffectsConfig
): void {
  if (!effects) return;

  // Reflection overlay along bottom 22%
  if (effects.reflectionEnabled && height >= 24) {
    const reflH = Math.max(12, Math.round(height * 0.22));
    const snap = ctx.getImageData(0, height - reflH, width, reflH);
    const tmpCanvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(width, reflH)
        : Object.assign(document.createElement('canvas'), { width, height: reflH });
    const tmpCtx = tmpCanvas.getContext('2d') as
      | CanvasRenderingContext2D
      | OffscreenCanvasRenderingContext2D
      | null;
    if (tmpCtx) {
      tmpCtx.putImageData(snap, 0, 0);
      ctx.save();
      ctx.translate(0, height);
      ctx.scale(1, -1);
      ctx.globalAlpha = 0.28;
      ctx.drawImage(tmpCanvas as CanvasImageSource, 0, 0, width, reflH, 0, 0, width, reflH);
      ctx.restore();
    }
  }

  // Rounded corners mask
  if ((effects.borderRadiusPx || 0) > 0) {
    const r = Math.min(effects.borderRadiusPx, Math.min(width, height) / 2);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = '#000000';
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(width - r, 0);
    ctx.quadraticCurveTo(width, 0, width, r);
    ctx.lineTo(width, height - r);
    ctx.quadraticCurveTo(width, height, width - r, height);
    ctx.lineTo(r, height);
    ctx.quadraticCurveTo(0, height, 0, height - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Inset solid border
  if ((effects.borderWidthPx || 0) > 0) {
    const bw = Math.min(effects.borderWidthPx, Math.min(width, height) / 4);
    const r = Math.min(effects.borderRadiusPx || 0, Math.min(width, height) / 2);
    ctx.save();
    ctx.strokeStyle = effects.borderColor || '#FFFFFF';
    ctx.lineWidth = bw * 2;
    if (r > 0) {
      ctx.beginPath();
      ctx.moveTo(r, 0);
      ctx.lineTo(width - r, 0);
      ctx.quadraticCurveTo(width, 0, width, r);
      ctx.lineTo(width, height - r);
      ctx.quadraticCurveTo(width, height, width - r, height);
      ctx.lineTo(r, height);
      ctx.quadraticCurveTo(0, height, 0, height - r);
      ctx.lineTo(0, r);
      ctx.quadraticCurveTo(0, 0, r, 0);
      ctx.closePath();
      ctx.stroke();
    } else {
      ctx.strokeRect(0, 0, width, height);
    }
    ctx.restore();
  }
}
