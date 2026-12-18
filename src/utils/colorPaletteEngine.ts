/**
 * 100% Local Color Palette Extractor with accurate RGB -> HSL -> OKLCH conversion,
 * WCAG contrast scoring, and CSS / Tailwind / JSON token export.
 */

export interface ExtractedSwatch {
  hex: string;
  rgb: [number, number, number];
  rgbCss: string;
  hslCss: string;
  oklchCss: string;
  coveragePct: number;
  contrastWhite: number;
  contrastBlack: number;
  suggestedTextOnBg: '#FFFFFF' | '#111214';
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b]
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
    else if (max === gn) h = ((bn - rn) / d + 2) * 60;
    else h = ((rn - gn) / d + 4) * 60;
  }
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

/**
 * Accurate sRGB -> Linear sRGB -> OKLab -> OKLCH conversion (Björn Ottosson).
 */
export function rgbToOklch(r: number, g: number, b: number): [number, number, number] {
  const toLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);

  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);

  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;

  const C = Math.sqrt(A * A + B * B);
  let H = (Math.atan2(B, A) * 180) / Math.PI;
  if (H < 0) H += 360;

  return [
    Number(Math.max(0, Math.min(1, L)).toFixed(3)),
    Number(Math.max(0, C).toFixed(3)),
    Number((C < 0.0005 ? 0 : H).toFixed(1)),
  ];
}

