export type MarkupToolType =
  | 'select'
  | 'arrow'
  | 'rect'
  | 'highlight'
  | 'step'
  | 'text'
  | 'redact'
  | 'loupe';

export interface MarkupAnnotation {
  id: string;
  type: Exclude<MarkupToolType, 'select'>;
  /** Normalized image coordinates (0..1) */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  strokeWidth: number;
  text?: string;
  note?: string;
  stepNumber?: number;
  fontSize?: number;
  redactBlockSize?: number;
  loupeZoom?: number;
}

export function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

export function getNextStepNumber(annotations: MarkupAnnotation[]): number {
  let maxStep = 0;
  for (const ann of annotations) {
    if (ann.type === 'step' && typeof ann.stepNumber === 'number') {
      maxStep = Math.max(maxStep, ann.stepNumber);
    }
  }
  return maxStep + 1;
}

export function moveAnnotation(
  ann: MarkupAnnotation,
  dx: number,
  dy: number
): MarkupAnnotation {
  if (ann.type === 'step' || ann.type === 'text') {
    const nx = clamp01(ann.x1 + dx);
    const ny = clamp01(ann.y1 + dy);
    return { ...ann, x1: nx, y1: ny, x2: nx, y2: ny };
  }
  const minX = Math.min(ann.x1, ann.x2);
  const maxX = Math.max(ann.x1, ann.x2);
  const minY = Math.min(ann.y1, ann.y2);
  const maxY = Math.max(ann.y1, ann.y2);
  const clampedDx = Math.max(-minX, Math.min(1 - maxX, dx));
  const clampedDy = Math.max(-minY, Math.min(1 - maxY, dy));
  return {
    ...ann,
    x1: clamp01(ann.x1 + clampedDx),
    y1: clamp01(ann.y1 + clampedDy),
    x2: clamp01(ann.x2 + clampedDx),
    y2: clamp01(ann.y2 + clampedDy),
  };
}

function pointToSegmentDist(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-8) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Hit-tests annotations from topmost to bottommost in normalized (0..1) image space.
 */
export function hitTestAnnotations(
  annotations: MarkupAnnotation[],
  nx: number,
  ny: number
): MarkupAnnotation | null {
  for (let i = annotations.length - 1; i >= 0; i--) {
    const ann = annotations[i];
    if (ann.type === 'step') {
      if (Math.hypot(nx - ann.x1, ny - ann.y1) <= 0.045) return ann;
    } else if (ann.type === 'text') {
      if (Math.abs(nx - ann.x1) <= 0.12 && Math.abs(ny - ann.y1) <= 0.045) return ann;
    } else if (ann.type === 'arrow') {
      if (pointToSegmentDist(nx, ny, ann.x1, ann.y1, ann.x2, ann.y2) <= 0.03) return ann;
    } else if (ann.type === 'loupe') {
      const r = Math.max(0.04, Math.hypot(ann.x2 - ann.x1, ann.y2 - ann.y1));
      if (Math.hypot(nx - ann.x1, ny - ann.y1) <= r + 0.02) return ann;
    } else {
      const left = Math.min(ann.x1, ann.x2) - 0.015;
      const right = Math.max(ann.x1, ann.x2) + 0.015;
      const top = Math.min(ann.y1, ann.y2) - 0.015;
      const bottom = Math.max(ann.y1, ann.y2) + 0.015;
      if (nx >= left && nx <= right && ny >= top && ny <= bottom) return ann;
    }
  }
  return null;
}

/**
 * Renders the base bitmap plus all vector annotations, mosaic redactions, and magnifier loupes
 * cleanly onto a 2D canvas at any target resolution.
 */
