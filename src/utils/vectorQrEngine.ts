import QRCode from 'qrcode';

// ---------------------------------------------------------------------------
// 1. BITMAP-TO-SVG VECTOR TRACER (100% LOCAL IN-BROWSER)
// ---------------------------------------------------------------------------

export interface VectorTraceOptions {
  maxColors: number; // 2..12
  smoothing: number; // 0..3 Chaikin passes
  simplifyTolerance: number; // 0.4..3.5 px
  removeBackground: boolean;
}

export interface VectorTraceResult {
  svg: string;
  pathCount: number;
  nodeCount: number;
  palette: string[];
  byteSize: number;
}

interface Pt {
  x: number;
  y: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/**
 * Deterministic k-means color quantization returning centroid RGBs and per-pixel label array (-1 for transparent).
 */
function quantizeRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  kInput: number
): { centroids: Array<[number, number, number]>; labels: Int16Array } {
  const k = Math.max(2, Math.min(12, Math.round(kInput)));
  const total = width * height;
  const labels = new Int16Array(total).fill(-1);

  // Collect opaque samples (subsampled for fast deterministic initialization)
  const sampleStride = Math.max(1, Math.floor(total / 3000));
  const samples: Array<[number, number, number]> = [];
  for (let i = 0; i < total; i += sampleStride) {
    const p = i * 4;
    if (rgba[p + 3] >= 128) {
      samples.push([rgba[p], rgba[p + 1], rgba[p + 2]]);
    }
  }
  if (samples.length === 0) {
    return { centroids: [[0, 0, 0]], labels };
  }

  // Deterministic farthest-point seeding (fast, repeatable, no Math.random jitter)
  const centroids: Array<[number, number, number]> = [[...samples[0]]];
  while (centroids.length < k && centroids.length < samples.length) {
    let bestIdx = 0;
    let bestDist = -1;
    for (let s = 0; s < samples.length; s++) {
      const [sr, sg, sb] = samples[s];
      let minD = Infinity;
      for (const [cr, cg, cb] of centroids) {
        const d = (sr - cr) ** 2 + (sg - cg) ** 2 + (sb - cb) ** 2;
        if (d < minD) minD = d;
      }
      if (minD > bestDist) {
        bestDist = minD;
        bestIdx = s;
      }
    }
    centroids.push([...samples[bestIdx]]);
  }

  // 6 Lloyd iterations on samples
  for (let iter = 0; iter < 6; iter++) {
    const sums = centroids.map(() => [0, 0, 0, 0]);
    for (const [sr, sg, sb] of samples) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const [cr, cg, cb] = centroids[c];
        const d = (sr - cr) ** 2 + (sg - cg) ** 2 + (sb - cb) ** 2;
        if (d < bestD) {
          bestD = d;
          best = c;
        }
      }
      sums[best][0] += sr;
      sums[best][1] += sg;
      sums[best][2] += sb;
      sums[best][3] += 1;
    }
    for (let c = 0; c < centroids.length; c++) {
      if (sums[c][3] > 0) {
        centroids[c] = [
          Math.round(sums[c][0] / sums[c][3]),
          Math.round(sums[c][1] / sums[c][3]),
          Math.round(sums[c][2] / sums[c][3]),
        ];
      }
    }
  }

  // Assign every opaque pixel to nearest centroid
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    if (rgba[p + 3] < 128) continue;
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    let best = 0;
    let bestD = Infinity;
    for (let c = 0; c < centroids.length; c++) {
      const [cr, cg, cb] = centroids[c];
      const d = (r - cr) ** 2 + (g - cg) ** 2 + (b - cb) ** 2;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    labels[i] = best;
  }

  return { centroids, labels };
}

function perpDist(p: Pt, a: Pt, b: Pt): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function rdpSimplify(pts: Pt[], eps: number): Pt[] {
  if (pts.length <= 3 || eps <= 0) return pts;
  let maxDist = 0;
  let maxIdx = 0;
  const end = pts.length - 1;
  for (let i = 1; i < end; i++) {
    const d = perpDist(pts[i], pts[0], pts[end]);
    if (d > maxDist) {
      maxDist = d;
      maxIdx = i;
    }
  }
  if (maxDist > eps) {
    const left = rdpSimplify(pts.slice(0, maxIdx + 1), eps);
    const right = rdpSimplify(pts.slice(maxIdx), eps);
    return [...left.slice(0, -1), ...right];
  }
  return [pts[0], pts[end]];
}

