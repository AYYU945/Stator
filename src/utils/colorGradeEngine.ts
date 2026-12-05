export interface CurvePoint {
  x: number; // 0..1
  y: number; // 0..1
}

export type CurveChannel = 'master' | 'r' | 'g' | 'b';

export interface SplitToneConfig {
  shadowHue: number; // 0..360
  shadowSat: number; // 0..100
  highlightHue: number; // 0..360
  highlightSat: number; // 0..100
  balance: number; // -100..100
}

export interface ColorGradeConfig {
  exposure: number; // -2.0 .. +2.0 EV
  contrast: number; // -100 .. +100
  highlights: number; // -100 .. +100
  shadows: number; // -100 .. +100
  temperature: number; // -100 .. +100
  tint: number; // -100 .. +100
  vibrance: number; // -100 .. +100
  saturation: number; // -100 .. +100
  splitTone: SplitToneConfig;
  curves: Record<CurveChannel, CurvePoint[]>;
  lutStrength: number; // 0..100
}

export interface CubeLut3D {
  title: string;
  size: number;
  domainMin: [number, number, number];
  domainMax: [number, number, number];
  /** RGB triplets length = size * size * size * 3, indexed by r + g*size + b*size*size */
  data: Float32Array;
}

export interface RgbHistogramData {
  r: Uint32Array;
  g: Uint32Array;
  b: Uint32Array;
  luma: Uint32Array;
  maxBin: number;
}

export interface FilmPreset {
  id: string;
  name: string;
  subtitle: string;
  config: Partial<ColorGradeConfig>;
}

export const DEFAULT_CURVE_POINTS: CurvePoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
];

export function createDefaultColorGradeConfig(): ColorGradeConfig {
  return {
    exposure: 0,
    contrast: 0,
    highlights: 0,
    shadows: 0,
    temperature: 0,
    tint: 0,
    vibrance: 0,
    saturation: 0,
    splitTone: {
      shadowHue: 215,
      shadowSat: 0,
      highlightHue: 40,
      highlightSat: 0,
      balance: 0,
    },
    curves: {
      master: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      r: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      g: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
      b: [
        { x: 0, y: 0 },
        { x: 1, y: 1 },
      ],
    },
    lutStrength: 100,
  };
}

export const FILM_LOOK_PRESETS: FilmPreset[] = [
  {
    id: 'neutral',
    name: 'Neutral Linear',
    subtitle: 'Reset all grading controls',
    config: createDefaultColorGradeConfig(),
  },
  {
    id: 'portra-400',
    name: 'Portra 400 Warm',
    subtitle: 'Soft lifted shadows, warm skin highlights',
    config: {
      exposure: 0.12,
      contrast: 8,
      highlights: -14,
      shadows: 18,
      temperature: 16,
      tint: 5,
      vibrance: 14,
      saturation: -4,
      splitTone: { shadowHue: 205, shadowSat: 10, highlightHue: 38, highlightSat: 16, balance: 10 },
      curves: {
        master: [
          { x: 0, y: 0.04 },
          { x: 0.25, y: 0.27 },
          { x: 0.75, y: 0.78 },
          { x: 1, y: 0.97 },
        ],
        r: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        g: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        b: [
          { x: 0, y: 0.03 },
          { x: 0.5, y: 0.49 },
          { x: 1, y: 0.94 },
        ],
      },
    },
  },
  {
    id: 'classic-chrome',
    name: 'Classic Chrome',
    subtitle: 'Muted editorial contrast with cool slate shadows',
    config: {
      exposure: 0,
      contrast: 18,
      highlights: -18,
      shadows: -8,
      temperature: -6,
      tint: 2,
      vibrance: -16,
      saturation: -18,
      splitTone: { shadowHue: 210, shadowSat: 18, highlightHue: 44, highlightSat: 10, balance: -15 },
      curves: {
        master: [
          { x: 0, y: 0.03 },
          { x: 0.24, y: 0.2 },
          { x: 0.76, y: 0.79 },
          { x: 1, y: 0.96 },
        ],
        r: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        g: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        b: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      },
    },
  },
  {
    id: 'cine-teal-orange',
    name: 'Cinema Split',
    subtitle: 'Deep teal shadows & amber highlights',
    config: {
      exposure: 0.05,
      contrast: 22,
      highlights: -8,
      shadows: 6,
      temperature: 6,
      tint: -4,
      vibrance: 18,
      saturation: 4,
      splitTone: { shadowHue: 196, shadowSat: 34, highlightHue: 34, highlightSat: 28, balance: -5 },
      curves: {
        master: [
          { x: 0, y: 0.02 },
          { x: 0.25, y: 0.21 },
          { x: 0.75, y: 0.8 },
          { x: 1, y: 0.98 },
        ],
        r: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        g: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        b: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      },
    },
  },
  {
    id: 'ilford-noir',
    name: 'Ilford Noir B&W',
    subtitle: 'High-microcontrast silver monochrome',
    config: {
      exposure: 0.06,
      contrast: 34,
      highlights: 12,
      shadows: -14,
      temperature: 0,
      tint: 0,
      vibrance: 0,
      saturation: -100,
      splitTone: { shadowHue: 220, shadowSat: 4, highlightHue: 45, highlightSat: 4, balance: 0 },
      curves: {
        master: [
          { x: 0, y: 0.02 },
          { x: 0.22, y: 0.16 },
          { x: 0.78, y: 0.85 },
          { x: 1, y: 0.99 },
        ],
        r: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        g: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        b: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      },
    },
  },
  {
    id: 'matte-fade',
    name: 'Matte Editorial Fade',
    subtitle: 'Lifted matte blacks & gentle tonal rolloff',
    config: {
      exposure: 0.08,
      contrast: -10,
      highlights: -22,
      shadows: 24,
      temperature: 10,
      tint: 4,
      vibrance: -8,
      saturation: -12,
      splitTone: { shadowHue: 230, shadowSat: 14, highlightHue: 48, highlightSat: 14, balance: 15 },
      curves: {
        master: [
          { x: 0, y: 0.09 },
          { x: 0.3, y: 0.31 },
          { x: 0.75, y: 0.76 },
          { x: 1, y: 0.92 },
        ],
        r: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        g: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
        b: [
          { x: 0, y: 0 },
          { x: 1, y: 1 },
        ],
      },
    },
  },
];

