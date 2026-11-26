export interface ImageQualityMetrics {
  psnrDb: number;
  ssim: number; // 0 .. 1
  meanAbsDiff: number;
  resizedComparison: boolean;
}

/**
 * Pure mathematical PSNR (Peak Signal-to-Noise Ratio in dB) on equal-length RGBA buffers.
 */
export function computePSNRFromRgba(
  rgbaA: Uint8ClampedArray | Uint8Array,
  rgbaB: Uint8ClampedArray | Uint8Array
): number {
  const len = Math.min(rgbaA.length, rgbaB.length);
  if (len < 4) return 0;
  let sumSq = 0;
  const channels = Math.floor(len / 4) * 3;
  for (let i = 0; i + 2 < len; i += 4) {
    const dr = rgbaA[i] - rgbaB[i];
    const dg = rgbaA[i + 1] - rgbaB[i + 1];
    const db = rgbaA[i + 2] - rgbaB[i + 2];
    sumSq += dr * dr + dg * dg + db * db;
  }
  const mse = sumSq / Math.max(1, channels);
  if (mse <= 0.0001) return 99.9;
  return Number((10 * Math.log10((255 * 255) / mse)).toFixed(2));
}

/**
 * Pure block-wise Structural Similarity Index (SSIM) on luminance (BT.601 Y) over 8x8 windows.
 * Returns a score in [0, 1] where 1.000 represents identical structure.
 */
export function computeSSIMFromRgba(
  rgbaA: Uint8ClampedArray | Uint8Array,
  rgbaB: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): number {
  if (width < 2 || height < 2) return 1;
  const n = width * height;
  const lumA = new Float32Array(n);
  const lumB = new Float32Array(n);

  for (let p = 0; p < n; p++) {
    const idx = p * 4;
    lumA[p] = 0.299 * rgbaA[idx] + 0.587 * rgbaA[idx + 1] + 0.114 * rgbaA[idx + 2];
    lumB[p] = 0.299 * rgbaB[idx] + 0.587 * rgbaB[idx + 1] + 0.114 * rgbaB[idx + 2];
  }

  const C1 = (0.01 * 255) ** 2; // 6.5025
  const C2 = (0.03 * 255) ** 2; // 58.5225
  const win = 8;

  let ssimSum = 0;
  let windowCount = 0;

  for (let y = 0; y < height; y += win) {
    const yEnd = Math.min(height, y + win);
    for (let x = 0; x < width; x += win) {
      const xEnd = Math.min(width, x + win);
      let count = 0;
      let sumA = 0;
      let sumB = 0;

      for (let yy = y; yy < yEnd; yy++) {
        const row = yy * width;
        for (let xx = x; xx < xEnd; xx++) {
          sumA += lumA[row + xx];
          sumB += lumB[row + xx];
          count++;
        }
      }
      if (count === 0) continue;
      const muA = sumA / count;
      const muB = sumB / count;

      let varA = 0;
      let varB = 0;
      let covAB = 0;
      for (let yy = y; yy < yEnd; yy++) {
        const row = yy * width;
        for (let xx = x; xx < xEnd; xx++) {
          const da = lumA[row + xx] - muA;
          const db = lumB[row + xx] - muB;
          varA += da * da;
          varB += db * db;
          covAB += da * db;
        }
      }
      varA /= count;
      varB /= count;
      covAB /= count;

      const numerator = (2 * muA * muB + C1) * (2 * covAB + C2);
      const denominator = (muA * muA + muB * muB + C1) * (varA + varB + C2);
      ssimSum += denominator > 0 ? numerator / denominator : 1;
      windowCount++;
    }
  }

  const raw = windowCount > 0 ? ssimSum / windowCount : 1;
  return Number(Math.max(0, Math.min(1, raw)).toFixed(4));
}

/**
 * Builds an amplified pixel-difference heatmap RGBA buffer highlighting compression artifacts:
 * Dark charcoal = identical pixels, amber/crimson/white = increasing luminance/chroma error.
 */
