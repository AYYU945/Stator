/**
 * 100% Local In-Browser Image Background Remover Engine.
 * Combines 4-border multi-cluster background modeling, perceptual RGB color distance,
 * Sobel gradient edge protection, flood-fill subject matting, global chroma key,
 * alpha feathering, color-spill despill, and interactive mask brush refinement.
 */

export type BgRemoverMode = 'smart-matting' | 'chroma-global';
export type BgFillType = 'transparent' | 'solid' | 'gradient' | 'image';

export interface BgRemoverOptions {
  mode: BgRemoverMode;
  sensitivity: number; // 5..95 (default 34)
  edgeSoftness: number; // 0..10 px (default 2)
  despillStrength: number; // 0..100 % (default 35)
  edgeProtect: number; // 0..100 % Sobel edge barrier (default 45)
  chromaColor?: string; // Optional manual chroma target hex
}

export interface BgCompositeOptions {
  fillType: BgFillType;
  solidColor: string;
  gradientStart: string;
  gradientEnd: string;
  gradientAngle: number;
  bgImage?: HTMLImageElement | ImageBitmap | null;
}

export interface BgRemovalMaskResult {
  width: number;
  height: number;
  /** Alpha mask 0..255 (255 = foreground kept, 0 = background removed) */
  alphaMask: Uint8ClampedArray;
  /** Estimated dominant background RGB sampled from perimeter */
  bgRgb: [number, number, number];
  /** Fraction of pixels classified as foreground (0..1) */
  foregroundRatio: number;
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '#FFFFFF').replace('#', '').trim();
  const parseByte = (s: string, fallback: number) => {
    const n = parseInt(s, 16);
    return Number.isNaN(n) ? fallback : n;
  };
  if (clean.length === 3) {
    return [
      parseByte(clean[0] + clean[0], 255),
      parseByte(clean[1] + clean[1], 255),
      parseByte(clean[2] + clean[2], 255),
    ];
  }
  if (clean.length >= 6) {
    return [
      parseByte(clean.slice(0, 2), 0),
      parseByte(clean.slice(2, 4), 0),
      parseByte(clean.slice(4, 6), 0),
    ];
  }
  return [255, 255, 255];
}

/**
 * Redmean perceptual RGB distance (0..~765), much closer to human perception than plain Euclidean RGB.
 */
export function perceptualColorDistance(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const rmean = (r1 + r2) * 0.5;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(
    (2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db
  );
}

/**
 * Samples border pixels around all 4 edges and builds up to K representative background color clusters.
 */
export function extractPerimeterClusters(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  maxClusters: number = 6
): Array<[number, number, number]> {
  const samples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(width / 48));
  const stepY = Math.max(1, Math.floor(height / 48));

  const pushPx = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (rgba[idx + 3] < 20) return;
    samples.push([rgba[idx], rgba[idx + 1], rgba[idx + 2]]);
  };

  for (let x = 0; x < width; x += stepX) {
    pushPx(x, 0);
    pushPx(x, height - 1);
    if (height > 6) {
      pushPx(x, 2);
      pushPx(x, height - 3);
    }
  }
  for (let y = 0; y < height; y += stepY) {
    pushPx(0, y);
    pushPx(width - 1, y);
    if (width > 6) {
      pushPx(2, y);
      pushPx(width - 3, y);
    }
  }

  if (samples.length === 0) return [[255, 255, 255]];

  // Greedy cluster merging within perceptual distance 36
  const clusters: Array<{ r: number; g: number; b: number; count: number }> = [];
  for (const [r, g, b] of samples) {
    let matched = false;
    for (const c of clusters) {
      const cr = c.r / c.count;
      const cg = c.g / c.count;
      const cb = c.b / c.count;
      if (perceptualColorDistance(r, g, b, cr, cg, cb) < 38) {
        c.r += r;
        c.g += g;
        c.b += b;
        c.count++;
        matched = true;
        break;
      }
    }
    if (!matched && clusters.length < maxClusters * 2) {
      clusters.push({ r, g, b, count: 1 });
    }
  }

  clusters.sort((a, b) => b.count - a.count);
  return clusters
    .slice(0, maxClusters)
    .map((c) => [Math.round(c.r / c.count), Math.round(c.g / c.count), Math.round(c.b / c.count)]);
}