export function renderMarkupScene(
  ctx: CanvasRenderingContext2D,
  baseImage: CanvasImageSource,
  annotations: MarkupAnnotation[],
  width: number,
  height: number,
  selectedId?: string | null
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(baseImage, 0, 0, width, height);

  const scaleUnit = Math.max(0.5, Math.min(width, height) / 720);

  // First pass: pixelate/redact regions directly on the canvas so overlays can sit cleanly above them
  for (const ann of annotations) {
    if (ann.type !== 'redact') continue;
    const x = Math.round(Math.min(ann.x1, ann.x2) * width);
    const y = Math.round(Math.min(ann.y1, ann.y2) * height);
    const w = Math.round(Math.abs(ann.x2 - ann.x1) * width);
    const h = Math.round(Math.abs(ann.y2 - ann.y1) * height);
    if (w < 4 || h < 4) continue;

    const blockSize = Math.max(6, Math.round((ann.redactBlockSize ?? 14) * scaleUnit));
    const clampedX = Math.max(0, Math.min(width - 1, x));
    const clampedY = Math.max(0, Math.min(height - 1, y));
    const clampedW = Math.min(width - clampedX, w);
    const clampedH = Math.min(height - clampedY, h);
    if (clampedW < 2 || clampedH < 2) continue;

    try {
      const imgData = ctx.getImageData(clampedX, clampedY, clampedW, clampedH);
      const d = imgData.data;
      for (let by = 0; by < clampedH; by += blockSize) {
        const bh = Math.min(blockSize, clampedH - by);
        for (let bx = 0; bx < clampedW; bx += blockSize) {
          const bw = Math.min(blockSize, clampedW - bx);
          let r = 0;
          let g = 0;
          let b = 0;
          let count = 0;
          for (let py = by; py < by + bh; py++) {
            for (let px = bx; px < bx + bw; px++) {
              const idx = (py * clampedW + px) * 4;
              r += d[idx];
              g += d[idx + 1];
              b += d[idx + 2];
              count++;
            }
          }
          if (count > 0) {
            const ar = Math.round(r / count);
            const ag = Math.round(g / count);
            const ab = Math.round(b / count);
            for (let py = by; py < by + bh; py++) {
              for (let px = bx; px < bx + bw; px++) {
                const idx = (py * clampedW + px) * 4;
                d[idx] = ar;
                d[idx + 1] = ag;
                d[idx + 2] = ab;
              }
            }
          }
        }
      }
      ctx.putImageData(imgData, clampedX, clampedY);
    } catch {
      ctx.fillStyle = '#141518';
      ctx.fillRect(clampedX, clampedY, clampedW, clampedH);
    }

    if (selectedId === ann.id) {
      ctx.save();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = Math.max(1.5, 2 * scaleUnit);
      ctx.setLineDash([6 * scaleUnit, 4 * scaleUnit]);
      ctx.strokeRect(clampedX, clampedY, clampedW, clampedH);
      ctx.restore();
    }
  }

  // Second pass: vector overlays & magnifier loupes
  for (const ann of annotations) {
    if (ann.type === 'redact') continue;
    const isSelected = selectedId === ann.id;
    const x1 = ann.x1 * width;
    const y1 = ann.y1 * height;
    const x2 = ann.x2 * width;
    const y2 = ann.y2 * height;
    const sw = Math.max(1.5, ann.strokeWidth * scaleUnit);

    ctx.save();
    if (ann.type === 'highlight') {
      const rx = Math.min(x1, x2);
      const ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1);
      const rh = Math.abs(y2 - y1);
      ctx.fillStyle = ann.color;
      ctx.globalAlpha = 0.34;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, Math.min(8 * scaleUnit, Math.min(rw, rh) / 4));
      ctx.fill();
      if (isSelected) {
        ctx.globalAlpha = 1;
        ctx.strokeStyle = ann.color;
        ctx.lineWidth = Math.max(1.5, 2 * scaleUnit);
        ctx.setLineDash([5 * scaleUnit, 4 * scaleUnit]);
        ctx.strokeRect(rx, ry, rw, rh);
      }
    } else if (ann.type === 'rect') {
      const rx = Math.min(x1, x2);
      const ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1);
      const rh = Math.abs(y2 - y1);
      ctx.strokeStyle = ann.color;
      ctx.lineWidth = sw;
      ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(0,0,0,0.28)';
      ctx.shadowBlur = 6 * scaleUnit;
      ctx.beginPath();
      ctx.roundRect(rx, ry, rw, rh, 6 * scaleUnit);
      ctx.stroke();
      if (isSelected) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = Math.max(1, 1.5 * scaleUnit);
        ctx.setLineDash([4 * scaleUnit, 4 * scaleUnit]);
        ctx.strokeRect(rx - sw, ry - sw, rw + sw * 2, rh + sw * 2);
      }
    } else if (ann.type === 'arrow') {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len >= 3) {
        const angle = Math.atan2(dy, dx);
        const headLen = Math.min(len * 0.45, Math.max(12 * scaleUnit, sw * 4.2));
        const headAngle = Math.PI / 6.5;

        ctx.strokeStyle = ann.color;
        ctx.fillStyle = ann.color;
        ctx.lineWidth = sw;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(0,0,0,0.32)';
        ctx.shadowBlur = 6 * scaleUnit;

        const shaftEndX = x2 - Math.cos(angle) * (headLen * 0.72);
        const shaftEndY = y2 - Math.sin(angle) * (headLen * 0.72);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(shaftEndX, shaftEndY);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(x2, y2);
        ctx.lineTo(
          x2 - headLen * Math.cos(angle - headAngle),
          y2 - headLen * Math.sin(angle - headAngle)
        );
        ctx.lineTo(
          x2 - headLen * Math.cos(angle + headAngle),
          y2 - headLen * Math.sin(angle + headAngle)
        );
        ctx.closePath();
        ctx.fill();

        if (isSelected) {
          ctx.shadowBlur = 0;
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = ann.color;
          ctx.lineWidth = 2 * scaleUnit;
          for (const [hx, hy] of [
            [x1, y1],
            [x2, y2],
          ]) {
            ctx.beginPath();
            ctx.arc(hx, hy, 5 * scaleUnit, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          }
        }
      }
    } else if (ann.type === 'step') {
      const radius = Math.max(14 * scaleUnit, (ann.fontSize ?? 18) * 0.85 * scaleUnit);
      ctx.shadowColor = 'rgba(0,0,0,0.36)';
      ctx.shadowBlur = 10 * scaleUnit;
      ctx.fillStyle = ann.color;
      ctx.beginPath();
      ctx.arc(x1, y1, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.lineWidth = Math.max(2, 2.5 * scaleUnit);
      ctx.strokeStyle = isSelected ? '#191A1D' : '#FFFFFF';
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${Math.round(radius * 1.08)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(ann.stepNumber ?? 1), x1, y1 + scaleUnit * 0.5);
    } else if (ann.type === 'text') {
      const label = (ann.text || 'Callout').trim();
      const px = Math.round((ann.fontSize ?? 20) * scaleUnit);
      ctx.font = `600 ${px}px "Plus Jakarta Sans", system-ui, sans-serif`;
      const metrics = ctx.measureText(label);
      const padX = Math.round(px * 0.55);
      const padY = Math.round(px * 0.32);
      const boxW = metrics.width + padX * 2;
      const boxH = px * 1.25 + padY * 2;
      const bx = x1 - boxW / 2;
      const by = y1 - boxH / 2;

      ctx.shadowColor = 'rgba(0,0,0,0.34)';
      ctx.shadowBlur = 10 * scaleUnit;
      ctx.fillStyle = ann.color;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, Math.min(10 * scaleUnit, boxH / 3));
      ctx.fill();

      if (isSelected) {
        ctx.shadowBlur = 0;
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2 * scaleUnit;
        ctx.stroke();
      }

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x1, y1 + scaleUnit * 0.5);
    } else if (ann.type === 'loupe') {
      const radius = Math.max(28 * scaleUnit, Math.hypot(x2 - x1, y2 - y1));
      const zoom = Math.max(1.4, Math.min(4, ann.loupeZoom ?? 2.2));
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 18 * scaleUnit;
      ctx.beginPath();
      ctx.arc(x1, y1, radius, 0, Math.PI * 2);
      ctx.fillStyle = '#101112';
      ctx.fill();

      ctx.save();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(x1, y1, radius, 0, Math.PI * 2);
      ctx.clip();
      const srcW = (radius * 2) / zoom;
      const srcH = (radius * 2) / zoom;
      const sx = x1 - srcW / 2;
      const sy = y1 - srcH / 2;
      // Draw zoomed base image mapped from base image pixel dimensions
      const imgW = (baseImage as HTMLImageElement | HTMLCanvasElement | ImageBitmap).width || width;
      const imgH = (baseImage as HTMLImageElement | HTMLCanvasElement | ImageBitmap).height || height;
      const rxScale = imgW / width;
      const ryScale = imgH / height;
      ctx.drawImage(
        baseImage,
        sx * rxScale,
        sy * ryScale,
        srcW * rxScale,
        srcH * ryScale,
        x1 - radius,
        y1 - radius,
        radius * 2,
        radius * 2
      );
      ctx.restore();

      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.arc(x1, y1, radius, 0, Math.PI * 2);
      ctx.lineWidth = Math.max(2.5, sw);
      ctx.strokeStyle = isSelected ? '#FFFFFF' : ann.color;
      ctx.stroke();
    }
    ctx.restore();
  }
}