function chaikinSmoothClosed(pts: Pt[], passes: number): Pt[] {
  let curr = pts;
  for (let p = 0; p < passes; p++) {
    if (curr.length < 3 || curr.length > 400) break;
    const next: Pt[] = [];
    const n = curr.length;
    for (let i = 0; i < n; i++) {
      const a = curr[i];
      const b = curr[(i + 1) % n];
      next.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 });
      next.push({ x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    curr = next;
  }
  return curr;
}

/**
 * Extracts closed boundary polygons for a binary color mask using directed boundary-edge walking.
 */
function extractMaskPolygons(
  labels: Int16Array,
  width: number,
  height: number,
  targetLabel: number
): Pt[][] {
  // Store directed boundary edges keyed by start vertex "(x,y)"
  const stride = width + 1;
  const edgeMap = new Map<number, number[]>();

  const addEdge = (x0: number, y0: number, x1: number, y1: number) => {
    const from = y0 * stride + x0;
    const to = y1 * stride + x1;
    let list = edgeMap.get(from);
    if (!list) {
      list = [];
      edgeMap.set(from, list);
    }
    list.push(to);
  };

  const isInside = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    return labels[y * width + x] === targetLabel;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (labels[y * width + x] !== targetLabel) continue;
      if (!isInside(x, y - 1)) addEdge(x, y, x + 1, y); // Top edge -> right
      if (!isInside(x + 1, y)) addEdge(x + 1, y, x + 1, y + 1); // Right edge -> down
      if (!isInside(x, y + 1)) addEdge(x + 1, y + 1, x, y + 1); // Bottom edge -> left
      if (!isInside(x - 1, y)) addEdge(x, y + 1, x, y); // Left edge -> up
    }
  }

  const loops: Pt[][] = [];
  for (const [startVertex, neighbors] of edgeMap.entries()) {
    while (neighbors.length > 0) {
      const loop: Pt[] = [];
      let curr = startVertex;
      let next = neighbors.pop()!;
      loop.push({ x: curr % stride, y: Math.floor(curr / stride) });

      let guard = 0;
      const maxSteps = (width + height) * 8 + 64;
      while (next !== startVertex && guard++ < maxSteps) {
        loop.push({ x: next % stride, y: Math.floor(next / stride) });
        const list = edgeMap.get(next);
        if (!list || list.length === 0) break;
        curr = next;
        next = list.pop()!;
      }

      if (loop.length >= 4) {
        // Collapse collinear grid vertices
        const compressed: Pt[] = [];
        const n = loop.length;
        for (let i = 0; i < n; i++) {
          const prev = loop[(i - 1 + n) % n];
          const pt = loop[i];
          const nxt = loop[(i + 1) % n];
          const cross = (pt.x - prev.x) * (nxt.y - pt.y) - (pt.y - prev.y) * (nxt.x - pt.x);
          if (Math.abs(cross) > 1e-4) compressed.push(pt);
        }
        if (compressed.length >= 3) loops.push(compressed);
      }
    }
  }
  return loops;
}

function polygonArea(pts: Pt[]): number {
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) * 0.5;
}

/**
 * Traces an RGBA bitmap into crisp, self-contained SVG vector paths 100% locally.
 */
