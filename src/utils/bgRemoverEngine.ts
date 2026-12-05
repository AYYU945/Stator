/**
 * 100% Local In-Browser Image Background Remover Engine (v2).
 * Combines:
 *  - Multi-channel RGB Sobel edge detection & 5x5 local texture saliency
 *  - Smooth-gradient-aware Geodesic Barrier Distance (binary min-heap Dijkstra from all 4 borders)
 *  - Iterative Foreground/Background 3D color histogram likelihood & MRF boundary refinement
 *  - Topological interior hole-filling (protects white/dark panels inside solid subjects)
 *  - Joint bilateral edge-aware upsampling to full resolution + local-background color despill
 *  - Global perceptual chroma key + interactive Erase/Restore brush refinement
 */

export type BgRemoverMode = 'smart-matting' | 'chroma-global';
export type BgFillType = 'transparent' | 'solid' | 'gradient' | 'image';

export interface BgRemoverOptions {
  mode: BgRemoverMode;
  sensitivity: number; // 5..95 (default 36)
  edgeSoftness: number; // 0..10 px (default 1)
  despillStrength: number; // 0..100 % (default 40)
  edgeProtect: number; // 0..100 % Sobel edge barrier (default 55)
  chromaColor?: string; // Optional manual chroma target hex
  removeInteriorHoles?: boolean; // Optional: allow enclosed transparent holes (e.g. letter O)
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
  maxClusters: number = 8
): Array<[number, number, number]> {
  const samples: Array<[number, number, number]> = [];
  const stepX = Math.max(1, Math.floor(width / 56));
  const stepY = Math.max(1, Math.floor(height / 56));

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
 * Downsamples an RGBA buffer cleanly using box area-averaging.
 */
function downsampleRgba(
  src: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number
): Uint8ClampedArray {
  if (srcW === dstW && srcH === dstH) return src;
  const out = new Uint8ClampedArray(dstW * dstH * 4);
  const scaleX = srcW / dstW;
  const scaleY = srcH / dstH;

  for (let dy = 0; dy < dstH; dy++) {
    const sy0 = Math.floor(dy * scaleY);
    const sy1 = Math.min(srcH, Math.max(sy0 + 1, Math.ceil((dy + 1) * scaleY)));
    for (let dx = 0; dx < dstW; dx++) {
      const sx0 = Math.floor(dx * scaleX);
      const sx1 = Math.min(srcW, Math.max(sx0 + 1, Math.ceil((dx + 1) * scaleX)));
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      let cnt = 0;
      for (let sy = sy0; sy < sy1; sy++) {
        const row = sy * srcW * 4;
        for (let sx = sx0; sx < sx1; sx++) {
          const p = row + sx * 4;
          r += src[p];
          g += src[p + 1];
          b += src[p + 2];
          a += src[p + 3];
          cnt++;
        }
      }
      const dp = (dy * dstW + dx) * 4;
      const inv = cnt > 0 ? 1 / cnt : 1;
      out[dp] = Math.round(r * inv);
      out[dp + 1] = Math.round(g * inv);
      out[dp + 2] = Math.round(b * inv);
      out[dp + 3] = Math.round(a * inv);
    }
  }
  return out;
}

/**
 * Multi-channel RGB Sobel edge magnitude (0..255).
 * Captures both luminance edges and pure chromatic boundaries (e.g. red on gray, yellow on white)
 * while remaining near-zero on smooth studio backdrop gradients.
 */
function computeColorSobelMagnitude(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8Array {
  const grad = new Uint8Array(width * height);
  if (width < 3 || height < 3) return grad;

  for (let y = 1; y < height - 1; y++) {
    const row = y * width;
    for (let x = 1; x < width - 1; x++) {
      const i = row + x;
      const tl = (i - width - 1) * 4;
      const tc = (i - width) * 4;
      const tr = (i - width + 1) * 4;
      const ml = (i - 1) * 4;
      const mr = (i + 1) * 4;
      const bl = (i + width - 1) * 4;
      const bc = (i + width) * 4;
      const br = (i + width + 1) * 4;

      let sumSq = 0;
      for (let c = 0; c < 3; c++) {
        const gx =
          -rgba[tl + c] +
          rgba[tr + c] -
          2 * rgba[ml + c] +
          2 * rgba[mr + c] -
          rgba[bl + c] +
          rgba[br + c];
        const gy =
          -rgba[tl + c] -
          2 * rgba[tc + c] -
          rgba[tr + c] +
          rgba[bl + c] +
          2 * rgba[bc + c] +
          rgba[br + c];
        sumSq += gx * gx + gy * gy;
      }
      // Scaled so a crisp 40-unit RGB step registers ~75 while a smooth 2-unit gradient registers ~3
      const mag = Math.round(Math.sqrt(sumSq) * 0.24);
      grad[i] = mag > 255 ? 255 : mag;
    }
  }
  return grad;
}

/**
 * Fast 5x5 local standard deviation of luminance (0..255).
 * Flat backdrops and smooth studio sweeps yield ~0..5; textured subjects yield ~12..70.
 */
function computeLocalTextureMap(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): Uint8Array {
  const total = width * height;
  const lum = new Float32Array(total);
  const lumSq = new Float32Array(total);
  for (let i = 0, p = 0; i < total; i++, p += 4) {
    const l = rgba[p] * 0.299 + rgba[p + 1] * 0.587 + rgba[p + 2] * 0.114;
    lum[i] = l;
    lumSq[i] = l * l;
  }

  const r = 2;
  const diam = 5;
  const hMean = new Float32Array(total);
  const hMeanSq = new Float32Array(total);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    let s1 = 0;
    let s2 = 0;
    for (let k = -r; k <= r; k++) {
      const cx = Math.max(0, Math.min(width - 1, k));
      s1 += lum[row + cx];
      s2 += lumSq[row + cx];
    }
    for (let x = 0; x < width; x++) {
      hMean[row + x] = s1 / diam;
      hMeanSq[row + x] = s2 / diam;
      const addX = Math.min(width - 1, x + r + 1);
      const subX = Math.max(0, x - r);
      s1 += lum[row + addX] - lum[row + subX];
      s2 += lumSq[row + addX] - lumSq[row + subX];
    }
  }

  const tex = new Uint8Array(total);
  for (let x = 0; x < width; x++) {
    let s1 = 0;
    let s2 = 0;
    for (let k = -r; k <= r; k++) {
      const cy = Math.max(0, Math.min(height - 1, k));
      s1 += hMean[cy * width + x];
      s2 += hMeanSq[cy * width + x];
    }
    for (let y = 0; y < height; y++) {
      const m = s1 / diam;
      const m2 = s2 / diam;
      const std = Math.sqrt(Math.max(0, m2 - m * m));
      tex[y * width + x] = std > 255 ? 255 : Math.round(std);
      const addY = Math.min(height - 1, y + r + 1);
      const subY = Math.max(0, y - r);
      s1 += hMean[addY * width + x] - hMean[subY * width + x];
      s2 += hMeanSq[addY * width + x] - hMeanSq[subY * width + x];
    }
  }
  return tex;
}

/**
 * Compact typed-array binary min-heap for fast Dijkstra geodesic distance transforms.
 */
class MinHeap {
  private keys: Float32Array;
  private vals: Int32Array;
  public size = 0;

  constructor(capacity: number) {
    this.keys = new Float32Array(Math.max(16, capacity));
    this.vals = new Int32Array(Math.max(16, capacity));
  }

  private grow() {
    const nextCap = this.keys.length * 2;
    const nk = new Float32Array(nextCap);
    const nv = new Int32Array(nextCap);
    nk.set(this.keys);
    nv.set(this.vals);
    this.keys = nk;
    this.vals = nv;
  }

  push(key: number, val: number) {
    if (this.size >= this.keys.length) this.grow();
    let i = this.size++;
    this.keys[i] = key;
    this.vals[i] = val;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.keys[parent] <= this.keys[i]) break;
      const tk = this.keys[parent];
      const tv = this.vals[parent];
      this.keys[parent] = this.keys[i];
      this.vals[parent] = this.vals[i];
      this.keys[i] = tk;
      this.vals[i] = tv;
      i = parent;
    }
  }

  pop(): number {
    const top = this.vals[0];
    this.size--;
    if (this.size > 0) {
      this.keys[0] = this.keys[this.size];
      this.vals[0] = this.vals[this.size];
      let i = 0;
      const half = this.size >> 1;
      while (i < half) {
        let left = (i << 1) + 1;
        const right = left + 1;
        if (right < this.size && this.keys[right] < this.keys[left]) {
          left = right;
        }
        if (this.keys[i] <= this.keys[left]) break;
        const tk = this.keys[i];
        const tv = this.vals[i];
        this.keys[i] = this.keys[left];
        this.vals[i] = this.vals[left];
        this.keys[left] = tk;
        this.vals[left] = tv;
        i = left;
      }
    }
    return top;
  }

  peekKey(): number {
    return this.keys[0];
  }
}