/**
 * Computes fast grayscale Sobel edge magnitude (0..255) to prevent flood-fill bleeding into subject edges.
 */
function computeSobelMagnitude(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8Array {
  const lum = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < lum.length; i++, p += 4) {
    lum[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
  }

  const grad = new Uint8Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      const gx =
        -lum[i - width - 1] +
        lum[i - width + 1] -
        2 * lum[i - 1] +
        2 * lum[i + 1] -
        lum[i + width - 1] +
        lum[i + width + 1];
      const gy =
        -lum[i - width - 1] -
        2 * lum[i - width] -
        lum[i - width + 1] +
        lum[i + width - 1] +
        2 * lum[i + width] +
        lum[i + width + 1];
      const mag = Math.min(255, (Math.abs(gx) + Math.abs(gy)) >> 2);
      grad[i] = mag;
    }
  }
  return grad;
}

/**
 * Separable box blur over an alpha channel for smooth edge feathering.
 */
export function featherAlphaMask(
  mask: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number
): Uint8ClampedArray {
  const r = Math.max(0, Math.min(12, Math.round(radius)));
  if (r === 0) return new Uint8ClampedArray(mask);

  const temp = new Uint8ClampedArray(mask.length);
  const out = new Uint8ClampedArray(mask.length);
  const diam = r * 2 + 1;

  // Horizontal pass
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += mask[row + Math.max(0, Math.min(width - 1, k))];
    }
    for (let x = 0; x < width; x++) {
      temp[row + x] = Math.round(sum / diam);
      const addX = Math.min(width - 1, x + r + 1);
      const subX = Math.max(0, x - r);
      sum += mask[row + addX] - mask[row + subX];
    }
  }

  // Vertical pass
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -r; k <= r; k++) {
      sum += temp[Math.max(0, Math.min(height - 1, k)) * width + x];
    }
    for (let y = 0; y < height; y++) {
      out[y * width + x] = Math.round(sum / diam);
      const addY = Math.min(height - 1, y + r + 1);
      const subY = Math.max(0, y - r);
      sum += temp[addY * width + x] - temp[subY * width + x];
    }
  }

  return out;
}

/**
 * Computes a subject foreground alpha mask (0..255) from raw RGBA pixels.
 */