function clampByte(v: number): number {
  return v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
}

function clampUnit(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/**
 * Fritsch-Carlson monotonic cubic Hermite spline -> 256-entry LUT (0..255).
 * Produces smooth photographic curves without overshoot artifacts.
 */
export function buildMonotonicCurveLut(rawPoints: CurvePoint[]): Uint8Array {
  const lut = new Uint8Array(256);
  const sorted = [...rawPoints]
    .map((p) => ({ x: clampUnit(p.x), y: clampUnit(p.y) }))
    .sort((a, b) => a.x - b.x);

  // Deduplicate closely spaced X coordinates
  const pts: CurvePoint[] = [];
  for (const p of sorted) {
    if (pts.length === 0 || p.x - pts[pts.length - 1].x > 0.004) {
      pts.push(p);
    } else {
      pts[pts.length - 1] = p;
    }
  }

  if (pts.length < 2) {
    for (let i = 0; i < 256; i++) lut[i] = i;
    return lut;
  }

  const n = pts.length;
  const dx = new Float64Array(n - 1);
  const dy = new Float64Array(n - 1);
  const slope = new Float64Array(n - 1);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = Math.max(1e-6, pts[i + 1].x - pts[i].x);
    dy[i] = pts[i + 1].y - pts[i].y;
    slope[i] = dy[i] / dx[i];
  }

  const tangent = new Float64Array(n);
  tangent[0] = slope[0];
  tangent[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    if (slope[i - 1] * slope[i] <= 0) {
      tangent[i] = 0;
    } else {
      const w1 = 2 * dx[i] + dx[i - 1];
      const w2 = dx[i] + 2 * dx[i - 1];
      tangent[i] = (w1 + w2) / (w1 / slope[i - 1] + w2 / slope[i]);
    }
  }

  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(slope[i]) < 1e-6) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
    } else {
      const a = tangent[i] / slope[i];
      const b = tangent[i + 1] / slope[i];
      const mag = Math.hypot(a, b);
      if (mag > 3) {
        const tau = 3 / mag;
        tangent[i] = tau * a * slope[i];
        tangent[i + 1] = tau * b * slope[i];
      }
    }
  }

  let seg = 0;
  for (let i = 0; i < 256; i++) {
    const x = i / 255;
    if (x <= pts[0].x) {
      lut[i] = clampByte(pts[0].y * 255);
      continue;
    }
    if (x >= pts[n - 1].x) {
      lut[i] = clampByte(pts[n - 1].y * 255);
      continue;
    }
    while (seg < n - 2 && x > pts[seg + 1].x) seg++;
    const h = dx[seg];
    const t = (x - pts[seg].x) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1;
    const h10 = t3 - 2 * t2 + t;
    const h01 = -2 * t3 + 3 * t2;
    const h11 = t3 - t2;
    const y = h00 * pts[seg].y + h10 * h * tangent[seg] + h01 * pts[seg + 1].y + h11 * h * tangent[seg + 1];
    lut[i] = clampByte(y * 255);
  }

  return lut;
}