/**
 * Computes edge- & gradient-weighted geodesic barrier distance from all 4 image borders.
 * Smooth studio gradients (low per-pixel color step & low texture) incur near-zero cost,
 * while sharp subject silhouettes incur a steep barrier jump.
 */
function computeBorderGeodesicDistance(
  rgba: Uint8ClampedArray,
  edgeMag: Uint8Array,
  texMag: Uint8Array,
  width: number,
  height: number,
  edgeProtectNorm: number,
  manualChromaRgb?: [number, number, number],
  manualChromaTol?: number
): Float32Array {
  const total = width * height;
  const dist = new Float32Array(total);
  dist.fill(1e9);
  const heap = new MinHeap(total);

  const seedBorder = (x: number, y: number, allowHighTex: boolean) => {
    const idx = y * width + x;
    if (dist[idx] === 0) return;
    const p = idx * 4;
    if (rgba[p + 3] <= 12) {
      dist[idx] = 0;
      heap.push(0, idx);
      return;
    }
    if (manualChromaRgb && manualChromaTol !== undefined) {
      const cd = perceptualColorDistance(
        rgba[p],
        rgba[p + 1],
        rgba[p + 2],
        manualChromaRgb[0],
        manualChromaRgb[1],
        manualChromaRgb[2]
      );
      if (cd <= manualChromaTol * 1.25) {
        dist[idx] = cd * 0.15;
        heap.push(dist[idx], idx);
      }
      return;
    }
    // Avoid seeding directly inside a high-texture foreground object touching an edge
    if (!allowHighTex && texMag[idx] > 22 && edgeMag[idx] > 28) return;
    dist[idx] = 0;
    heap.push(0, idx);
  };

  for (let x = 0; x < width; x++) {
    seedBorder(x, 0, false);
    seedBorder(x, height - 1, false);
  }
  for (let y = 1; y < height - 1; y++) {
    seedBorder(0, y, false);
    seedBorder(width - 1, y, false);
  }

  // Fallback: if all border pixels were high-texture (e.g. very noisy photo), seed all perimeter pixels
  if (heap.size === 0) {
    for (let x = 0; x < width; x++) {
      seedBorder(x, 0, true);
      seedBorder(x, height - 1, true);
    }
    for (let y = 1; y < height - 1; y++) {
      seedBorder(0, y, true);
      seedBorder(width - 1, y, true);
    }
  }

  const edgeScale = 0.55 + edgeProtectNorm * 1.45; // 0.55 .. 2.0
  const gradSlack = 13 - edgeProtectNorm * 5; // 8..13: smooth studio gradients cost 0
  const colorSlack = 11 - edgeProtectNorm * 4; // 7..11: gentle lighting ramps cost 0

  while (heap.size > 0) {
    const curCost = heap.peekKey();
    const u = heap.pop();
    if (curCost > dist[u] + 1e-4) continue;

    const ux = u % width;
    const uy = (u - ux) / width;
    const up = u * 4;
    const ur = rgba[up];
    const ug = rgba[up + 1];
    const ub = rgba[up + 2];
    const uEdge = edgeMag[u];

    const n0 = ux > 0 ? u - 1 : -1;
    const n1 = ux < width - 1 ? u + 1 : -1;
    const n2 = uy > 0 ? u - width : -1;
    const n3 = uy < height - 1 ? u + width : -1;

    for (let k = 0; k < 4; k++) {
      const v = k === 0 ? n0 : k === 1 ? n1 : k === 2 ? n2 : n3;
      if (v < 0) continue;

      const vp = v * 4;
      let stepCost = 0;

      if (rgba[vp + 3] <= 12) {
        stepCost = 0;
      } else {
        const vr = rgba[vp];
        const vg = rgba[vp + 1];
        const vb = rgba[vp + 2];
        const cDiff = perceptualColorDistance(ur, ug, ub, vr, vg, vb);
        const vEdge = edgeMag[v];
        const peakEdge = vEdge > uEdge ? vEdge : uEdge;
        const vTex = texMag[v];

        // Gate edge & texture barriers by actual directional color jump cDiff so
        // stepping parallel to a smooth studio gradient / horizon band costs 0.
        const dirGate = cDiff <= 3 ? 0 : Math.min(1, (cDiff - 3) / 22);
        const effColor = cDiff > colorSlack ? cDiff - colorSlack : 0;
        const effEdge = peakEdge > gradSlack ? (peakEdge - gradSlack) * dirGate : 0;
        const effTex = vTex > 12 ? (vTex - 12) * 0.45 * dirGate : 0;

        stepCost =
          effColor * (0.55 + edgeScale * 0.018 * effEdge) +
          effEdge * (0.85 * edgeScale) +
          effTex;

        if (manualChromaRgb && manualChromaTol !== undefined) {
          const cd = perceptualColorDistance(
            vr,
            vg,
            vb,
            manualChromaRgb[0],
            manualChromaRgb[1],
            manualChromaRgb[2]
          );
          if (cd > manualChromaTol) {
            stepCost += (cd - manualChromaTol) * 1.6;
          }
        }
      }

      const nextCost = curCost + stepCost;
      if (nextCost < dist[v]) {
        dist[v] = nextCost;
        heap.push(nextCost, v);
      }
    }
  }

  return dist;
}