export function computeBackgroundRemovalMask(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: BgRemoverOptions
): BgRemovalMaskResult {
  const total = width * height;
  const alphaMask = new Uint8ClampedArray(total);
  alphaMask.fill(255);

  const clusters = options.chromaColor
    ? [hexToRgb(options.chromaColor)]
    : extractPerimeterClusters(rgba, width, height, 6);
  const bgRgb = clusters[0] || [255, 255, 255];

  // Sensitivity maps 5..95 -> perceptual threshold 22..245
  const threshold = 18 + (Math.max(5, Math.min(95, options.sensitivity)) / 100) * 235;
  const softBand = Math.max(12, threshold * 0.32);

  const minDistToBg = (r: number, g: number, b: number): number => {
    let best = Infinity;
    for (let c = 0; c < clusters.length; c++) {
      const [cr, cg, cb] = clusters[c];
      const d = perceptualColorDistance(r, g, b, cr, cg, cb);
      if (d < best) best = d;
    }
    return best;
  };

  if (options.mode === 'chroma-global') {
    for (let i = 0, p = 0; i < total; i++, p += 4) {
      const srcA = rgba[p + 3];
      if (srcA <= 8) {
        alphaMask[i] = 0;
        continue;
      }
      const d = minDistToBg(rgba[p], rgba[p + 1], rgba[p + 2]);
      if (d <= threshold) {
        alphaMask[i] = 0;
      } else if (d < threshold + softBand) {
        const t = (d - threshold) / softBand;
        alphaMask[i] = Math.round(t * srcA);
      } else {
        alphaMask[i] = srcA;
      }
    }
  } else {
    // Smart Subject Matting: edge-connected flood-fill with Sobel boundary protection
    const grad = computeSobelMagnitude(rgba, width, height);
    const edgeLimit = 255 - Math.round((Math.max(0, Math.min(100, options.edgeProtect)) / 100) * 205);
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const tryEnqueueBorder = (x: number, y: number) => {
      const idx = y * width + x;
      if (visited[idx]) return;
      const p = idx * 4;
      const d = minDistToBg(rgba[p], rgba[p + 1], rgba[p + 2]);
      if (rgba[p + 3] <= 12 || d <= threshold * 1.15) {
        visited[idx] = 1;
        alphaMask[idx] = 0;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < width; x++) {
      tryEnqueueBorder(x, 0);
      tryEnqueueBorder(x, height - 1);
    }
    for (let y = 1; y < height - 1; y++) {
      tryEnqueueBorder(0, y);
      tryEnqueueBorder(width - 1, y);
    }

    while (head < tail) {
      const curr = queue[head++];
      const cx = curr % width;
      const cy = (curr - cx) / width;
      const cp = curr * 4;
      const cr = rgba[cp];
      const cg = rgba[cp + 1];
      const cb = rgba[cp + 2];

      const neighbors = [
        cx > 0 ? curr - 1 : -1,
        cx < width - 1 ? curr + 1 : -1,
        cy > 0 ? curr - width : -1,
        cy < height - 1 ? curr + width : -1,
      ];

      for (let n = 0; n < 4; n++) {
        const ni = neighbors[n];
        if (ni < 0 || visited[ni]) continue;

        const np = ni * 4;
        const na = rgba[np + 3];
        if (na <= 12) {
          visited[ni] = 1;
          alphaMask[ni] = 0;
          queue[tail++] = ni;
          continue;
        }

        const nr = rgba[np];
        const ng = rgba[np + 1];
        const nb = rgba[np + 2];

        const distBg = minDistToBg(nr, ng, nb);
        const distNeighbor = perceptualColorDistance(cr, cg, cb, nr, ng, nb);
        const edgeStrong = grad[ni] > edgeLimit;

        if (!edgeStrong && (distBg <= threshold || (distBg <= threshold * 1.25 && distNeighbor <= 24))) {
          visited[ni] = 1;
          alphaMask[ni] = 0;
          queue[tail++] = ni;
        } else if (distBg < threshold + softBand) {
          // Soft transition pixel on foreground boundary
          const t = Math.max(0, Math.min(1, (distBg - threshold) / softBand));
          alphaMask[ni] = Math.min(alphaMask[ni], Math.round(t * na));
        }
      }
    }

    // Preserve original alpha for untouched foreground pixels
    for (let i = 0, p = 0; i < total; i++, p += 4) {
      if (alphaMask[i] > rgba[p + 3]) {
        alphaMask[i] = rgba[p + 3];
      }
    }
  }

  const finalMask =
    options.edgeSoftness > 0
      ? featherAlphaMask(alphaMask, width, height, options.edgeSoftness)
      : alphaMask;

  let fgCount = 0;
  for (let i = 0; i < total; i++) {
    if (finalMask[i] > 127) fgCount++;
  }

  return {
    width,
    height,
    alphaMask: finalMask,
    bgRgb,
    foregroundRatio: total > 0 ? fgCount / total : 0,
  };
}

/**
 * Applies a circular soft brush stroke directly onto an alpha mask (for Erase / Restore refinement).
 */
export function applyMaskBrushStroke(
  mask: Uint8ClampedArray,
  width: number,
  height: number,
  centerX: number,
  centerY: number,
  radius: number,
  mode: 'erase' | 'restore'
): void {
  const r = Math.max(2, radius);
  const rSq = r * r;
  const minX = Math.max(0, Math.floor(centerX - r));
  const maxX = Math.min(width - 1, Math.ceil(centerX + r));
  const minY = Math.max(0, Math.floor(centerY - r));
  const maxY = Math.min(height - 1, Math.ceil(centerY + r));
  const targetVal = mode === 'restore' ? 255 : 0;

  for (let y = minY; y <= maxY; y++) {
    const dy = y - centerY;
    const row = y * width;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - centerX;
      const distSq = dx * dx + dy * dy;
      if (distSq > rSq) continue;
      const dist = Math.sqrt(distSq);
      const strength = dist < r * 0.65 ? 1 : 1 - (dist - r * 0.65) / (r * 0.35);
      const idx = row + x;
      mask[idx] = Math.round(mask[idx] + (targetVal - mask[idx]) * Math.max(0, Math.min(1, strength)));
    }
  }
}