export function buildDiffHeatmapRgba(
  rgbaA: Uint8ClampedArray | Uint8Array,
  rgbaB: Uint8ClampedArray | Uint8Array,
  gain: number = 8
): { rgba: Uint8ClampedArray; meanAbsDiff: number } {
  const len = Math.min(rgbaA.length, rgbaB.length);
  const out = new Uint8ClampedArray(len);
  let totalDiff = 0;
  const pixels = Math.max(1, Math.floor(len / 4));

  for (let i = 0; i + 3 < len; i += 4) {
    const dr = Math.abs(rgbaA[i] - rgbaB[i]);
    const dg = Math.abs(rgbaA[i + 1] - rgbaB[i + 1]);
    const db = Math.abs(rgbaA[i + 2] - rgbaB[i + 2]);
    const avg = (dr + dg + db) / 3;
    totalDiff += avg;

    const amp = Math.min(255, Math.round(avg * gain));
    if (amp < 12) {
      out[i] = 16;
      out[i + 1] = 17;
      out[i + 2] = 20;
    } else if (amp < 128) {
      const t = (amp - 12) / 116;
      out[i] = Math.round(30 + t * 205);
      out[i + 1] = Math.round(40 + t * 130);
      out[i + 2] = Math.round(60 - t * 40);
    } else {
      const t = (amp - 128) / 127;
      out[i] = 245;
      out[i + 1] = Math.round(170 - t * 120);
      out[i + 2] = Math.round(20 + t * 180);
    }
    out[i + 3] = 255;
  }

  return {
    rgba: out,
    meanAbsDiff: Number((totalDiff / pixels).toFixed(2)),
  };
}

/**
 * Evaluates full image quality metrics (PSNR + SSIM) AND renders a Pixel Diff Heatmap PNG data URL.
 * Works even when the candidate was resized by evaluating at a normalized comparison canvas.
 */
export async function analyzeImageQualityAndDiff(
  originalFile: File,
  candidateBlob: Blob,
  diffGain: number = 8
): Promise<{ metrics: ImageQualityMetrics; diffDataUrl: string | null } | null> {
  try {
    const [bmpA, bmpB] = await Promise.all([
      createImageBitmap(originalFile),
      createImageBitmap(candidateBlob),
    ]);
    try {
      const resizedComparison = bmpA.width !== bmpB.width || bmpA.height !== bmpB.height;
      const maxDim = 640;
      const scale = Math.min(1, maxDim / Math.max(bmpA.width, bmpA.height, 1));
      const w = Math.max(8, Math.round(bmpA.width * scale));
      const h = Math.max(8, Math.round(bmpA.height * scale));

      const cA = document.createElement('canvas');
      const cB = document.createElement('canvas');
      cA.width = cB.width = w;
      cA.height = cB.height = h;
      const ctxA = cA.getContext('2d');
      const ctxB = cB.getContext('2d');
      if (!ctxA || !ctxB) return null;

      ctxA.imageSmoothingEnabled = true;
      ctxA.imageSmoothingQuality = 'high';
      ctxB.imageSmoothingEnabled = true;
      ctxB.imageSmoothingQuality = 'high';
      ctxA.drawImage(bmpA, 0, 0, w, h);
      ctxB.drawImage(bmpB, 0, 0, w, h);

      const dataA = ctxA.getImageData(0, 0, w, h).data;
      const dataB = ctxB.getImageData(0, 0, w, h).data;

      const psnrDb = computePSNRFromRgba(dataA, dataB);
      const ssim = computeSSIMFromRgba(dataA, dataB, w, h);
      const { rgba, meanAbsDiff } = buildDiffHeatmapRgba(dataA, dataB, diffGain);

      const cDiff = document.createElement('canvas');
      cDiff.width = w;
      cDiff.height = h;
      const ctxDiff = cDiff.getContext('2d');
      let diffDataUrl: string | null = null;
      if (ctxDiff) {
        const imgData = new ImageData(new Uint8ClampedArray(rgba), w, h);
        ctxDiff.putImageData(imgData, 0, 0);
        diffDataUrl = cDiff.toDataURL('image/png');
      }

      return {
        metrics: { psnrDb, ssim, meanAbsDiff, resizedComparison },
        diffDataUrl,
      };
    } finally {
      bmpA.close();
      bmpB.close();
    }
  } catch {
    return null;
  }
}