/**
 * 1-pixel morphological closing (dilate foreground then erode foreground)
 * to seal thin 1-2px hairline contour leaks before topological hole filling.
 */
function morphCloseForeground(
  binaryFg: Uint8Array,
  width: number,
  height: number
): Uint8Array {
  const total = width * height;
  const dilated = new Uint8Array(total);
  const closed = new Uint8Array(total);

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      if (
        binaryFg[i] ||
        (x > 0 && binaryFg[i - 1]) ||
        (x < width - 1 && binaryFg[i + 1]) ||
        (y > 0 && binaryFg[i - width]) ||
        (y < height - 1 && binaryFg[i + width])
      ) {
        dilated[i] = 1;
      }
    }
  }

  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const i = row + x;
      if (
        dilated[i] &&
        (x === 0 || dilated[i - 1]) &&
        (x === width - 1 || dilated[i + 1]) &&
        (y === 0 || dilated[i - width]) &&
        (y === height - 1 || dilated[i + width])
      ) {
        closed[i] = 1;
      }
    }
  }

  return closed;
}

/**
 * Enforces topological consistency:
 * 1) Any background region completely enclosed inside the foreground (unreachable from borders)
 *    is restored to foreground (prevents white/dark panels inside subjects from becoming holes!).
 * 2) Removes tiny disconnected foreground speckles (< 0.2% of image area).
 */
