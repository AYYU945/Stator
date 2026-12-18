import { describe, expect, it } from 'vitest';
import {
  buildMarkupAgentBrief,
  computeAnnotationBoundingBox,
  computeAnnotationCropRect,
  type MarkupAnnotation,
} from '../utils/markupEngine.ts';
import {
  buildImageDiffQaJson,
  clusterDiffRegions,
  computePixelImageDiff,
} from '../utils/qaPrivacyPdfEngine.ts';
import {
  buildContrastMatrix,
  extractPaletteFromRgba,
  formatPaletteAsTailwindAndContrastJson,
} from '../utils/colorPaletteEngine.ts';

function solidRgba(w: number, h: number, r: number, g: number, b: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    out[i * 4] = r;
    out[i * 4 + 1] = g;
    out[i * 4 + 2] = b;
    out[i * 4 + 3] = 255;
  }
  return out;
}

function paintRect(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  x0: number,
  y0: number,
  rw: number,
  rh: number,
  r: number,
  g: number,
  b: number
) {
  for (let y = y0; y < Math.min(h, y0 + rh); y++) {
    for (let x = x0; x < Math.min(w, x0 + rw); x++) {
      const p = (y * w + x) * 4;
      rgba[p] = r;
      rgba[p + 1] = g;
      rgba[p + 2] = b;
      rgba[p + 3] = 255;
    }
  }
}

describe('Part 1: In-App Agent Handoffs', () => {
  it('clamps annotation bounding boxes and 2x crop rects strictly within image bounds', () => {
    const cornerStep: MarkupAnnotation = {
      id: 's1',
      type: 'step',
      x1: 0.005,
      y1: 0.995,
      x2: 0.005,
      y2: 0.995,
      color: '#EF4444',
      strokeWidth: 4,
      stepNumber: 1,
      note: 'Button clipped at bottom-left edge',
    };
    const reversedHighlight: MarkupAnnotation = {
      id: 'h1',
      type: 'highlight',
      x1: 0.98,
      y1: 0.12,
      x2: 0.85,
      y2: 0.02,
      color: '#F59E0B',
      strokeWidth: 4,
      note: 'Header misaligned',
    };

    const W = 800;
    const H = 600;

    const bbox1 = computeAnnotationBoundingBox(cornerStep, W, H);
    expect(bbox1.x).toBeGreaterThanOrEqual(0);
    expect(bbox1.y + bbox1.h).toBeLessThanOrEqual(H);

    const crop1 = computeAnnotationCropRect(cornerStep, W, H, 40);
    expect(crop1.x).toBe(0);
    expect(crop1.y + crop1.h).toBeLessThanOrEqual(H);
    expect(crop1.w).toBeGreaterThan(0);
    expect(crop1.h).toBeGreaterThan(0);

    const crop2 = computeAnnotationCropRect(reversedHighlight, W, H, 50);
    expect(crop2.x + crop2.w).toBe(W);
    expect(crop2.y).toBe(0);

    const { brief, markdown } = buildMarkupAgentBrief(
      [cornerStep, reversedHighlight],
      W,
      H,
      'checkout.png'
    );
    expect(brief.annotationCount).toBe(2);
    expect(brief.regions[0].cropFile).toBe('crop-01.png');
    expect(brief.regions[1].cropFile).toBe('crop-02.png');
    expect(brief.regions[0].note).toBe('Button clipped at bottom-left edge');
    expect(markdown).toContain('checkout.png');
    expect(markdown).toContain('800 x 600px');
    expect(markdown).toContain('Header misaligned');
  });

  it('clusters disjoint image diff regions and builds structured QA JSON', () => {
    const w = 160;
    const h = 120;
    const a = solidRgba(w, h, 240, 240, 240);
    const b = solidRgba(w, h, 240, 240, 240);

    const same = computePixelImageDiff(a, b, w, h, {
      tolerance: 5,
      highlightRgb: [255, 46, 99],
      dimUnchanged: true,
    });
    expect(same.diffRegions).toEqual([]);

    // Two disjoint changed UI boxes
    paintRect(b, w, h, 10, 12, 20, 16, 20, 20, 20);
    paintRect(b, w, h, 110, 72, 30, 24, 220, 40, 40);

    const diff = computePixelImageDiff(a, b, w, h, {
      tolerance: 6,
      highlightRgb: [255, 46, 99],
      dimUnchanged: true,
    });
    expect(diff.diffRegions.length).toBe(2);

    // Sorted descending by changedPct -> larger box (30x24) comes first
    const [big, small] = diff.diffRegions;
    expect(big.x).toBe(110);
    expect(big.y).toBe(72);
    expect(big.w).toBe(30);
    expect(big.h).toBe(24);
    expect(small.x).toBe(10);
    expect(small.y).toBe(12);
    expect(small.w).toBe(20);
    expect(small.h).toBe(16);

    const qaJson = buildImageDiffQaJson(diff, {
      before: 'before.png',
      after: 'after.png',
      tolerance: 6,
    });
    expect(qaJson.schema).toBe('stator.visual-qa.v1');
    expect(qaJson.changedPct).toBe(diff.diffPercent);
    expect(qaJson.diffRegions).toHaveLength(2);
    expect(qaJson.maxChannelDelta).toBe(diff.maxDelta);

    // Empty mask yields empty list
    expect(clusterDiffRegions(new Uint8Array(w * h), w, h)).toEqual([]);
  });

  it('formats Tailwind v4 @theme tokens and pairwise WCAG contrast matrix', () => {
    const w = 40;
    const h = 40;
    const rgba = solidRgba(w, h, 16, 17, 18); // Dark graphite
    paintRect(rgba, w, h, 20, 0, 20, 40, 248, 247, 244); // Soft ivory

    const swatches = extractPaletteFromRgba(rgba, 2);
    expect(swatches).toHaveLength(2);

    const { tokens, wcagMatrix } = buildContrastMatrix(swatches);
    expect(tokens).toHaveLength(2);
    expect(wcagMatrix).toHaveLength(1);
    expect(wcagMatrix[0].ratio).toBeGreaterThan(15);
    expect(wcagMatrix[0].aaNormal).toBe(true);
    expect(wcagMatrix[0].aaaNormal).toBe(true);

    const out = formatPaletteAsTailwindAndContrastJson(swatches);
    expect(out.css).toContain('@theme {');
    expect(out.css).toContain('oklch(');
    expect(out.css).toContain('--color-surface:');
    const parsed = JSON.parse(out.json) as {
      schema: string;
      tokens: Array<{ hex: string; oklch: string }>;
      wcagMatrix: Array<{ ratio: number; aaNormal: boolean; aaaNormal: boolean }>;
    };
    expect(parsed.schema).toBe('stator.palette.tokens.v1');
    expect(parsed.tokens[0].oklch).toMatch(/^oklch\(/);
    expect(parsed.tokens[0].hex).toMatch(/^#[0-9A-F]{6}$/);
    expect(parsed.wcagMatrix[0].aaaNormal).toBe(true);
  });
});