export interface PixelRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AnnotationBriefRegion {
  index: number;
  id: string;
  type: MarkupAnnotation['type'];
  label: string;
  note: string;
  color: string;
  bbox: PixelRect;
  normalized: PixelRect;
  cropRect: PixelRect;
  cropFile: string;
  cropZoom: 2;
}

export interface MarkupAgentBrief {
  schema: 'stator.markup.brief.v1';
  source: string;
  dimensions: { width: number; height: number };
  annotationCount: number;
  regions: AnnotationBriefRegion[];
}

export function clampPixelRect(rect: PixelRect, width: number, height: number): PixelRect {
  const maxW = Math.max(1, Math.round(width));
  const maxH = Math.max(1, Math.round(height));
  const x = Math.max(0, Math.min(maxW - 1, Math.round(rect.x)));
  const y = Math.max(0, Math.min(maxH - 1, Math.round(rect.y)));
  const w = Math.max(1, Math.min(maxW - x, Math.round(rect.w)));
  const h = Math.max(1, Math.min(maxH - y, Math.round(rect.h)));
  return { x, y, w, h };
}

export function computeAnnotationBoundingBox(
  ann: MarkupAnnotation,
  width: number,
  height: number
): PixelRect {
  const W = Math.max(1, Math.round(width));
  const H = Math.max(1, Math.round(height));
  const scaleUnit = Math.max(0.5, Math.min(W, H) / 720);

  if (ann.type === 'step') {
    const r = Math.max(14 * scaleUnit, (ann.fontSize ?? 18) * 0.85 * scaleUnit);
    const cx = ann.x1 * W;
    const cy = ann.y1 * H;
    return clampPixelRect({ x: cx - r, y: cy - r, w: r * 2, h: r * 2 }, W, H);
  }
  if (ann.type === 'text') {
    const fontPx = Math.round((ann.fontSize ?? 20) * scaleUnit);
    const chars = Math.max(4, (ann.text || 'Callout').trim().length);
    const bw = chars * fontPx * 0.62 + fontPx * 1.1;
    const bh = fontPx * 1.9;
    return clampPixelRect({ x: ann.x1 * W - bw / 2, y: ann.y1 * H - bh / 2, w: bw, h: bh }, W, H);
  }
  if (ann.type === 'loupe') {
    const r = Math.max(28 * scaleUnit, Math.hypot((ann.x2 - ann.x1) * W, (ann.y2 - ann.y1) * H));
    return clampPixelRect({ x: ann.x1 * W - r, y: ann.y1 * H - r, w: r * 2, h: r * 2 }, W, H);
  }

  const x = Math.min(ann.x1, ann.x2) * W;
  const y = Math.min(ann.y1, ann.y2) * H;
  const w = Math.max(12 * scaleUnit, Math.abs(ann.x2 - ann.x1) * W);
  const h = Math.max(12 * scaleUnit, Math.abs(ann.y2 - ann.y1) * H);
  return clampPixelRect({ x, y, w, h }, W, H);
}