function cleanTopology(
  binaryFg: Uint8Array,
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  removeInteriorHoles: boolean
): Uint8Array {
  const total = width * height;
  const queue = new Int32Array(total);
  const out = new Uint8Array(binaryFg);

  if (!removeInteriorHoles) {
    // Flood-fill background strictly from the 4 outer borders
    const borderBg = new Uint8Array(total);
    let head = 0;
    let tail = 0;

    const pushIfBg = (idx: number) => {
      if (borderBg[idx]) return;
      if (out[idx] === 0 || rgba[idx * 4 + 3] <= 12) {
        borderBg[idx] = 1;
        queue[tail++] = idx;
      }
    };

    for (let x = 0; x < width; x++) {
      pushIfBg(x);
      pushIfBg((height - 1) * width + x);
    }
    for (let y = 1; y < height - 1; y++) {
      pushIfBg(y * width);
      pushIfBg(y * width + (width - 1));
    }

    while (head < tail) {
      const u = queue[head++];
      const ux = u % width;
      const uy = (u - ux) / width;
      if (ux > 0) pushIfBg(u - 1);
      if (ux < width - 1) pushIfBg(u + 1);
      if (uy > 0) pushIfBg(u - width);
      if (uy < height - 1) pushIfBg(u + width);
    }

    // Any pixel NOT reachable as border background becomes foreground (unless originally transparent)
    for (let i = 0; i < total; i++) {
      if (!borderBg[i] && rgba[i * 4 + 3] > 12) {
        out[i] = 1;
      }
    }
  }

  // Remove tiny isolated foreground speckles (< 0.2% of image area, min 8px)
  const visited = new Uint8Array(total);
  const minArea = Math.max(8, Math.round(total * 0.002));
  const compIndices = new Int32Array(total);

  for (let i = 0; i < total; i++) {
    if (!out[i] || visited[i]) continue;
    let head = 0;
    let tail = 0;
    visited[i] = 1;
    queue[tail++] = i;
    let count = 0;

    while (head < tail) {
      const u = queue[head++];
      compIndices[count++] = u;
      const ux = u % width;
      const uy = (u - ux) / width;
      const tryFg = (v: number) => {
        if (out[v] && !visited[v]) {
          visited[v] = 1;
          queue[tail++] = v;
        }
      };
      if (ux > 0) tryFg(u - 1);
      if (ux < width - 1) tryFg(u + 1);
      if (uy > 0) tryFg(u - width);
      if (uy < height - 1) tryFg(u + width);
    }

    if (count < minArea) {
      for (let k = 0; k < count; k++) {
        out[compIndices[k]] = 0;
      }
    }
  }

  return out;
}

