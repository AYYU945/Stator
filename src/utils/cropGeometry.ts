import { NormalizedCropRect, RotationDegrees } from '../types/queue.ts';

export type CropDragEdge = 'move' | 'nw' | 'ne' | 'sw' | 'se';

export interface LocalCropDelta {
  dx: number;
  dy: number;
}

/**
 * Projects a screen-space pointer delta (in pixels) into normalized [0..1]
 * coordinates within the un-transformed source image frame, accurately inverting
 * CSS `scale(zoom) rotate(rotation deg) scaleX(flipH ? -1 : 1)`.
 */
export function projectScreenDeltaToLocalCrop(
  screenDx: number,
  screenDy: number,
  localWidth: number,
  localHeight: number,
  zoom: number = 1,
  rotation: RotationDegrees = 0,
  flipH: boolean = false
): LocalCropDelta {
  if (localWidth <= 0 || localHeight <= 0) {
    return { dx: 0, dy: 0 };
  }

  const safeZoom = zoom > 0 ? zoom : 1;
  // 1. Undo scale(zoom)
  const rx = screenDx / safeZoom;
  const ry = screenDy / safeZoom;

  // 2. Undo rotate(rotation deg) using exact 90-degree increments to avoid trig drift
  let fx = rx;
  let fy = ry;
  const normRot = (((rotation % 360) + 360) % 360) as RotationDegrees;
  if (normRot === 90) {
    fx = ry;
    fy = -rx;
  } else if (normRot === 180) {
    fx = -rx;
    fy = -ry;
  } else if (normRot === 270) {
    fx = -ry;
    fy = rx;
  }

  // 3. Undo scaleX(flipH ? -1 : 1)
  const lx = flipH ? -fx : fx;
  const ly = fy;

  // 4. Normalize against untransformed local image dimensions
  return {
    dx: lx / localWidth,
    dy: ly / localHeight,
  };
}

/**
 * Applies a normalized local delta to a crop rectangle for a given drag handle,
 * enforcing minimum crop dimensions and [0..1] bounds.
 */
export function applyCropDragDelta(
  initial: NormalizedCropRect,
  edge: CropDragEdge,
  dx: number,
  dy: number,
  minSize: number = 0.08
): NormalizedCropRect {
  let { x, y, w, h } = initial;

  if (edge === 'move') {
    x = Math.max(0, Math.min(1 - w, initial.x + dx));
    y = Math.max(0, Math.min(1 - h, initial.y + dy));
  } else {
    if (edge.includes('w')) {
      const maxDx = initial.w - minSize;
      const clampedDx = Math.max(-initial.x, Math.min(maxDx, dx));
      x = initial.x + clampedDx;
      w = initial.w - clampedDx;
    }
    if (edge.includes('e')) {
      w = Math.max(minSize, Math.min(1 - initial.x, initial.w + dx));
    }
    if (edge.includes('n')) {
      const maxDy = initial.h - minSize;
      const clampedDy = Math.max(-initial.y, Math.min(maxDy, dy));
      y = initial.y + clampedDy;
      h = initial.h - clampedDy;
    }
    if (edge.includes('s')) {
      h = Math.max(minSize, Math.min(1 - initial.y, initial.h + dy));
    }
  }

  return {
    x: Number(x.toFixed(4)),
    y: Number(y.toFixed(4)),
    w: Number(w.toFixed(4)),
    h: Number(h.toFixed(4)),
  };
}