/** Computes a padded crop region around an annotation, clamped cleanly to image bounds for 2x zoom slicing. */
export function computeAnnotationCropRect(
  ann: MarkupAnnotation,
  width: number,
  height: number,
  paddingPx?: number
): PixelRect {
  const W = Math.max(1, Math.round(width));
  const H = Math.max(1, Math.round(height));
  const bbox = computeAnnotationBoundingBox(ann, W, H);
  const pad = paddingPx ?? Math.max(24, Math.round(Math.min(W, H) * 0.04));
  const rawX = bbox.x - pad;
  const rawY = bbox.y - pad;
  const rawRight = bbox.x + bbox.w + pad;
  const rawBottom = bbox.y + bbox.h + pad;
  const x = Math.max(0, Math.round(rawX));
  const y = Math.max(0, Math.round(rawY));
  const right = Math.min(W, Math.round(rawRight));
  const bottom = Math.min(H, Math.round(rawBottom));
  return clampPixelRect({ x, y, w: right - x, h: bottom - y }, W, H);
}

export function buildMarkupAgentBrief(
  annotations: MarkupAnnotation[],
  width: number,
  height: number,
  sourceName: string = 'screenshot.png'
): { brief: MarkupAgentBrief; markdown: string } {
  const W = Math.max(1, Math.round(width));
  const H = Math.max(1, Math.round(height));
  const roundPct = (v: number) => Number((v * 100).toFixed(2));

  const regions: AnnotationBriefRegion[] = annotations.map((ann, idx) => {
    const index = idx + 1;
    const bbox = computeAnnotationBoundingBox(ann, W, H);
    const cropRect = computeAnnotationCropRect(ann, W, H);
    const label =
      ann.type === 'step'
        ? `Step #${ann.stepNumber ?? index}`
        : ann.type === 'text'
        ? ann.text?.trim() || 'Label'
        : ann.type.charAt(0).toUpperCase() + ann.type.slice(1);
    return {
      index,
      id: ann.id,
      type: ann.type,
      label,
      note: (ann.note || '').trim(),
      color: ann.color,
      bbox,
      normalized: {
        x: roundPct(bbox.x / W),
        y: roundPct(bbox.y / H),
        w: roundPct(bbox.w / W),
        h: roundPct(bbox.h / H),
      },
      cropRect,
      cropFile: `crop-${String(index).padStart(2, '0')}.png`,
      cropZoom: 2,
    };
  });

  const brief: MarkupAgentBrief = {
    schema: 'stator.markup.brief.v1',
    source: sourceName,
    dimensions: { width: W, height: H },
    annotationCount: regions.length,
    regions,
  };

  const lines: string[] = [
    `# Visual Bug-to-Patch Brief`,
    ``,
    `- **Source:** \`${sourceName}\``,
    `- **Viewport:** \`${W} x ${H}px\``,
    `- **Annotations:** ${regions.length}`,
    ``,
    `Inspect \`annotated.png\` for overall layout context, then open each 2x zoomed crop slice below to patch each defect accurately.`,
    ``,
    `## Annotated Regions`,
    ``,
  ];

  if (regions.length === 0) {
    lines.push('_No annotations placed yet._');
  } else {
    for (const r of regions) {
      lines.push(
        `### ${r.index}. ${r.label} (\`${r.type}\`)`,
        `- **Pixel Box:** \`x=${r.bbox.x}, y=${r.bbox.y}, w=${r.bbox.w}, h=${r.bbox.h}\``,
        `- **Normalized (%):** \`x=${r.normalized.x}%, y=${r.normalized.y}%, w=${r.normalized.w}%, h=${r.normalized.h}%\``,
        `- **2x Crop:** \`${r.cropFile}\` (source rect \`${r.cropRect.x},${r.cropRect.y} ${r.cropRect.w}x${r.cropRect.h}\`)`,
        `- **Note:** ${r.note || '(no note provided)'}`,
        ``
      );
    }
  }

  lines.push('## Brief JSON', '', '```json', JSON.stringify(brief, null, 2), '```', '');
  return { brief, markdown: lines.join('\n') };
}