/**
 * Refines the initial geodesic binary mask using 3D quantized RGB color histograms
 * (GrabCut-style FG vs BG log-likelihood) strictly along the uncertain boundary band.
 */
function refineMaskWithColorModel(
  rgba: Uint8ClampedArray,
  geoDist: Float32Array,
  edgeMag: Uint8Array,
  width: number,
  height: number,
  geoThreshold: number
): Uint8Array {
  const total = width * height;
  const fg = new Uint8Array(total);

  // 12x12x12 = 1728 RGB histogram bins
  const BINS = 12;
  const bgHist = new Float32Array(BINS * BINS * BINS);
  const fgHist = new Float32Array(BINS * BINS * BINS);
  bgHist.fill(0.5); // Laplace smoothing
  fgHist.fill(0.5);
  let bgTotal = 0.5 * bgHist.length;
  let fgTotal = 0.5 * fgHist.length;

  const binOf = (r: number, g: number, b: number) => {
    const br = Math.min(BINS - 1, (r * BINS) >> 8);
    const bg = Math.min(BINS - 1, (g * BINS) >> 8);
    const bb = Math.min(BINS - 1, (b * BINS) >> 8);
    return (br * BINS + bg) * BINS + bb;
  };

  for (let i = 0, p = 0; i < total; i++, p += 4) {
    if (rgba[p + 3] <= 12) {
      fg[i] = 0;
      continue;
    }
    const d = geoDist[i];
    const isFg = d > geoThreshold ? 1 : 0;
    fg[i] = isFg;

    const bin = binOf(rgba[p], rgba[p + 1], rgba[p + 2]);
    if (d <= geoThreshold * 0.45) {
      bgHist[bin] += 1;
      bgTotal += 1;
    } else if (d >= geoThreshold * 1.45) {
      fgHist[bin] += 1;
      fgTotal += 1;
    }
  }

  // Only run color-likelihood boundary refinement if both models have meaningful evidence
  if (bgTotal < 25 || fgTotal < 25) return fg;

  const logBgTotal = Math.log(bgTotal);
  const logFgTotal = Math.log(fgTotal);
  const refined = new Uint8Array(fg);

  // 2 passes of edge-aware MRF smoothing strictly along the immediate boundary band [0.72*T .. 1.15*T]
  // Clamping LLR prevents background-colored panels inside a subject (e.g. dark panels above a dark floor,
  // or white panels against a light studio wall) from overriding a valid geodesic contour barrier.
  const lowBand = geoThreshold * 0.72;
  const highBand = geoThreshold * 1.15;

  for (let iter = 0; iter < 2; iter++) {
    const src = iter === 0 ? fg : new Uint8Array(refined);
    for (let y = 1; y < height - 1; y++) {
      const row = y * width;
      for (let x = 1; x < width - 1; x++) {
        const i = row + x;
        const d = geoDist[i];
        if (d < lowBand || d > highBand) continue;
        const p = i * 4;
        if (rgba[p + 3] <= 12) continue;

        const r = rgba[p];
        const g = rgba[p + 1];
        const b = rgba[p + 2];
        const bin = binOf(r, g, b);
        const rawLlr =
          Math.log(fgHist[bin]) - logFgTotal - (Math.log(bgHist[bin]) - logBgTotal);
        const llr = Math.max(-0.85, Math.min(1.6, rawLlr));

        // Edge-weighted neighbor voting (stronger attraction to same-color neighbors)
        let voteFg = 0;
        let voteBg = 0;
        const nIdx = [i - 1, i + 1, i - width, i + width];
        for (let k = 0; k < 4; k++) {
          const ni = nIdx[k];
          const np = ni * 4;
          const cd = perceptualColorDistance(r, g, b, rgba[np], rgba[np + 1], rgba[np + 2]);
          const w = Math.exp(-(cd * cd) / 2800);
          if (src[ni]) voteFg += w;
          else voteBg += w;
        }

        const geoScore = (d - geoThreshold) / Math.max(10, geoThreshold * 0.35);
        const edgeBonus = edgeMag[i] > 24 ? 0.45 : 0;
        const score = geoScore * 1.5 + llr * 0.35 + (voteFg - voteBg) * 0.55 + edgeBonus;
        refined[i] = score > 0 ? 1 : 0;
      }
    }
  }

  return refined;
}