export function traceBitmapToSvg(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options: VectorTraceOptions
): VectorTraceResult {
  const { centroids, labels } = quantizeRgba(rgba, width, height, options.maxColors);

  // Detect dominant border cluster if removeBackground is enabled
  let bgLabel = -1;
  if (options.removeBackground) {
    const borderCounts = new Int32Array(centroids.length);
    for (let x = 0; x < width; x++) {
      const t = labels[x];
      const b = labels[(height - 1) * width + x];
      if (t >= 0) borderCounts[t]++;
      if (b >= 0) borderCounts[b]++;
    }
    for (let y = 0; y < height; y++) {
      const l = labels[y * width];
      const r = labels[y * width + (width - 1)];
      if (l >= 0) borderCounts[l]++;
      if (r >= 0) borderCounts[r]++;
    }
    let bestCount = 0;
    for (let c = 0; c < borderCounts.length; c++) {
      if (borderCounts[c] > bestCount) {
        bestCount = borderCounts[c];
        bgLabel = c;
      }
    }
  }

  // Sort color layers by pixel area descending so larger shapes sit behind details
  const counts = new Int32Array(centroids.length);
  for (let i = 0; i < labels.length; i++) {
    if (labels[i] >= 0) counts[labels[i]]++;
  }
  const order = centroids
    .map((_, idx) => idx)
    .filter((idx) => idx !== bgLabel && counts[idx] > 0)
    .sort((a, b) => counts[b] - counts[a]);

  const pathElements: string[] = [];
  const palette: string[] = [];
  let pathCount = 0;
  let nodeCount = 0;
  const minArea = Math.max(2, (width * height) * 0.00018);

  for (const labelIdx of order) {
    const loops = extractMaskPolygons(labels, width, height, labelIdx);
    const dParts: string[] = [];

    for (const loop of loops) {
      if (polygonArea(loop) < minArea) continue;
      let pts = rdpSimplify([...loop, loop[0]], options.simplifyTolerance);
      if (pts.length > 2) pts = pts.slice(0, -1);
      if (options.smoothing > 0) {
        pts = chaikinSmoothClosed(pts, Math.min(3, Math.round(options.smoothing)));
      }
      if (pts.length < 3) continue;
      nodeCount += pts.length;
      const segs = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
      dParts.push(`${segs.join(' ')} Z`);
    }

    if (dParts.length > 0) {
      const [r, g, b] = centroids[labelIdx];
      const hex = rgbToHex(r, g, b);
      palette.push(hex);
      pathElements.push(`  <path fill="${hex}" fill-rule="evenodd" d="${dParts.join(' ')}" />`);
      pathCount++;
    }
  }

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
    ...pathElements,
    `</svg>`,
  ].join('\n');

  return {
    svg,
    pathCount,
    nodeCount,
    palette,
    byteSize: new TextEncoder().encode(svg).byteLength,
  };
}

// ---------------------------------------------------------------------------
// 2. STYLED QR CODE STUDIO (100% LOCAL ISO/IEC 18004)
// ---------------------------------------------------------------------------

export type QrErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';
export type QrModuleStyle = 'square' | 'rounded' | 'dots';
export type QrPayloadMode = 'text' | 'wifi' | 'vcard';

export interface StyledQrOptions {
  ecLevel: QrErrorCorrectionLevel;
  moduleStyle: QrModuleStyle;
  fgColor: string;
  bgColor: string;
  quietZone: number; // 1..8 modules
  sizePx: number; // 256..2048
  logoDataUrl?: string | null;
  logoScalePct?: number; // 12..28
}

