import JSZip from 'jszip';
import { sanitizeSvgMarkup } from './mediaSecurity.ts';

export interface SvgOptimizeOptions {
  stripComments: boolean;
  stripMetadata: boolean;
  removeEmptyGroups: boolean;
  collapseWhitespace: boolean;
  precision: number; // 0..4 decimals
  overrideFill?: string; // hex color if recoloring enabled
}

export interface SvgOptimizeResult {
  optimizedSvg: string;
  originalBytes: number;
  optimizedBytes: number;
  savedPercent: number;
  width: number;
  height: number;
}

export const DEFAULT_SVG_OPTIONS: SvgOptimizeOptions = {
  stripComments: true,
  stripMetadata: true,
  removeEmptyGroups: true,
  collapseWhitespace: true,
  precision: 2,
};

/**
 * Extracts intrinsic width & height from SVG markup viewBox or attributes.
 */
export function parseSvgDimensions(svgMarkup: string): { width: number; height: number } {
  const vbMatch = svgMarkup.match(/viewBox\s*=\s*["']\s*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i);
  if (vbMatch) {
    const w = parseFloat(vbMatch[1]);
    const h = parseFloat(vbMatch[2]);
    if (Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0) {
      return { width: Math.round(w), height: Math.round(h) };
    }
  }
  const wMatch = svgMarkup.match(/\bwidth\s*=\s*["']\s*([\d.]+)/i);
  const hMatch = svgMarkup.match(/\bheight\s*=\s*["']\s*([\d.]+)/i);
  const w = wMatch ? parseFloat(wMatch[1]) : 512;
  const h = hMatch ? parseFloat(hMatch[1]) : 512;
  return {
    width: Number.isFinite(w) && w > 0 ? Math.round(w) : 512,
    height: Number.isFinite(h) && h > 0 ? Math.round(h) : 512,
  };
}

/**
 * Safe, deterministic 100% client-side SVG optimizer & sanitizer.
 */
export function optimizeSvgMarkup(
  rawSvg: string,
  options: SvgOptimizeOptions = DEFAULT_SVG_OPTIONS
): SvgOptimizeResult {
  const originalBytes = new TextEncoder().encode(rawSvg).byteLength;
  // Security: always sanitize through the DOM/fixed-point SVG sanitizer before optimization
  let out = sanitizeSvgMarkup(rawSvg);

  if (options.stripComments) {
    out = out.replace(/<!--[\s\S]*?-->/g, '');
  }

  if (options.stripMetadata) {
    out = out.replace(/<\?xml[\s\S]*?\?>/gi, '');
    out = out.replace(/<!DOCTYPE[\s\S]*?>/gi, '');
    out = out.replace(/<metadata[\s\S]*?<\/metadata>/gi, '');
    out = out.replace(/<title[\s\S]*?<\/title>/gi, '');
    out = out.replace(/<desc[\s\S]*?<\/desc>/gi, '');
    // Strip Adobe/Inkscape/Sodipodi/Sketch namespace attributes
    out = out.replace(/\s+(?:xmlns:)?(?:inkscape|sodipodi|sketch|serif|vectornator):?[a-zA-Z0-9_-]*="[^"]*"/g, '');
    out = out.replace(/\s+data-name="[^"]*"/g, '');
  }

  if (options.removeEmptyGroups) {
    for (let pass = 0; pass < 3; pass++) {
      out = out.replace(/<g(?:\s+[^>]*)?>\s*<\/g>/gi, '');
      out = out.replace(/<defs>\s*<\/defs>/gi, '');
    }
  }

  // Round verbose floating-point numbers inside path/numeric attributes
  if (Number.isFinite(options.precision) && options.precision >= 0 && options.precision <= 4) {
    const p = Math.round(options.precision);
    out = out.replace(/(\d+\.\d{3,})/g, (match) => {
      const n = Number(match);
      if (!Number.isFinite(n)) return match;
      return Number(n.toFixed(p)).toString();
    });
  }

  // Optional single-color fill swap (preserving fill="none")
  if (options.overrideFill && /^#[0-9a-fA-F]{3,8}$/.test(options.overrideFill)) {
    const hex = options.overrideFill;
    out = out.replace(/fill="(?!none|transparent|url\()[^"]*"/gi, `fill="${hex}"`);
    out = out.replace(/stroke="(?!none|transparent|url\()[^"]*"/gi, `stroke="${hex}"`);
    if (!/\bfill="/i.test(out)) {
      out = out.replace(/<svg\b/i, `<svg fill="${hex}"`);
    }
  }

  if (options.collapseWhitespace) {
    out = out.replace(/\r?\n|\t/g, ' ');
    out = out.replace(/\s{2,}/g, ' ');
    out = out.replace(/>\s+</g, '><');
    out = out.trim();
  }

  const optimizedBytes = new TextEncoder().encode(out).byteLength;
  const savedPercent =
    originalBytes > 0 ? Math.max(0, Math.round(((originalBytes - optimizedBytes) / originalBytes) * 100)) : 0;
  const { width, height } = parseSvgDimensions(out);

  return {
    optimizedSvg: out,
    originalBytes,
    optimizedBytes,
    savedPercent,
    width,
    height,
  };
}

/**
 * Converts clean SVG markup into a copy-ready React TSX component.
 */
export function svgToReactJsx(svgMarkup: string, componentName: string = 'CustomIcon'): string {
  const cleanName = componentName.replace(/[^a-zA-Z0-9]/g, '') || 'CustomIcon';
  const pascal = cleanName.charAt(0).toUpperCase() + cleanName.slice(1);
  let jsx = sanitizeSvgMarkup(svgMarkup)
    .replace(/\bclass=/g, 'className=')
    .replace(/\bstroke-width=/g, 'strokeWidth=')
    .replace(/\bstroke-linecap=/g, 'strokeLinecap=')
    .replace(/\bstroke-linejoin=/g, 'strokeLinejoin=')
    .replace(/\bstroke-dasharray=/g, 'strokeDasharray=')
    .replace(/\bfill-rule=/g, 'fillRule=')
    .replace(/\bclip-rule=/g, 'clipRule=')
    .replace(/\bfill-opacity=/g, 'fillOpacity=')
    .replace(/\bstroke-opacity=/g, 'strokeOpacity=')
    .replace(/\bstop-color=/g, 'stopColor=')
    .replace(/\bstop-opacity=/g, 'stopOpacity=')
    .replace(/\bxmlns:xlink=/g, 'xmlnsXlink=')
    .replace(/<svg\b([^>]*)>/i, '<svg$1 {...props}>');

  return `import React from 'react';\n\nexport const ${pascal}: React.FC<React.SVGProps<SVGSVGElement>> = (props) => (\n  ${jsx}\n);\n`;
}

/**
 * Rasterizes sanitized SVG markup into a PNG or WebP Blob at exact scale (@1x, @2x, @3x).
 */
export async function rasterizeSvgAtScale(
  svgMarkup: string,
  baseWidth: number,
  baseHeight: number,
  scale: 1 | 2 | 3,
  mime: 'image/png' | 'image/webp' = 'image/png'
): Promise<Blob> {
  const sanitized = sanitizeSvgMarkup(svgMarkup);
  const safeSvg = /xmlns=/.test(sanitized)
    ? sanitized
    : sanitized.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  const blob = new Blob([safeSvg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode SVG markup for rasterization.'));
      el.src = url;
    });
    const w = Math.max(16, Math.round(baseWidth * scale));
    const h = Math.max(16, Math.round(baseHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    ctx.drawImage(img, 0, 0, w, h);
    const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, 0.94));
    if (!out) throw new Error('Failed to encode rasterized SVG');
    return out;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Builds a multi-scale ZIP bundle (@1x, @2x, @3x + optimized .svg).
 */
export async function exportSvgMultiScaleZip(
  svgMarkup: string,
  stem: string,
  baseWidth: number,
  baseHeight: number,
  mime: 'image/png' | 'image/webp' = 'image/png'
): Promise<{ blob: Blob; filename: string }> {
  const zip = new JSZip();
  const ext = mime === 'image/webp' ? 'webp' : 'png';
  const cleanStem = (stem || 'vector').replace(/\.[^/.]+$/, '');
  zip.file(`${cleanStem}.min.svg`, svgMarkup);
  for (const s of [1, 2, 3] as const) {
    const b = await rasterizeSvgAtScale(svgMarkup, baseWidth, baseHeight, s, mime);
    zip.file(`${cleanStem}@${s}x.${ext}`, await b.arrayBuffer());
  }
  const zipBlob = await zip.generateAsync({ type: 'blob' });
  return { blob: zipBlob, filename: `${cleanStem}_scales.zip` };
}