/**
 * Applies alpha mask + optional color-spill despill along semi-transparent boundary pixels.
 */
export function buildCutoutImageData(
  sourceRgba: Uint8ClampedArray,
  alphaMask: Uint8ClampedArray,
  bgRgb: [number, number, number],
  despillStrength: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(sourceRgba);
  const despill = Math.max(0, Math.min(1, despillStrength / 100));
  const [br, bg, bb] = bgRgb;

  for (let i = 0, p = 0; i < alphaMask.length; i++, p += 4) {
    const a = alphaMask[i];
    out[p + 3] = a;
    if (a === 0) {
      out[p] = 0;
      out[p + 1] = 0;
      out[p + 2] = 0;
    } else if (despill > 0 && a < 245) {
      // Remove color bleed from original background on anti-aliased edge pixels
      const edgeWeight = (1 - a / 255) * despill * 0.65;
      out[p] = Math.max(0, Math.min(255, Math.round((out[p] - br * edgeWeight) / Math.max(0.25, 1 - edgeWeight))));
      out[p + 1] = Math.max(0, Math.min(255, Math.round((out[p + 1] - bg * edgeWeight) / Math.max(0.25, 1 - edgeWeight))));
      out[p + 2] = Math.max(0, Math.min(255, Math.round((out[p + 2] - bb * edgeWeight) / Math.max(0.25, 1 - edgeWeight))));
    }
  }
  return out;
}

/**
 * Renders the cutout onto a canvas with optional transparent/solid/gradient/custom-image background.
 */
export function renderBgRemovedComposite(
  targetCanvas: HTMLCanvasElement,
  cutoutRgba: Uint8ClampedArray,
  width: number,
  height: number,
  composite: BgCompositeOptions
): void {
  targetCanvas.width = width;
  targetCanvas.height = height;
  const ctx = targetCanvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);

  if (composite.fillType === 'solid') {
    ctx.fillStyle = composite.solidColor || '#F4F3F0';
    ctx.fillRect(0, 0, width, height);
  } else if (composite.fillType === 'gradient') {
    const rad = ((composite.gradientAngle || 135) * Math.PI) / 180;
    const cx = width / 2;
    const cy = height / 2;
    const len = Math.hypot(width, height) / 2;
    const grad = ctx.createLinearGradient(
      cx - Math.cos(rad) * len,
      cy - Math.sin(rad) * len,
      cx + Math.cos(rad) * len,
      cy + Math.sin(rad) * len
    );
    grad.addColorStop(0, composite.gradientStart || '#191A1D');
    grad.addColorStop(1, composite.gradientEnd || '#454852');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  } else if (composite.fillType === 'image' && composite.bgImage) {
    const imgW =
      'naturalWidth' in composite.bgImage ? composite.bgImage.naturalWidth : composite.bgImage.width;
    const imgH =
      'naturalHeight' in composite.bgImage ? composite.bgImage.naturalHeight : composite.bgImage.height;
    const scale = Math.max(width / Math.max(1, imgW), height / Math.max(1, imgH));
    const dw = imgW * scale;
    const dh = imgH * scale;
    ctx.drawImage(composite.bgImage, (width - dw) / 2, (height - dh) / 2, dw, dh);
  }

  const fgCanvas = document.createElement('canvas');
  fgCanvas.width = width;
  fgCanvas.height = height;
  const fgCtx = fgCanvas.getContext('2d');
  if (!fgCtx) return;
  const imgData = fgCtx.createImageData(width, height);
  imgData.data.set(cutoutRgba);
  fgCtx.putImageData(imgData, 0, 0);
  ctx.drawImage(fgCanvas, 0, 0);
}