/**
 * Edge-aware joint bilateral upsampling from working resolution (workW x workH)
 * back to full image resolution (dstW x dstH).
 * Interior & exterior pixels copy in O(1); boundary pixels snap crisply to full-res RGB edges.
 */
function upsampleMaskJointBilateral(
  workRgba: Uint8ClampedArray,
  workMask: Uint8ClampedArray,
  workW: number,
  workH: number,
  fullRgba: Uint8ClampedArray,
  fullW: number,
  fullH: number
): Uint8ClampedArray {
  if (workW === fullW && workH === fullH) {
    return new Uint8ClampedArray(workMask);
  }

  const out = new Uint8ClampedArray(fullW * fullH);
  const scaleX = workW / fullW;
  const scaleY = workH / fullH;
  const colorSigmaSq2 = 2 * 42 * 42; // perceptual color affinity sigma

  for (let fy = 0; fy < fullH; fy++) {
    const wyFloat = (fy + 0.5) * scaleY - 0.5;
    const wy0 = Math.max(0, Math.min(workH - 1, Math.round(wyFloat)));
    const fRow = fy * fullW;

    for (let fx = 0; fx < fullW; fx++) {
      const fi = fRow + fx;
      const fp = fi * 4;
      const srcA = fullRgba[fp + 3];
      if (srcA <= 8) {
        out[fi] = 0;
        continue;
      }

      const wxFloat = (fx + 0.5) * scaleX - 0.5;
      const wx0 = Math.max(0, Math.min(workW - 1, Math.round(wxFloat)));

      // Fast path: check if 3x3 working neighborhood is uniform 0 or 255
      let minM = 255;
      let maxM = 0;
      const yMin = wy0 > 0 ? wy0 - 1 : 0;
      const yMax = wy0 < workH - 1 ? wy0 + 1 : workH - 1;
      const xMin = wx0 > 0 ? wx0 - 1 : 0;
      const xMax = wx0 < workW - 1 ? wx0 + 1 : workW - 1;

      for (let wy = yMin; wy <= yMax; wy++) {
        const wRow = wy * workW;
        for (let wx = xMin; wx <= xMax; wx++) {
          const mv = workMask[wRow + wx];
          if (mv < minM) minM = mv;
          if (mv > maxM) maxM = mv;
        }
      }

      if (minM === maxM) {
        out[fi] = minM === 255 ? srcA : minM === 0 ? 0 : Math.min(srcA, minM);
        continue;
      }

      // Boundary band: joint bilateral interpolation guided by full-res RGB
      const fr = fullRgba[fp];
      const fg = fullRgba[fp + 1];
      const fb = fullRgba[fp + 2];

      let wSum = 0;
      let aSum = 0;
      for (let wy = yMin; wy <= yMax; wy++) {
        const dy = wy - wyFloat;
        const wRow = wy * workW;
        for (let wx = xMin; wx <= xMax; wx++) {
          const dx = wx - wxFloat;
          const wi = wRow + wx;
          const wp = wi * 4;
          const cd = perceptualColorDistance(
            fr,
            fg,
            fb,
            workRgba[wp],
            workRgba[wp + 1],
            workRgba[wp + 2]
          );
          const spatialW = Math.exp(-(dx * dx + dy * dy) * 0.55);
          const colorW = Math.exp(-(cd * cd) / colorSigmaSq2);
          const w = spatialW * colorW + 1e-6;
          wSum += w;
          aSum += w * workMask[wi];
        }
      }

      const blended = aSum / wSum;
      // Gently sharpen mid-tones for crisp anti-aliased silhouettes without fuzzy halos
      const t = blended / 255;
      const crisp = t <= 0.15 ? 0 : t >= 0.85 ? 1 : (t - 0.15) / 0.7;
      out[fi] = Math.min(srcA, Math.round(crisp * 255));
    }
  }

  return out;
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
  const clusters = options.chromaColor
    ? [hexToRgb(options.chromaColor)]
    : extractPerimeterClusters(rgba, width, height, 8);
  const bgRgb = clusters[0] || [255, 255, 255];

  const sensClamped = Math.max(5, Math.min(95, options.sensitivity));
  const threshold = 18 + (sensClamped / 100) * 235;
  const softBand = Math.max(12, threshold * 0.32);

  let rawMask: Uint8ClampedArray;

  if (options.mode === 'chroma-global') {
    rawMask = new Uint8ClampedArray(total);
    const minDistToBg = (r: number, g: number, b: number): number => {
      let best = Infinity;
      for (let c = 0; c < clusters.length; c++) {
        const [cr, cg, cb] = clusters[c];
        const d = perceptualColorDistance(r, g, b, cr, cg, cb);
        if (d < best) best = d;
      }
      return best;
    };

    for (let i = 0, p = 0; i < total; i++, p += 4) {
      const srcA = rgba[p + 3];
      if (srcA <= 8) {
        rawMask[i] = 0;
        continue;
      }
      const d = minDistToBg(rgba[p], rgba[p + 1], rgba[p + 2]);
      if (d <= threshold) {
        rawMask[i] = 0;
      } else if (d < threshold + softBand) {
        const t = (d - threshold) / softBand;
        rawMask[i] = Math.round(t * srcA);
      } else {
        rawMask[i] = srcA;
      }
    }
  } else {
    // v2 Smart Subject Matting:
    // Multi-channel Sobel + Texture + Geodesic Barrier Distance + GrabCut Color Likelihood + Hole Filling + Joint Bilateral Upsample
    const MAX_WORK_EDGE = 260;
    const scale = Math.min(1, MAX_WORK_EDGE / Math.max(width, height));
    const workW = Math.max(4, Math.round(width * scale));
    const workH = Math.max(4, Math.round(height * scale));
    const workRgba = downsampleRgba(rgba, width, height, workW, workH);

    const edgeMag = computeColorSobelMagnitude(workRgba, workW, workH);
    const texMag = computeLocalTextureMap(workRgba, workW, workH);
    const edgeProtectNorm = Math.max(0, Math.min(1, (options.edgeProtect ?? 55) / 100));

    const manualRgb = options.chromaColor ? hexToRgb(options.chromaColor) : undefined;
    const geoDist = computeBorderGeodesicDistance(
      workRgba,
      edgeMag,
      texMag,
      workW,
      workH,
      edgeProtectNorm,
      manualRgb,
      manualRgb ? threshold : undefined
    );

    // Map sensitivity (5..95) -> directional geodesic barrier threshold (~16..185)
    // Because directional gating keeps smooth/two-tone studio gradients near geoDist 0..16,
    // default sensitivity 34-36 => ~48 cleanly removes full studio sweeps while blocking even
    // subtle dark-on-dark or white-on-grey object rims (geoDist ~65..600+).
    const normSens = (sensClamped - 5) / 90; // 0..1
    const geoThreshold = 16 + normSens * 75 + normSens * normSens * 95;

    const refinedFg = refineMaskWithColorModel(
      workRgba,
      geoDist,
      edgeMag,
      workW,
      workH,
      geoThreshold
    );

    const closedFg = morphCloseForeground(refinedFg, workW, workH);
    const cleanFg = cleanTopology(
      closedFg,
      workRgba,
      workW,
      workH,
      Boolean(options.removeInteriorHoles)
    );

    // Build soft alpha at working resolution using geodesic ramp right along the silhouette
    const workMask = new Uint8ClampedArray(workW * workH);
    const geoBand = Math.max(16, geoThreshold * 0.28);
    for (let i = 0; i < workMask.length; i++) {
      if (workRgba[i * 4 + 3] <= 12) {
        workMask[i] = 0;
      } else if (cleanFg[i]) {
        workMask[i] = 255;
      } else {
        // Keep tiny anti-aliased shoulder just outside the rim
        const d = geoDist[i];
        if (d > geoThreshold - geoBand && d < geoThreshold) {
          const nearFg =
            (i % workW > 0 && cleanFg[i - 1]) ||
            (i % workW < workW - 1 && cleanFg[i + 1]) ||
            (i >= workW && cleanFg[i - workW]) ||
            (i + workW < workMask.length && cleanFg[i + workW]);
          workMask[i] = nearFg ? Math.round(((d - (geoThreshold - geoBand)) / geoBand) * 140) : 0;
        } else {
          workMask[i] = 0;
        }
      }
    }

    rawMask = upsampleMaskJointBilateral(
      workRgba,
      workMask,
      workW,
      workH,
      rgba,
      width,
      height
    );
  }

  const finalMask =
    options.edgeSoftness > 0
      ? featherAlphaMask(rawMask, width, height, options.edgeSoftness)
      : rawMask;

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
 * When width & height are provided, estimates local nearest background color for accurate
 * two-tone / gradient backdrop despilling without halo color shifts.
 */
export function buildCutoutImageData(
  sourceRgba: Uint8ClampedArray,
  alphaMask: Uint8ClampedArray,
  bgRgb: [number, number, number],
  despillStrength: number,
  width?: number,
  height?: number
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(sourceRgba);
  const despill = Math.max(0, Math.min(1, despillStrength / 100));
  const [fallbackBr, fallbackBg, fallbackBb] = bgRgb;
  const hasDims = Boolean(width && height && width * height === alphaMask.length);

  for (let i = 0, p = 0; i < alphaMask.length; i++, p += 4) {
    const a = alphaMask[i];
    out[p + 3] = a;
    if (a === 0) {
      out[p] = 0;
      out[p + 1] = 0;
      out[p + 2] = 0;
    } else if (despill > 0 && a < 245) {
      let br = fallbackBr;
      let bg = fallbackBg;
      let bb = fallbackBb;

      if (hasDims && width && height) {
        const cx = i % width;
        const cy = (i - cx) / width;
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let cnt = 0;
        for (let dy = -3; dy <= 3; dy += 2) {
          const ny = cy + dy;
          if (ny < 0 || ny >= height) continue;
          const nRow = ny * width;
          for (let dx = -3; dx <= 3; dx += 2) {
            const nx = cx + dx;
            if (nx < 0 || nx >= width) continue;
            const ni = nRow + nx;
            if (alphaMask[ni] <= 20) {
              const np = ni * 4;
              sr += sourceRgba[np];
              sg += sourceRgba[np + 1];
              sb += sourceRgba[np + 2];
              cnt++;
            }
          }
        }
        if (cnt > 0) {
          br = sr / cnt;
          bg = sg / cnt;
          bb = sb / cnt;
        }
      }

      const edgeWeight = (1 - a / 255) * despill * 0.6;
      const denom = Math.max(0.3, 1 - edgeWeight);
      out[p] = Math.max(0, Math.min(255, Math.round((out[p] - br * edgeWeight) / denom)));
      out[p + 1] = Math.max(0, Math.min(255, Math.round((out[p + 1] - bg * edgeWeight) / denom)));
      out[p + 2] = Math.max(0, Math.min(255, Math.round((out[p + 2] - bb * edgeWeight) / denom)));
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