export function buildQrPayloadText(
  mode: QrPayloadMode,
  fields: {
    text?: string;
    wifiSsid?: string;
    wifiPassword?: string;
    wifiEncryption?: 'WPA' | 'WEP' | 'nopass';
    vcardName?: string;
    vcardOrg?: string;
    vcardEmail?: string;
    vcardPhone?: string;
    vcardUrl?: string;
  }
): string {
  if (mode === 'wifi') {
    const esc = (s: string) => s.replace(/([\\;,:"])/g, '\\$1');
    const enc = fields.wifiEncryption || 'WPA';
    const ssid = esc(fields.wifiSsid || 'StatorStudio');
    const pass = enc === 'nopass' ? '' : esc(fields.wifiPassword || '');
    return `WIFI:T:${enc};S:${ssid};P:${pass};;`;
  }
  if (mode === 'vcard') {
    const lines = ['BEGIN:VCARD', 'VERSION:3.0'];
    if (fields.vcardName?.trim()) lines.push(`FN:${fields.vcardName.trim()}`);
    if (fields.vcardOrg?.trim()) lines.push(`ORG:${fields.vcardOrg.trim()}`);
    if (fields.vcardPhone?.trim()) lines.push(`TEL:${fields.vcardPhone.trim()}`);
    if (fields.vcardEmail?.trim()) lines.push(`EMAIL:${fields.vcardEmail.trim()}`);
    if (fields.vcardUrl?.trim()) lines.push(`URL:${fields.vcardUrl.trim()}`);
    lines.push('END:VCARD');
    return lines.join('\n');
  }
  return (fields.text || '').trim() || 'https://stator.local';
}

function isFinderZone(row: number, col: number, count: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= count - 7;
  const inBottomLeft = row >= count - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

/**
 * Generates a crisp, customizable vector SVG QR Code locally with module geometry & optional center logo.
 */
export function generateStyledQrSvg(
  payload: string,
  options: StyledQrOptions
): { svg: string; moduleCount: number; version: number } {
  const safePayload = (payload || '').trim() || 'https://stator.local';
  const ecLevel: QrErrorCorrectionLevel =
    options.logoDataUrl && (options.ecLevel === 'L' || options.ecLevel === 'M')
      ? 'H'
      : options.ecLevel;

  const qr = QRCode.create(safePayload, { errorCorrectionLevel: ecLevel });
  const count = qr.modules.size;
  const qz = Math.max(1, Math.min(8, Math.round(options.quietZone)));
  const totalModules = count + qz * 2;
  const sizePx = Math.max(160, Math.min(2048, Math.round(options.sizePx || 512)));

  // Optional center cutout radius in module units when a center logo is embedded
  const hasLogo = Boolean(options.logoDataUrl);
  const logoFrac = Math.max(0.14, Math.min(0.28, (options.logoScalePct ?? 22) / 100));
  const cutoutHalf = hasLogo ? (count * logoFrac) / 2 + 0.65 : 0;
  const centerIdx = (count - 1) / 2;

  const shapes: string[] = [];

  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (!qr.modules.get(r, c)) continue;
      if (hasLogo && Math.abs(r - centerIdx) <= cutoutHalf && Math.abs(c - centerIdx) <= cutoutHalf) {
        continue;
      }
      const x = c + qz;
      const y = r + qz;
      const isFinder = isFinderZone(r, c, count);

      if (options.moduleStyle === 'dots' && !isFinder) {
        shapes.push(
          `<circle cx="${(x + 0.5).toFixed(2)}" cy="${(y + 0.5).toFixed(2)}" r="0.44" fill="${options.fgColor}" />`
        );
      } else if (options.moduleStyle === 'rounded') {
        const rx = isFinder ? 0.16 : 0.34;
        shapes.push(
          `<rect x="${x}" y="${y}" width="1" height="1" rx="${rx}" ry="${rx}" fill="${options.fgColor}" />`
        );
      } else {
        shapes.push(`<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${options.fgColor}" />`);
      }
    }
  }

  let logoMarkup = '';
  if (hasLogo && options.logoDataUrl) {
    const logoModSize = count * logoFrac;
    const lx = qz + (count - logoModSize) / 2;
    const ly = qz + (count - logoModSize) / 2;
    const pad = 0.55;
    logoMarkup = [
      `  <rect x="${(lx - pad).toFixed(2)}" y="${(ly - pad).toFixed(2)}" width="${(logoModSize + pad * 2).toFixed(2)}" height="${(logoModSize + pad * 2).toFixed(2)}" rx="1.1" fill="${options.bgColor}" />`,
      `  <image href="${options.logoDataUrl}" x="${lx.toFixed(2)}" y="${ly.toFixed(2)}" width="${logoModSize.toFixed(2)}" height="${logoModSize.toFixed(2)}" preserveAspectRatio="xMidYMid meet" />`,
    ].join('\n');
  }

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalModules}" width="${sizePx}" height="${sizePx}" shape-rendering="geometricPrecision">`,
    `  <rect width="${totalModules}" height="${totalModules}" fill="${options.bgColor}" />`,
    `  ${shapes.join('\n  ')}`,
    logoMarkup,
    `</svg>`,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    svg,
    moduleCount: count,
    version: qr.version,
  };
}