function hueToRgb(hDeg: number): [number, number, number] {
  const h = (((hDeg % 360) + 360) % 360) / 60;
  const x = 1 - Math.abs((h % 2) - 1);
  if (h < 1) return [1, x, 0];
  if (h < 2) return [x, 1, 0];
  if (h < 3) return [0, 1, x];
  if (h < 4) return [0, x, 1];
  if (h < 5) return [x, 0, 1];
  return [1, 0, x];
}

/**
 * Trilinear lookup inside a parsed Adobe .cube 3D LUT.
 */
export function sampleCubeLut3D(
  lut: CubeLut3D,
  rIn: number,
  gIn: number,
  bIn: number
): [number, number, number] {
  const size = lut.size;
  const maxIdx = size - 1;
  const rn = clampUnit((rIn - lut.domainMin[0]) / Math.max(1e-5, lut.domainMax[0] - lut.domainMin[0])) * maxIdx;
  const gn = clampUnit((gIn - lut.domainMin[1]) / Math.max(1e-5, lut.domainMax[1] - lut.domainMin[1])) * maxIdx;
  const bn = clampUnit((bIn - lut.domainMin[2]) / Math.max(1e-5, lut.domainMax[2] - lut.domainMin[2])) * maxIdx;

  const r0 = Math.floor(rn);
  const g0 = Math.floor(gn);
  const b0 = Math.floor(bn);
  const r1 = Math.min(maxIdx, r0 + 1);
  const g1 = Math.min(maxIdx, g0 + 1);
  const b1 = Math.min(maxIdx, b0 + 1);

  const fr = rn - r0;
  const fg = gn - g0;
  const fb = bn - b0;

  const s2 = size * size;
  const d = lut.data;
  const idx = (r: number, g: number, b: number) => (r + g * size + b * s2) * 3;

  const i000 = idx(r0, g0, b0);
  const i100 = idx(r1, g0, b0);
  const i010 = idx(r0, g1, b0);
  const i110 = idx(r1, g1, b0);
  const i001 = idx(r0, g0, b1);
  const i101 = idx(r1, g0, b1);
  const i011 = idx(r0, g1, b1);
  const i111 = idx(r1, g1, b1);

  const out: [number, number, number] = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    const c00 = d[i000 + c] * (1 - fr) + d[i100 + c] * fr;
    const c10 = d[i010 + c] * (1 - fr) + d[i110 + c] * fr;
    const c01 = d[i001 + c] * (1 - fr) + d[i101 + c] * fr;
    const c11 = d[i011 + c] * (1 - fr) + d[i111 + c] * fr;
    const c0 = c00 * (1 - fg) + c10 * fg;
    const c1 = c01 * (1 - fg) + c11 * fg;
    out[c] = clampUnit(c0 * (1 - fb) + c1 * fb);
  }
  return out;
}

/**
 * Parses an industry-standard Adobe .cube 3D LUT text file locally.
 */
export function parseCubeLut(text: string): CubeLut3D {
  const lines = (text || '').split(/\r?\n/);
  let title = 'Custom 3D LUT';
  let size = 0;
  let domainMin: [number, number, number] = [0, 0, 0];
  let domainMax: [number, number, number] = [1, 1, 1];
  const values: number[] = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('TITLE')) {
      const m = line.match(/TITLE\s+"?([^"]+)"?/i);
      if (m) title = m[1].trim();
      continue;
    }
    if (line.startsWith('LUT_3D_SIZE')) {
      const parts = line.split(/\s+/);
      size = parseInt(parts[1], 10);
      continue;
    }
    if (line.startsWith('DOMAIN_MIN')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) {
        domainMin = [parts[0], parts[1], parts[2]];
      }
      continue;
    }
    if (line.startsWith('DOMAIN_MAX')) {
      const parts = line.split(/\s+/).slice(1).map(Number);
      if (parts.length === 3 && parts.every(Number.isFinite)) {
        domainMax = [parts[0], parts[1], parts[2]];
      }
      continue;
    }
    if (/^[+-]?\d/.test(line)) {
      const parts = line.split(/\s+/).map(Number);
      if (parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) {
        values.push(parts[0], parts[1], parts[2]);
      }
    }
  }

  if (!size || size < 2 || size > 65) {
    throw new Error('Invalid .cube file: missing valid LUT_3D_SIZE (expected 2–65).');
  }
  const expected = size * size * size * 3;
  if (values.length < expected) {
    throw new Error(
      `Invalid .cube file: expected ${size * size * size} RGB entries, found ${Math.floor(values.length / 3)}.`
    );
  }

  return {
    title,
    size,
    domainMin,
    domainMax,
    data: new Float32Array(values.slice(0, expected)),
  };
}