export function relativeLuminance(r: number, g: number, b: number): number {
  const toLin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

export function wcagContrastRatio(lum1: number, lum2: number): number {
  const hi = Math.max(lum1, lum2);
  const lo = Math.min(lum1, lum2);
  return Number(((hi + 0.05) / (lo + 0.05)).toFixed(2));
}

/**
 * Deterministic k-means color quantizer over sampled opaque pixels.
 */
export function extractPaletteFromRgba(
  rgba: Uint8ClampedArray,
  count: number = 6
): ExtractedSwatch[] {
  const k = Math.max(2, Math.min(12, Math.round(count)));
  const totalPixels = Math.floor(rgba.length / 4);
  if (totalPixels === 0) return [];

  // Stride sample up to ~4000 opaque pixels for sub-20ms quantization
  const stride = Math.max(1, Math.floor(totalPixels / 4000));
  const points: Array<[number, number, number]> = [];
  for (let i = 0; i < totalPixels; i += stride) {
    const p = i * 4;
    if (rgba[p + 3] < 40) continue;
    points.push([rgba[p], rgba[p + 1], rgba[p + 2]]);
  }
  if (points.length === 0) return [];

  // Deterministic k-means++ style spread initialization
  const centroids: Array<[number, number, number]> = [points[0]];
  while (centroids.length < k && centroids.length < points.length) {
    let bestIdx = 0;
    let bestMinDist = -1;
    for (let i = 0; i < points.length; i++) {
      const [pr, pg, pb] = points[i];
      let minD = Infinity;
      for (const [cr, cg, cb] of centroids) {
        const d = (pr - cr) ** 2 + (pg - cg) ** 2 + (pb - cb) ** 2;
        if (d < minD) minD = d;
      }
      if (minD > bestMinDist) {
        bestMinDist = minD;
        bestIdx = i;
      }
    }
    if (bestMinDist <= 4) break;
    centroids.push([...points[bestIdx]]);
  }

  const assignments = new Int32Array(points.length);
  const actualK = centroids.length;

  for (let iter = 0; iter < 10; iter++) {
    const sumR = new Float64Array(actualK);
    const sumG = new Float64Array(actualK);
    const sumB = new Float64Array(actualK);
    const counts = new Int32Array(actualK);

    for (let i = 0; i < points.length; i++) {
      const [pr, pg, pb] = points[i];
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < actualK; c++) {
        const [cr, cg, cb] = centroids[c];
        const d = (pr - cr) ** 2 + (pg - cg) ** 2 + (pb - cb) ** 2;
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      assignments[i] = bestC;
      sumR[bestC] += pr;
      sumG[bestC] += pg;
      sumB[bestC] += pb;
      counts[bestC]++;
    }

    for (let c = 0; c < actualK; c++) {
      if (counts[c] > 0) {
        centroids[c] = [
          Math.round(sumR[c] / counts[c]),
          Math.round(sumG[c] / counts[c]),
          Math.round(sumB[c] / counts[c]),
        ];
      }
    }
  }

  const finalCounts = new Int32Array(actualK);
  for (let i = 0; i < assignments.length; i++) {
    finalCounts[assignments[i]]++;
  }

  const rawSwatches = centroids
    .map((rgb, idx) => ({ rgb, count: finalCounts[idx] }))
    .filter((s) => s.count > 0)
    .sort((a, b) => b.count - a.count);

  const totalAssigned = rawSwatches.reduce((acc, s) => acc + s.count, 0) || 1;

  return rawSwatches.map(({ rgb, count: c }) => {
    const [r, g, b] = rgb;
    const hex = rgbToHex(r, g, b);
    const [h, s, l] = rgbToHsl(r, g, b);
    const [okL, okC, okH] = rgbToOklch(r, g, b);
    const lum = relativeLuminance(r, g, b);
    const contrastWhite = wcagContrastRatio(lum, 1);
    const contrastBlack = wcagContrastRatio(lum, 0);
    return {
      hex,
      rgb,
      rgbCss: `rgb(${r}, ${g}, ${b})`,
      hslCss: `hsl(${h} ${s}% ${l}%)`,
      oklchCss: `oklch(${okL} ${okC} ${okH})`,
      coveragePct: Number(((c / totalAssigned) * 100).toFixed(1)),
      contrastWhite,
      contrastBlack,
      suggestedTextOnBg: contrastWhite >= contrastBlack ? '#FFFFFF' : '#111214',
    };
  });
}

export function formatPaletteAsCss(swatches: ExtractedSwatch[], prefix: string = 'palette'): string {
  const lines = swatches.map(
    (s, i) => `  --${prefix}-${i + 1}: ${s.hex}; /* ${s.oklchCss} · ${s.coveragePct}% */`
  );
  return `:root {\n${lines.join('\n')}\n}\n`;
}

export function formatPaletteAsTailwindTheme(
  swatches: ExtractedSwatch[],
  prefix: string = 'brand'
): string {
  const lines = swatches.map((s, i) => `  --color-${prefix}-${(i + 1) * 100}: ${s.oklchCss};`);
  return `@theme {\n${lines.join('\n')}\n}\n`;
}

export interface ContrastPairEntry {
  fg: string;
  bg: string;
  fgToken: string;
  bgToken: string;
  ratio: number;
  aaNormal: boolean;
  aaLarge: boolean;
  aaaNormal: boolean;
  aaaLarge: boolean;
}

export interface NamedPaletteToken extends ExtractedSwatch {
  token: string;
  role: 'surface' | 'surface-alt' | 'accent' | 'palette';
}

export function buildContrastMatrix(
  swatches: ExtractedSwatch[],
  prefix: string = 'brand'
): { tokens: NamedPaletteToken[]; wcagMatrix: ContrastPairEntry[] } {
  const tokens: NamedPaletteToken[] = swatches.map((s, i) => {
    const role: NamedPaletteToken['role'] =
      i === 0 ? 'surface' : i === 1 ? 'surface-alt' : i === 2 ? 'accent' : 'palette';
    const token = `--color-${prefix}-${(i + 1) * 100}`;
    return { ...s, token, role };
  });

  const wcagMatrix: ContrastPairEntry[] = [];
  for (let i = 0; i < tokens.length; i++) {
    for (let j = i + 1; j < tokens.length; j++) {
      const a = tokens[i];
      const b = tokens[j];
      const lumA = relativeLuminance(a.rgb[0], a.rgb[1], a.rgb[2]);
      const lumB = relativeLuminance(b.rgb[0], b.rgb[1], b.rgb[2]);
      const ratio = wcagContrastRatio(lumA, lumB);
      wcagMatrix.push({
        fg: a.hex,
        bg: b.hex,
        fgToken: a.token,
        bgToken: b.token,
        ratio,
        aaNormal: ratio >= 4.5,
        aaLarge: ratio >= 3.0,
        aaaNormal: ratio >= 7.0,
        aaaLarge: ratio >= 4.5,
      });
    }
  }
  return { tokens, wcagMatrix };
}

export function formatPaletteAsTailwindAndContrastJson(
  swatches: ExtractedSwatch[],
  prefix: string = 'brand'
): { css: string; json: string; combined: string } {
  const { tokens, wcagMatrix } = buildContrastMatrix(swatches, prefix);
  const lines = tokens.map(
    (t) => `  ${t.token}: ${t.oklchCss}; /* ${t.hex} | ${t.role} | ${t.coveragePct}% */`
  );
  const surface = tokens.find((t) => t.role === 'surface');
  const accent = tokens.find((t) => t.role === 'accent');
  if (surface) lines.push(`  --color-surface: ${surface.oklchCss}; /* ${surface.hex} */`);
  if (accent) lines.push(`  --color-accent: ${accent.oklchCss}; /* ${accent.hex} */`);

  const css = `@theme {\n${lines.join('\n')}\n}\n`;
  const jsonObj = {
    schema: 'stator.palette.tokens.v1',
    tokens: tokens.map((t) => ({
      token: t.token,
      role: t.role,
      hex: t.hex,
      rgb: t.rgbCss,
      oklch: t.oklchCss,
      coveragePct: t.coveragePct,
      contrastWhite: t.contrastWhite,
      contrastBlack: t.contrastBlack,
      suggestedTextOnBg: t.suggestedTextOnBg,
      aaWhite: t.contrastWhite >= 4.5,
      aaaWhite: t.contrastWhite >= 7.0,
      aaBlack: t.contrastBlack >= 4.5,
      aaaBlack: t.contrastBlack >= 7.0,
    })),
    wcagMatrix,
  };
  const json = JSON.stringify(jsonObj, null, 2);
  const combined = `/* Tailwind v4 @theme */\n${css}\n/* Contrast Matrix JSON */\n${json}\n`;
  return { css, json, combined };
}