/**
 * Evaluates a single RGB pixel (0..1) through the full ColorGradeConfig + optional 3D LUT.
 */
function gradePixelUnit(
  r0: number,
  g0: number,
  b0: number,
  config: ColorGradeConfig,
  luts: { master: Uint8Array; r: Uint8Array; g: Uint8Array; b: Uint8Array },
  shadowTintRgb: [number, number, number],
  highTintRgb: [number, number, number],
  customLut?: CubeLut3D | null
): [number, number, number] {
  const expMul = Math.pow(2, config.exposure);
  let r = r0 * expMul;
  let g = g0 * expMul;
  let b = b0 * expMul;

  // White balance temperature & tint
  const temp = config.temperature / 100;
  const tint = config.tint / 100;
  r *= 1 + temp * 0.22 + tint * 0.08;
  g *= 1 - tint * 0.14;
  b *= 1 - temp * 0.22 + tint * 0.08;

  // Highlights & shadows tonal recovery
  const luma0 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const shadowWeight = Math.pow(1 - clampUnit(luma0), 2);
  const highlightWeight = Math.pow(clampUnit(luma0), 2);
  const tonalShift = (config.shadows / 100) * 0.42 * shadowWeight + (config.highlights / 100) * 0.36 * highlightWeight;
  r += tonalShift;
  g += tonalShift;
  b += tonalShift;

  // Contrast around 0.5 pivot
  const contrastFactor = 1 + (config.contrast / 100) * 0.72;
  r = (r - 0.5) * contrastFactor + 0.5;
  g = (g - 0.5) * contrastFactor + 0.5;
  b = (b - 0.5) * contrastFactor + 0.5;

  r = clampUnit(r);
  g = clampUnit(g);
  b = clampUnit(b);

  // Vibrance (protects already saturated colors) + Saturation
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const maxC = Math.max(r, g, b);
  const minC = Math.min(r, g, b);
  const satLocal = maxC > 0 ? (maxC - minC) / maxC : 0;
  const vibBoost = (config.vibrance / 100) * (1 - satLocal) * 0.75;
  const satMul = Math.max(0, 1 + config.saturation / 100 + vibBoost);
  r = clampUnit(luma + (r - luma) * satMul);
  g = clampUnit(luma + (g - luma) * satMul);
  b = clampUnit(luma + (b - luma) * satMul);

  // Split-toning
  const sSat = config.splitTone.shadowSat / 100;
  const hSat = config.splitTone.highlightSat / 100;
  if (sSat > 0.001 || hSat > 0.001) {
    const pivot = clampUnit(0.5 - (config.splitTone.balance / 100) * 0.32);
    const sw = clampUnit((pivot - luma) / Math.max(0.05, pivot)) * sSat * 0.32;
    const hw = clampUnit((luma - pivot) / Math.max(0.05, 1 - pivot)) * hSat * 0.32;
    r = clampUnit(r + (shadowTintRgb[0] - 0.5) * sw + (highTintRgb[0] - 0.5) * hw);
    g = clampUnit(g + (shadowTintRgb[1] - 0.5) * sw + (highTintRgb[1] - 0.5) * hw);
    b = clampUnit(b + (shadowTintRgb[2] - 0.5) * sw + (highTintRgb[2] - 0.5) * hw);
  }

  // Tone Curves (Master + R/G/B)
  r = luts.r[luts.master[clampByte(r * 255)]] / 255;
  g = luts.g[luts.master[clampByte(g * 255)]] / 255;
  b = luts.b[luts.master[clampByte(b * 255)]] / 255;

  // Optional 3D .cube LUT blend
  if (customLut && config.lutStrength > 0) {
    const [lr, lg, lb] = sampleCubeLut3D(customLut, r, g, b);
    const alpha = clampUnit(config.lutStrength / 100);
    r = r * (1 - alpha) + lr * alpha;
    g = g * (1 - alpha) + lg * alpha;
    b = b * (1 - alpha) + lb * alpha;
  }

  return [clampUnit(r), clampUnit(g), clampUnit(b)];
}

/**
 * Applies full non-destructive grading + tone curves + optional 3D LUT onto an RGBA buffer.
 */
export function applyColorGradeToRgba(
  srcRgba: Uint8ClampedArray,
  config: ColorGradeConfig,
  customLut?: CubeLut3D | null
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(srcRgba.length);
  const luts = {
    master: buildMonotonicCurveLut(config.curves.master),
    r: buildMonotonicCurveLut(config.curves.r),
    g: buildMonotonicCurveLut(config.curves.g),
    b: buildMonotonicCurveLut(config.curves.b),
  };
  const shadowTintRgb = hueToRgb(config.splitTone.shadowHue);
  const highTintRgb = hueToRgb(config.splitTone.highlightHue);

  for (let i = 0; i < srcRgba.length; i += 4) {
    const [r, g, b] = gradePixelUnit(
      srcRgba[i] / 255,
      srcRgba[i + 1] / 255,
      srcRgba[i + 2] / 255,
      config,
      luts,
      shadowTintRgb,
      highTintRgb,
      customLut
    );
    out[i] = clampByte(r * 255);
    out[i + 1] = clampByte(g * 255);
    out[i + 2] = clampByte(b * 255);
    out[i + 3] = srcRgba[i + 3];
  }
  return out;
}

/**
 * Serializes the current ColorGradeConfig (+ optional loaded LUT) into a portable Adobe .cube 3D LUT file.
 */
export function serializeGradeToCubeLut(
  config: ColorGradeConfig,
  title: string = 'Stator Grade',
  size: number = 17,
  customLut?: CubeLut3D | null
): string {
  const s = Math.max(5, Math.min(33, Math.round(size)));
  const luts = {
    master: buildMonotonicCurveLut(config.curves.master),
    r: buildMonotonicCurveLut(config.curves.r),
    g: buildMonotonicCurveLut(config.curves.g),
    b: buildMonotonicCurveLut(config.curves.b),
  };
  const shadowTintRgb = hueToRgb(config.splitTone.shadowHue);
  const highTintRgb = hueToRgb(config.splitTone.highlightHue);

  const lines: string[] = [
    `TITLE "${title.replace(/"/g, '')}"`,
    `LUT_3D_SIZE ${s}`,
    'DOMAIN_MIN 0.0 0.0 0.0',
    'DOMAIN_MAX 1.0 1.0 1.0',
    '',
  ];

  for (let b = 0; b < s; b++) {
    const bf = b / (s - 1);
    for (let g = 0; g < s; g++) {
      const gf = g / (s - 1);
      for (let r = 0; r < s; r++) {
        const rf = r / (s - 1);
        const [or, og, ob] = gradePixelUnit(
          rf,
          gf,
          bf,
          config,
          luts,
          shadowTintRgb,
          highTintRgb,
          customLut
        );
        lines.push(`${or.toFixed(6)} ${og.toFixed(6)} ${ob.toFixed(6)}`);
      }
    }
  }
  return lines.join('\n');
}

/**
 * Computes 256-bin Red, Green, Blue, and Rec.709 Luminance histograms for live canvas rendering.
 */
export function computeRgbHistogram(rgba: Uint8ClampedArray): RgbHistogramData {
  const r = new Uint32Array(256);
  const g = new Uint32Array(256);
  const b = new Uint32Array(256);
  const luma = new Uint32Array(256);

  for (let i = 0; i < rgba.length; i += 4) {
    if (rgba[i + 3] < 8) continue;
    const rv = rgba[i];
    const gv = rgba[i + 1];
    const bv = rgba[i + 2];
    r[rv]++;
    g[gv]++;
    b[bv]++;
    const lv = Math.min(255, Math.round(0.2126 * rv + 0.7152 * gv + 0.0722 * bv));
    luma[lv]++;
  }

  let maxBin = 1;
  // Ignore pure 0 and 255 spikes slightly so midtone distribution remains readable
  for (let i = 2; i < 254; i++) {
    if (r[i] > maxBin) maxBin = r[i];
    if (g[i] > maxBin) maxBin = g[i];
    if (b[i] > maxBin) maxBin = b[i];
    if (luma[i] > maxBin) maxBin = luma[i];
  }
  if (maxBin <= 1) {
    for (let i = 0; i < 256; i++) {
      maxBin = Math.max(maxBin, r[i], g[i], b[i], luma[i]);
    }
  }
  return { r, g, b, luma, maxBin };
}
