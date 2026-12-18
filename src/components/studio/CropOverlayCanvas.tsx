import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Crop,
  ZoomIn,
  ZoomOut,
  Grid,
  RotateCcw,
  Pipette,
  X,
  Eye,
  SplitSquareHorizontal,
  Move,
  Scan,
} from 'lucide-react';
import {
  CensorRegion,
  MediaAdjustments,
  MediaEffectsConfig,
  NormalizedCropRect,
  RotationDegrees,
  WatermarkConfig,
} from '../../types/queue.ts';
import { Kbd } from '../ui/Primitives.tsx';
import {
  applyCanvasDecorations,
  applyPixelEffectsBuffer,
  buildEffectsCssFilter,
  detectAutoCropBounds,
  hasPixelOnlyEffects,
} from '../../utils/pixelEffects.ts';
import {
  applyCropDragDelta,
  CropDragEdge,
  projectScreenDeltaToLocalCrop,
} from '../../utils/cropGeometry.ts';
import { STATOR_TRANSITION } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';

export interface CanvasHudFeedback {
  key: number;
  label: string;
  detail?: string;
}

export interface CropOverlayCanvasProps {
  imageUrl: string;
  alt: string;
  cropRect?: NormalizedCropRect;
  onChangeCropRect: (next?: NormalizedCropRect) => void;
  onPreviewCropRect?: (next?: NormalizedCropRect) => void;
  rotation?: RotationDegrees;
  customAngle?: number;
  flipH?: boolean;
  flipV?: boolean;
  adjustments?: MediaAdjustments;
  effects?: MediaEffectsConfig;
  watermark?: WatermarkConfig;
  eyedropperActive?: boolean;
  onPickBgColor?: (hex: string) => void;
  onUpdateCensorRegions?: (regions: CensorRegion[], commit: boolean) => void;
  onUpdateWatermark?: (next: WatermarkConfig, commit: boolean) => void;
  showCheckerboard: boolean;
  onToggleCheckerboard: () => void;
  hudFeedback?: CanvasHudFeedback | null;
  onLocalHud?: (label: string, detail?: string) => void;
}

const ZOOM_STEPS = [1, 1.5, 2, 3] as const;

export const CropOverlayCanvas: React.FC<CropOverlayCanvasProps> = ({
  imageUrl,
  alt,
  cropRect,
  onChangeCropRect,
  onPreviewCropRect,
  rotation = 0,
  customAngle = 0,
  flipH = false,
  flipV = false,
  adjustments,
  effects,
  watermark,
  eyedropperActive = false,
  onPickBgColor,
  onUpdateCensorRegions,
  onUpdateWatermark,
  showCheckerboard,
  onToggleCheckerboard,
  hudFeedback,
  onLocalHud,
}) => {
  const [cropMode, setCropMode] = useState(false);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const [spacePressed, setSpacePressed] = useState(false);
  const [holdingOriginal, setHoldingOriginal] = useState(false);
  const [liveSplitActive, setLiveSplitActive] = useState(false);
  const [liveSplitPct, setLiveSplitPct] = useState(50);
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null);
  const [stageBounds, setStageBounds] = useState<{ w: number; h: number } | null>(null);
  const [liveEffectUrl, setLiveEffectUrl] = useState<string | null>(null);
  const [wmSnapGuides, setWmSnapGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const [wmDragging, setWmDragging] = useState(false);

  const stageViewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const el = stageViewportRef.current;
    if (!el) return;
    const updateBounds = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageBounds({
          w: Math.max(120, Math.floor(rect.width - 16)),
          h: Math.max(120, Math.floor(rect.height - 16)),
        });
      }
    };
    updateBounds();
    const ro = new ResizeObserver(updateBounds);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const activeCrop = cropRect || { x: 0.08, y: 0.08, w: 0.84, h: 0.84 };
  const censorRegions = effects?.censorRegions || [];

  const needsPixelPreview = hasPixelOnlyEffects(effects) && !eyedropperActive;
  const effectiveCheckerboard = showCheckerboard || Boolean(effects?.bgRemoval?.enabled);

  // Reset pan when zooming back to Fit (1x)
  useEffect(() => {
    if (zoom <= 1) {
      setPan({ x: 0, y: 0 });
    }
  }, [zoom]);

  const applyZoom = useCallback(
    (nextZoom: number) => {
      const clamped = Math.max(1, Math.min(3, Number(nextZoom.toFixed(2))));
      setZoom(clamped);
      onLocalHud?.('Zoom', clamped === 1 ? 'Fit (100%)' : `${Math.round(clamped * 100)}%`);
    },
    [onLocalHud]
  );

  // Darkroom keyboard shortcuts: \ (hold original), =/+ (zoom in), - (zoom out), 0 (fit), Space (pan)
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      return Boolean(
        el &&
          (el.tagName === 'INPUT' ||
            el.tagName === 'TEXTAREA' ||
            el.tagName === 'SELECT' ||
            el.isContentEditable)
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditable(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '\\') {
        if (!holdingOriginal) {
          setHoldingOriginal(true);
        }
      } else if (e.key === ' ' && zoom > 1) {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        const next = ZOOM_STEPS.find((s) => s > zoom) ?? 3;
        applyZoom(next);
      } else if (e.key === '-') {
        e.preventDefault();
        const prev = [...ZOOM_STEPS].reverse().find((s) => s < zoom) ?? 1;
        applyZoom(prev);
      } else if (e.key === '0') {
        e.preventDefault();
        setPan({ x: 0, y: 0 });
        applyZoom(1);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === '\\') setHoldingOriginal(false);
      if (e.key === ' ') setSpacePressed(false);
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [holdingOriginal, zoom, applyZoom]);

  // Live debounced stage preview for pixel-buffer effects
  useEffect(() => {
    if (!needsPixelPreview || !effects || !imageUrl) {
      setLiveEffectUrl(null);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        const maxEdge = 680;
        const scale = Math.min(1, maxEdge / Math.max(1, img.naturalWidth, img.naturalHeight));
        const w = Math.max(4, Math.round(img.naturalWidth * scale));
        const h = Math.max(4, Math.round(img.naturalHeight * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, w, h);

        const previewEffects: MediaEffectsConfig = {
          ...effects,
          colorMode: 'none',
          hueRotate: 0,
          stylePreset:
            effects.stylePreset === 'posterize' ||
            effects.stylePreset === 'solarize' ||
            effects.stylePreset === 'emboss'
              ? effects.stylePreset
              : 'none',
          borderRadiusPx: 0,
          borderWidthPx: 0,
          censorRegions: [],
        };

        const imgData = ctx.getImageData(0, 0, w, h);
        applyPixelEffectsBuffer(imgData.data, w, h, previewEffects);
        ctx.putImageData(imgData, 0, 0);
        if (effects.reflectionEnabled) {
          applyCanvasDecorations(ctx, w, h, previewEffects);
        }

        if (!cancelled) {
          setLiveEffectUrl(canvas.toDataURL('image/png'));
        }
      };
      img.src = imageUrl;
    }, 90);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    needsPixelPreview,
    imageUrl,
    effects?.bgRemoval?.enabled,
    effects?.bgRemoval?.mode,
    effects?.bgRemoval?.targetColor,
    effects?.bgRemoval?.tolerance,
    effects?.bgRemoval?.feather,
    effects?.bgRemoval?.edgeProtect,
    effects?.pixelArtSize,
    effects?.halftoneSize,
    effects?.noiseAmount,
    effects?.distortion,
    effects?.distortionStrength,
    effects?.stylePreset,
    effects?.posterizeLevels,
    effects?.reflectionEnabled,
  ]);

  const filterCss = buildEffectsCssFilter(adjustments, effects);
  const totalRotation = (rotation || 0) + (customAngle || 0);
  const hasVisualEdits =
    filterCss !== 'none' ||
    Boolean(liveEffectUrl) ||
    totalRotation !== 0 ||
    flipH ||
    flipV ||
    Boolean(watermark?.enabled) ||
    (effects?.borderRadiusPx || 0) > 0 ||
    (effects?.borderWidthPx || 0) > 0;

  const startHandleDrag = (
    edge: CropDragEdge,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    e.stopPropagation();
    e.preventDefault();
    const frameEl = frameRef.current;
    if (!frameEl) return;
    const localW = frameEl.offsetWidth;
    const localH = frameEl.offsetHeight;
    if (localW <= 0 || localH <= 0) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const init = { ...activeCrop };
    let latestRect: NormalizedCropRect = init;

    const emitPreview = onPreviewCropRect || onChangeCropRect;

    const onMove = (ev: PointerEvent) => {
      const { dx, dy } = projectScreenDeltaToLocalCrop(
        ev.clientX - startX,
        ev.clientY - startY,
        localW,
        localH,
        zoom,
        rotation,
        flipH
      );
      latestRect = applyCropDragDelta(init, edge, dx, dy, 0.08);
      emitPreview(latestRect);
      onLocalHud?.(
        'Crop Frame',
        `${Math.round(latestRect.w * 100)}% × ${Math.round(latestRect.h * 100)}%`
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onChangeCropRect(latestRect);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startCensorDrag = (
    regionId: string,
    edge: CropDragEdge,
    e: React.PointerEvent<HTMLDivElement>
  ) => {
    if (!onUpdateCensorRegions) return;
    e.stopPropagation();
    e.preventDefault();
    const frameEl = frameRef.current;
    if (!frameEl) return;
    const localW = frameEl.offsetWidth;
    const localH = frameEl.offsetHeight;
    if (localW <= 0 || localH <= 0) return;

    const target = censorRegions.find((r) => r.id === regionId);
    if (!target) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const initRect: NormalizedCropRect = {
      x: target.x,
      y: target.y,
      w: target.w,
      h: target.h,
    };
    let latestRegions = censorRegions;

    const onMove = (ev: PointerEvent) => {
      const { dx, dy } = projectScreenDeltaToLocalCrop(
        ev.clientX - startX,
        ev.clientY - startY,
        localW,
        localH,
        zoom,
        rotation,
        flipH
      );
      const nextRect = applyCropDragDelta(initRect, edge, dx, dy, 0.06);
      latestRegions = censorRegions.map((r) =>
        r.id === regionId ? { ...r, ...nextRect } : r
      );
      onUpdateCensorRegions(latestRegions, false);
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onUpdateCensorRegions(latestRegions, true);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1 || eyedropperActive || liveSplitActive) return;
    if (!spacePressed && cropMode) return;
    e.preventDefault();
    setIsPanning(true);
    const startX = e.clientX;
    const startY = e.clientY;
    const startPan = { ...pan };

    const onMove = (ev: PointerEvent) => {
      const maxOffset = (zoom - 1) * 240;
      const nx = Math.max(-maxOffset, Math.min(maxOffset, startPan.x + (ev.clientX - startX)));
      const ny = Math.max(-maxOffset, Math.min(maxOffset, startPan.y + (ev.clientY - startY)));
      setPan({ x: nx, y: ny });
    };

    const onUp = () => {
      setIsPanning(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleStageWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey && zoom === 1) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    applyZoom(zoom + delta);
  };

  const handleImageClickEyedropper = (e: React.MouseEvent<HTMLImageElement>) => {
    if (!eyedropperActive || !onPickBgColor) return;
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;

    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const relY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const px = Math.min(img.naturalWidth - 1, Math.floor(relX * img.naturalWidth));
    const py = Math.min(img.naturalHeight - 1, Math.floor(relY * img.naturalHeight));

    const probe = document.createElement('canvas');
    probe.width = 1;
    probe.height = 1;
    const ctx = probe.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, px, py, 1, 1, 0, 0, 1, 1);
    const data = ctx.getImageData(0, 0, 1, 1).data;
    const hex = `#${[data[0], data[1], data[2]]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()}`;
    onPickBgColor(hex);
  };

  const watermarkStylePos: Record<WatermarkConfig['position'], string> = {
    'bottom-right': 'bottom-3 right-3 text-right',
    'bottom-left': 'bottom-3 left-3 text-left',
    'top-right': 'top-3 right-3 text-right',
    'top-left': 'top-3 left-3 text-left',
    center: 'inset-0 flex items-center justify-center text-center',
  };

  const handleAutoTrimWhitespace = useCallback(() => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return;
    playUiSound('tick');

    const maxEdge = 640;
    const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth, img.naturalHeight));
    const sw = Math.max(8, Math.round(img.naturalWidth * scale));
    const sh = Math.max(8, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.drawImage(img, 0, 0, sw, sh);
    const data = ctx.getImageData(0, 0, sw, sh).data;
    const bounds = detectAutoCropBounds(data, sw, sh, 20);
    if (!bounds) {
      onLocalHud?.('Auto-Trim', 'No uniform border detected');
      return;
    }

    const padX = 2 / sw;
    const padY = 2 / sh;
    const nx = Math.max(0, bounds.x / sw - padX);
    const ny = Math.max(0, bounds.y / sh - padY);
    const nw = Math.min(1 - nx, bounds.w / sw + padX * 2);
    const nh = Math.min(1 - ny, bounds.h / sh + padY * 2);
    const areaRatio = nw * nh;
    if (areaRatio > 0.985) {
      onLocalHud?.('Auto-Trim', 'Already tightly framed');
      return;
    }

    const nextRect: NormalizedCropRect = {
      x: Number(nx.toFixed(4)),
      y: Number(ny.toFixed(4)),
      w: Number(nw.toFixed(4)),
      h: Number(nh.toFixed(4)),
    };
    setLiveSplitActive(false);
    setCropMode(true);
    onChangeCropRect(nextRect);
    const savedPct = Math.round((1 - areaRatio) * 100);
    onLocalHud?.('Auto-Trim', `${Math.round(nw * 100)}% × ${Math.round(nh * 100)}% (-${savedPct}% margin)`);
  }, [onChangeCropRect, onLocalHud]);

  const getPresetAnchor = (pos: WatermarkConfig['position']): { x: number; y: number } => {
    switch (pos) {
      case 'top-left':
        return { x: 0.14, y: 0.12 };
      case 'top-right':
        return { x: 0.86, y: 0.12 };
      case 'bottom-left':
        return { x: 0.14, y: 0.88 };
      case 'center':
        return { x: 0.5, y: 0.5 };
      default:
        return { x: 0.86, y: 0.88 };
    }
  };

  const startWatermarkGesture = (
    mode: 'move' | 'scale',
    e: React.PointerEvent
  ) => {
    if (!watermark || !onUpdateWatermark || !frameRef.current) return;
    e.stopPropagation();
    e.preventDefault();

    const frameRect = frameRef.current.getBoundingClientRect();
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const baseAnchor =
      typeof watermark.customX === 'number' && typeof watermark.customY === 'number'
        ? { x: watermark.customX, y: watermark.customY }
        : getPresetAnchor(watermark.position);
    const startScale = watermark.scale ?? 1;

    let latestWatermark = watermark;
    setWmDragging(true);

    const onMove = (ev: PointerEvent) => {
      if (mode === 'move') {
        const dx = (ev.clientX - startClientX) / Math.max(1, frameRect.width);
        const dy = (ev.clientY - startClientY) / Math.max(1, frameRect.height);
        let nx = Math.max(0.06, Math.min(0.94, baseAnchor.x + dx));
        let ny = Math.max(0.06, Math.min(0.94, baseAnchor.y + dy));
        const snapX = Math.abs(nx - 0.5) < 0.018;
        const snapY = Math.abs(ny - 0.5) < 0.018;
        if (snapX) nx = 0.5;
        if (snapY) ny = 0.5;
        setWmSnapGuides({ x: snapX, y: snapY });
        latestWatermark = {
          ...watermark,
          customX: Number(nx.toFixed(4)),
          customY: Number(ny.toFixed(4)),
        };
        onUpdateWatermark(latestWatermark, false);
        onLocalHud?.('Watermark Position', `${Math.round(nx * 100)}%, ${Math.round(ny * 100)}%`);
      } else {
        const delta = (ev.clientX - startClientX + (ev.clientY - startClientY)) / 180;
        const nextScale = Math.max(0.4, Math.min(2.5, Number((startScale + delta).toFixed(2))));
        latestWatermark = {
          ...watermark,
          scale: nextScale,
        };
        onUpdateWatermark(latestWatermark, false);
        onLocalHud?.('Watermark Scale', `${nextScale.toFixed(1)}×`);
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setWmDragging(false);
      setWmSnapGuides({ x: false, y: false });
      onUpdateWatermark(latestWatermark, true);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const previewBorderWidth = Math.min(20, Math.round((effects?.borderWidthPx || 0) * 0.4));
  const previewBorderRadius = Math.min(64, Math.round((effects?.borderRadiusPx || 0) * 0.45));

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2.5 w-full">
      {/* Darkroom Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              playUiSound('tick');
              const next = !cropMode;
              setCropMode(next);
              if (next) setLiveSplitActive(false);
              if (next && !cropRect) {
                onChangeCropRect({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
                onLocalHud?.('Crop Area', '84% × 84%');
              }
            }}
            className={`h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer border transition-colors whitespace-nowrap ${
              cropMode || cropRect
                ? 'bg-[#EEEDE9] text-[#191A1D] border-transparent'
                : 'bg-[#1B1C1F] text-[#E4E4E7] border-[#313338] hover:text-white'
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
            <span>{cropMode ? 'Editing Crop' : cropRect ? 'Crop Active' : 'Crop Area'}</span>
          </button>

          <button
            type="button"
            onClick={handleAutoTrimWhitespace}
            title="Automatically detect and crop uniform whitespace or transparent margins"
            className="h-7 px-2.5 rounded-md bg-[#1B1C1F] border border-[#313338] text-[11px] font-medium text-[#D4D5D9] hover:text-white inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Scan className="w-3.5 h-3.5" />
            <span>Auto-Trim</span>
          </button>

          {cropRect && (
            <button
              type="button"
              onClick={() => {
                playUiSound('tick');
                onChangeCropRect(undefined);
                setCropMode(false);
                onLocalHud?.('Crop', 'Cleared');
              }}
              className="h-7 px-2 rounded-md bg-[#1B1C1F] border border-[#313338] text-[11px] font-mono text-[#B4B5B8] hover:text-white inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear Crop</span>
            </button>
          )}

          {/* Hold-to-Compare Original (\) */}
          <button
            type="button"
            onPointerDown={() => setHoldingOriginal(true)}
            onPointerUp={() => setHoldingOriginal(false)}
            onPointerLeave={() => setHoldingOriginal(false)}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') setHoldingOriginal(true);
            }}
            onKeyUp={() => setHoldingOriginal(false)}
            title="Hold to compare untouched original (or hold \ key)"
            className={`h-7 px-2.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap select-none ${
              holdingOriginal
                ? 'bg-[#EEEDE9] text-[#191A1D] border-transparent'
                : 'bg-[#1B1C1F] border-[#313338] text-[#D4D5D9] hover:text-white'
            }`}
          >
            <Eye className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>{holdingOriginal ? 'Showing Original' : 'Hold Original'}</span>
            <span className="hidden sm:inline-flex">
              <Kbd
                size="xs"
                tone={holdingOriginal ? 'inverted' : 'darkStage'}
              >
                \
              </Kbd>
            </span>
          </button>

          {/* Pre-Export Live Split Preview */}
          <button
            type="button"
            onClick={() => {
              playUiSound('tick');
              const next = !liveSplitActive;
              setLiveSplitActive(next);
              if (next) setCropMode(false);
              onLocalHud?.('Live Split Preview', next ? 'Enabled' : 'Off');
            }}
            title="Compare untouched original vs. live adjustments side-by-side before exporting"
            className={`h-7 px-2.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              liveSplitActive
                ? 'bg-[#EEEDE9] text-[#191A1D] border-transparent'
                : 'bg-[#1B1C1F] border-[#313338] text-[#D4D5D9] hover:text-white'
            }`}
          >
            <SplitSquareHorizontal className="w-3.5 h-3.5" />
            <span>Live Split</span>
          </button>

          {eyedropperActive && (
            <span className="h-7 px-2.5 rounded-md bg-[#EEEDE9] text-[#191A1D] text-[11px] font-medium inline-flex items-center gap-1.5">
              <Pipette className="w-3 h-3" />
              <span>Click image to sample chroma color</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          {naturalDims && (
            <span className="hidden md:inline text-[11px] font-mono tabular-nums text-[#8F9299] mr-1">
              {naturalDims.w}×{naturalDims.h}
            </span>
          )}

          <button
            type="button"
            onClick={() => {
              playUiSound('tick');
              onToggleCheckerboard();
            }}
            title="Toggle transparency grid"
            className={`h-7 px-2 rounded-md border text-[11px] font-mono inline-flex items-center gap-1 cursor-pointer ${
              showCheckerboard
                ? 'bg-[#292A2D] border-[#46484F] text-white'
                : 'bg-[#1B1C1F] border-[#313338] text-[#B4B5B8]'
            }`}
          >
            <Grid className="w-3 h-3" />
            <span>Alpha</span>
          </button>

          <div className="inline-flex items-center rounded-md border border-[#313338] bg-[#1B1C1F] overflow-hidden">
            <button
              type="button"
              onClick={() => {
                playUiSound('tick');
                const prev = [...ZOOM_STEPS].reverse().find((s) => s < zoom) ?? 1;
                applyZoom(prev);
              }}
              disabled={zoom <= 1}
              aria-label="Zoom out"
              title="Zoom out (-)"
              className="h-7 px-1.5 text-[#D4D5D9] hover:text-white disabled:opacity-35 cursor-pointer"
            >
              <ZoomOut className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => {
                playUiSound('tick');
                if (zoom === 1) applyZoom(1.5);
                else if (zoom < 2) applyZoom(2);
                else {
                  setPan({ x: 0, y: 0 });
                  applyZoom(1);
                }
              }}
              title="Cycle zoom level (0 to reset)"
              className="h-7 px-2 border-x border-[#313338] text-[11px] font-mono tabular-nums text-[#E4E4E7] hover:text-white cursor-pointer"
            >
              {zoom === 1 ? 'Fit' : `${Math.round(zoom * 100)}%`}
            </button>
            <button
              type="button"
              onClick={() => {
                playUiSound('tick');
                const next = ZOOM_STEPS.find((s) => s > zoom) ?? 3;
                applyZoom(next);
              }}
              disabled={zoom >= 3}
              aria-label="Zoom in"
              title="Zoom in (+)"
              className="h-7 px-1.5 text-[#D4D5D9] hover:text-white disabled:opacity-35 cursor-pointer"
            >
              <ZoomIn className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Interactive Darkroom Image Viewport */}
      <div
        ref={stageViewportRef}
        data-testid="studio-image-stage-viewport"
        onPointerDown={handleStagePointerDown}
        onWheel={handleStageWheel}
        className={`relative w-full flex-1 min-h-[260px] rounded-xl border border-[#313338] overflow-hidden flex items-center justify-center p-2 select-none ${
          effectiveCheckerboard ? 'stator-checkerboard' : 'bg-[#101112]'
        } ${
          zoom > 1 && !eyedropperActive && !liveSplitActive
            ? isPanning
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : ''
        }`}
      >
        <div
          ref={frameRef}
          style={{
            transform: holdingOriginal
              ? `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`
              : `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom}) rotate(${totalRotation}deg) scaleX(${
                  flipH ? -1 : 1
                }) scaleY(${flipV ? -1 : 1})`,
            transition: isPanning ? 'none' : 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          className="relative max-w-full max-h-full flex items-center justify-center"
        >
          {/* Base Image (Original when holdingOriginal, or Edited live preview) */}
          <img
            ref={imgRef}
            src={holdingOriginal ? imageUrl : liveEffectUrl || imageUrl}
            alt={alt}
            draggable={false}
            onLoad={(e) => {
              setNaturalDims({
                w: e.currentTarget.naturalWidth,
                h: e.currentTarget.naturalHeight,
              });
            }}
            onClick={handleImageClickEyedropper}
            style={{
              maxWidth: stageBounds ? `${stageBounds.w}px` : '100%',
              maxHeight: stageBounds ? `${stageBounds.h}px` : '100%',
              ...(holdingOriginal
                ? {}
                : {
                    filter: filterCss === 'none' ? undefined : filterCss,
                    borderRadius: previewBorderRadius > 0 ? `${previewBorderRadius}px` : undefined,
                    boxShadow:
                      previewBorderWidth > 0
                        ? `inset 0 0 0 ${previewBorderWidth}px ${effects?.borderColor || '#FFFFFF'}`
                        : undefined,
                    outline:
                      previewBorderWidth > 0
                        ? `${previewBorderWidth}px solid ${effects?.borderColor || '#FFFFFF'}`
                        : undefined,
                    outlineOffset: previewBorderWidth > 0 ? `-${previewBorderWidth}px` : undefined,
                  }),
            }}
            className={`max-w-full max-h-full object-contain select-none ${
              eyedropperActive ? 'cursor-crosshair' : ''
            }`}
          />

          {/* Pre-Export Live Split Overlay (Untouched Original clipped to left %) */}
          {liveSplitActive && !holdingOriginal && (
            <>
              <img
                src={imageUrl}
                alt=""
                aria-hidden="true"
                draggable={false}
                style={{
                  clipPath: `inset(0 ${100 - liveSplitPct}% 0 0)`,
                }}
                className="absolute inset-0 w-full h-full object-contain pointer-events-none select-none"
              />
              <div
                aria-hidden="true"
                style={{ left: `${liveSplitPct}%` }}
                className="absolute top-0 bottom-0 w-px bg-white/90 pointer-events-none shadow-[0_0_8px_rgba(0,0,0,0.8)]"
              >
                <div className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-7 h-7 rounded-full bg-white text-[#101112] flex items-center justify-center text-[11px] font-mono shadow-md">
                  ↔
                </div>
              </div>
              <input
                type="range"
                min={5}
                max={95}
                value={liveSplitPct}
                onChange={(e) => setLiveSplitPct(Number(e.target.value))}
                aria-label="Drag live pre-export comparison slider"
                className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize z-20"
              />
            </>
          )}

          {/* Interactive Censor Blur / Pixelate Regions */}
          {!holdingOriginal &&
            censorRegions.map((region, idx) => (
              <div
                key={region.id}
                onPointerDown={(e) => startCensorDrag(region.id, 'move', e)}
                style={{
                  left: `${region.x * 100}%`,
                  top: `${region.y * 100}%`,
                  width: `${region.w * 100}%`,
                  height: `${region.h * 100}%`,
                  backdropFilter:
                    region.mode === 'blur'
                      ? `blur(${Math.max(4, Math.round(region.strength * 0.65))}px)`
                      : 'blur(3px) contrast(1.1)',
                  backgroundImage:
                    region.mode === 'pixelate'
                      ? 'repeating-conic-gradient(rgba(25,26,29,0.42) 0% 25%, rgba(238,237,233,0.22) 0% 50%)'
                      : 'linear-gradient(rgba(16,17,18,0.18), rgba(16,17,18,0.18))',
                  backgroundSize:
                    region.mode === 'pixelate'
                      ? `${Math.max(8, Math.round(region.strength * 0.8))}px ${Math.max(
                          8,
                          Math.round(region.strength * 0.8)
                        )}px`
                      : undefined,
                }}
                tabIndex={0}
                role="group"
                aria-label={`Censor region ${idx + 1}. Use arrow keys to move, Shift plus arrows for larger steps, Backspace to remove.`}
                onKeyDown={(e) => {
                  if (!onUpdateCensorRegions) return;
                  const step = e.shiftKey ? 0.05 : 0.01;
                  if (e.key === 'Backspace' || e.key === 'Delete') {
                    e.preventDefault();
                    onUpdateCensorRegions(censorRegions.filter((r) => r.id !== region.id), true);
                    return;
                  }
                  let dx = 0;
                  let dy = 0;
                  if (e.key === 'ArrowLeft') dx = -step;
                  else if (e.key === 'ArrowRight') dx = step;
                  else if (e.key === 'ArrowUp') dy = -step;
                  else if (e.key === 'ArrowDown') dy = step;
                  else return;
                  e.preventDefault();
                  const nx = Math.max(0, Math.min(1 - region.w, region.x + dx));
                  const ny = Math.max(0, Math.min(1 - region.h, region.y + dy));
                  onUpdateCensorRegions(
                    censorRegions.map((r) => (r.id === region.id ? { ...r, x: nx, y: ny } : r)),
                    true
                  );
                }}
                className="absolute border border-dashed border-[#EEEDE9] shadow-[0_0_0_1px_rgba(0,0,0,0.7)] cursor-move touch-none"
              >
                <span className="absolute top-0.5 left-1 px-1 py-0.5 rounded bg-black/75 text-white text-[11px] font-mono pointer-events-none">
                  #{idx + 1} {region.mode === 'blur' ? 'Blur' : 'Pixel'}
                </span>
                {onUpdateCensorRegions && (
                  <button
                    type="button"
                    aria-label={`Remove censor box ${idx + 1}`}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      onUpdateCensorRegions(
                        censorRegions.filter((r) => r.id !== region.id),
                        true
                      );
                    }}
                    className="stator-handle-hit absolute -top-2.5 -right-2.5 w-6 h-6 rounded-full bg-[#191A1D] border border-white/70 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
                <div
                  onPointerDown={(e) => startCensorDrag(region.id, 'se', e)}
                  className="stator-handle-hit absolute -bottom-2 -right-2 w-4 h-4 rounded-sm bg-[#EEEDE9] border border-[#191A1D] cursor-nwse-resize"
                />
              </div>
            ))}

          {/* Center Snap Guides during Direct Watermark Drag */}
          {wmDragging && wmSnapGuides.x && (
            <div
              aria-hidden="true"
              className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-px bg-white/75 pointer-events-none z-20"
            />
          )}
          {wmDragging && wmSnapGuides.y && (
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-px bg-white/75 pointer-events-none z-20"
            />
          )}

          {!holdingOriginal &&
            watermark?.enabled &&
            (() => {
              const mode = watermark.mode || 'text';
              const safeColor =
                watermark.color && /^#[0-9a-fA-F]{3,8}$/.test(watermark.color)
                  ? watermark.color
                  : '#FFFFFF';
              const scale = Math.min(2.5, Math.max(0.4, watermark.scale ?? 1));
              const canDragWatermark =
                Boolean(onUpdateWatermark) && !eyedropperActive && !liveSplitActive;
              const hasCustomPos =
                typeof watermark.customX === 'number' && typeof watermark.customY === 'number';
              const customPosStyle: React.CSSProperties | undefined = hasCustomPos
                ? {
                    left: `${watermark.customX! * 100}%`,
                    top: `${watermark.customY! * 100}%`,
                    transform: 'translate(-50%, -50%)',
                  }
                : undefined;

              const handleWatermarkKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
                if (!canDragWatermark || !onUpdateWatermark) return;
                const step = e.shiftKey ? 0.05 : 0.015;
                const curX = watermark.customX ?? 0.5;
                const curY = watermark.customY ?? 0.5;
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  const nx = Math.max(0.04, Math.min(0.96, curX + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0)));
                  const ny = Math.max(0.04, Math.min(0.96, curY + (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0)));
                  onUpdateWatermark({ ...watermark, customX: nx, customY: ny }, true);
                  onLocalHud?.('Watermark Position', `${Math.round(nx * 100)}%, ${Math.round(ny * 100)}%`);
                } else if (e.key === '+' || e.key === '=' || e.key === '-') {
                  e.preventDefault();
                  const nextScale = Number(
                    Math.min(2.5, Math.max(0.4, scale + (e.key === '-' ? -0.1 : 0.1))).toFixed(2)
                  );
                  onUpdateWatermark({ ...watermark, scale: nextScale }, true);
                  onLocalHud?.('Watermark Scale', `${Math.round(nextScale * 100)}%`);
                } else if (e.key === '0' && hasCustomPos) {
                  e.preventDefault();
                  onUpdateWatermark({ ...watermark, customX: undefined, customY: undefined }, true);
                  onLocalHud?.('Watermark Position', 'Reset to anchor');
                }
              };

              if (mode === 'tiled' && (watermark.text.trim() || watermark.logoDataUrl)) {
                const angle = watermark.angle ?? -30;
                return (
                  <div
                    style={{ opacity: watermark.opacity }}
                    className="absolute inset-0 overflow-hidden pointer-events-none flex items-center justify-center"
                  >
                    <div
                      style={{ transform: `rotate(${angle}deg)` }}
                      className="grid grid-cols-3 gap-x-10 gap-y-8 w-[150%] h-[150%] place-items-center"
                    >
                      {Array.from({ length: 9 }).map((_, idx) =>
                        watermark.logoDataUrl ? (
                          <img
                            key={idx}
                            src={watermark.logoDataUrl}
                            alt=""
                            style={{ maxHeight: `${Math.round(28 * scale)}px` }}
                            className="object-contain select-none"
                          />
                        ) : (
                          <span
                            key={idx}
                            style={{
                              color: safeColor,
                              fontSize: `${Math.round(12 * scale)}px`,
                            }}
                            className="font-semibold tracking-tight whitespace-nowrap drop-shadow"
                          >
                            {watermark.text}
                          </span>
                        )
                      )}
                    </div>
                  </div>
                );
              }

              if (mode === 'logo' && watermark.logoDataUrl) {
                return (
                  <div
                    data-canvas-watermark="logo"
                    tabIndex={canDragWatermark ? 0 : undefined}
                    role={canDragWatermark ? 'group' : undefined}
                    aria-label={
                      canDragWatermark
                        ? 'Logo watermark. Use arrow keys to move, plus or minus to resize, 0 to reset.'
                        : undefined
                    }
                    onKeyDown={handleWatermarkKeyDown}
                    style={{ opacity: watermark.opacity, ...customPosStyle }}
                    onPointerDown={
                      canDragWatermark ? (e) => startWatermarkGesture('move', e) : undefined
                    }
                    onDoubleClick={
                      canDragWatermark && hasCustomPos
                        ? (e) => {
                            e.stopPropagation();
                            onUpdateWatermark?.(
                              { ...watermark, customX: undefined, customY: undefined },
                              true
                            );
                            onLocalHud?.('Watermark Position', 'Reset to anchor');
                          }
                        : undefined
                    }
                    title={canDragWatermark ? 'Drag or use arrow keys to reposition · Double-click to reset' : undefined}
                    className={`group absolute z-20 select-none touch-none ${
                      hasCustomPos ? '' : watermarkStylePos[watermark.position]
                    } ${
                      canDragWatermark
                        ? 'cursor-move p-1 rounded border border-transparent hover:border-white/70 focus-visible:border-white/90 hover:bg-black/25 transition-colors'
                        : 'pointer-events-none'
                    }`}
                  >
                    <img
                      src={watermark.logoDataUrl}
                      alt="Watermark logo"
                      draggable={false}
                      style={{
                        maxHeight: `${Math.round(44 * scale)}px`,
                        maxWidth: `${Math.round(120 * scale)}px`,
                      }}
                      className="object-contain drop-shadow select-none pointer-events-none"
                    />
                    {canDragWatermark && (
                      <div
                        data-watermark-resize="true"
                        onPointerDown={(e) => startWatermarkGesture('scale', e)}
                        title="Drag corner to resize watermark"
                        className="stator-touch-visible stator-handle-hit opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 absolute -bottom-2 -right-2 w-4 h-4 rounded-sm bg-white border border-[#191A1D] cursor-nwse-resize transition-opacity"
                      />
                    )}
                  </div>
                );
              }

              if (watermark.text.trim()) {
                return (
                  <div
                    data-canvas-watermark="text"
                    tabIndex={canDragWatermark ? 0 : undefined}
                    role={canDragWatermark ? 'group' : undefined}
                    aria-label={
                      canDragWatermark
                        ? 'Text watermark. Use arrow keys to move, plus or minus to resize, 0 to reset.'
                        : undefined
                    }
                    onKeyDown={handleWatermarkKeyDown}
                    style={{
                      opacity: watermark.opacity,
                      color: safeColor,
                      fontSize: `${Math.round(12 * scale)}px`,
                      ...customPosStyle,
                    }}
                    onPointerDown={
                      canDragWatermark ? (e) => startWatermarkGesture('move', e) : undefined
                    }
                    onDoubleClick={
                      canDragWatermark && hasCustomPos
                        ? (e) => {
                            e.stopPropagation();
                            onUpdateWatermark?.(
                              { ...watermark, customX: undefined, customY: undefined },
                              true
                            );
                            onLocalHud?.('Watermark Position', 'Reset to anchor');
                          }
                        : undefined
                    }
                    title={canDragWatermark ? 'Drag or use arrow keys to reposition · Double-click to reset' : undefined}
                    className={`group absolute z-20 px-2.5 py-1 rounded bg-black/45 font-semibold tracking-tight whitespace-nowrap select-none touch-none ${
                      hasCustomPos ? '' : watermarkStylePos[watermark.position]
                    } ${
                      canDragWatermark
                        ? 'cursor-move border border-transparent hover:border-white/75 focus-visible:border-white/95 transition-colors'
                        : 'pointer-events-none'
                    }`}
                  >
                    <span>{watermark.text}</span>
                    {canDragWatermark && (
                      <div
                        data-watermark-resize="true"
                        onPointerDown={(e) => startWatermarkGesture('scale', e)}
                        title="Drag corner to resize watermark"
                        className="stator-touch-visible stator-handle-hit opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 absolute -bottom-2 -right-2 w-4 h-4 rounded-sm bg-white border border-[#191A1D] cursor-nwse-resize transition-opacity"
                      />
                    )}
                  </div>
                );
              }
              return null;
            })()}

          {!holdingOriginal && (cropMode || cropRect) && (
            <div
              tabIndex={0}
              role="group"
              aria-label={`Crop selection ${Math.round(activeCrop.w * 100)}% by ${Math.round(activeCrop.h * 100)}%. Use arrow keys to move, Shift plus arrows for larger steps.`}
              onKeyDown={(e) => {
                const step = e.shiftKey ? 0.05 : 0.01;
                let dx = 0;
                let dy = 0;
                if (e.key === 'ArrowLeft') dx = -step;
                else if (e.key === 'ArrowRight') dx = step;
                else if (e.key === 'ArrowUp') dy = -step;
                else if (e.key === 'ArrowDown') dy = step;
                else return;
                e.preventDefault();
                const next = {
                  ...activeCrop,
                  x: Math.max(0, Math.min(1 - activeCrop.w, activeCrop.x + dx)),
                  y: Math.max(0, Math.min(1 - activeCrop.h, activeCrop.y + dy)),
                };
                onChangeCropRect(next);
              }}
              onPointerDown={(e) => startHandleDrag('move', e)}
              style={{
                left: `${activeCrop.x * 100}%`,
                top: `${activeCrop.y * 100}%`,
                width: `${activeCrop.w * 100}%`,
                height: `${activeCrop.h * 100}%`,
                boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.54)',
              }}
              className="absolute border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,0.75)] cursor-move touch-none"
            >
              <div
                onPointerDown={(e) => startHandleDrag('nw', e)}
                className="stator-handle-hit absolute -top-2 -left-2 w-4 h-4 rounded-sm bg-white border border-[#191A1D] cursor-nwse-resize"
              />
              <div
                onPointerDown={(e) => startHandleDrag('ne', e)}
                className="stator-handle-hit absolute -top-2 -right-2 w-4 h-4 rounded-sm bg-white border border-[#191A1D] cursor-nesw-resize"
              />
              <div
                onPointerDown={(e) => startHandleDrag('sw', e)}
                className="stator-handle-hit absolute -bottom-2 -left-2 w-4 h-4 rounded-sm bg-white border border-[#191A1D] cursor-nesw-resize"
              />
              <div
                onPointerDown={(e) => startHandleDrag('se', e)}
                className="stator-handle-hit absolute -bottom-2 -right-2 w-4 h-4 rounded-sm bg-white border border-[#191A1D] cursor-nwse-resize"
              />
              <span className="absolute top-1 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white text-[11px] font-mono tabular-nums pointer-events-none">
                {Math.round(activeCrop.w * 100)}% × {Math.round(activeCrop.h * 100)}%
              </span>
            </div>
          )}
        </div>

        {/* Top-Left Live Compare Indicator */}
        {holdingOriginal && (
          <div className="absolute top-3 left-3 z-30 px-2.5 py-1 rounded-md bg-black/82 border border-white/15 text-[11px] font-mono text-white pointer-events-none">
            Original · Unedited
          </div>
        )}

        {liveSplitActive && !holdingOriginal && (
          <div className="absolute top-3 left-3 right-3 z-30 flex items-center justify-between text-[11px] font-mono text-white pointer-events-none">
            <span className="px-2 py-0.5 rounded bg-black/75 border border-white/15">
              Original
            </span>
            <span className="px-2 py-0.5 rounded bg-black/75 border border-white/15">
              {hasVisualEdits ? 'Live Edited' : 'Live Preview (no visual edits yet)'}
            </span>
          </div>
        )}

        {/* Zoom / Pan Hint when Zoomed In */}
        {zoom > 1 && (
          <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[11px] font-mono text-white/90 inline-flex items-center gap-1 pointer-events-none">
              <Move className="w-3 h-3" />
              <span>Drag to pan</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setPan({ x: 0, y: 0 });
                applyZoom(1);
              }}
              className="px-2.5 py-1 rounded bg-white text-[#101112] text-[11px] font-mono font-medium cursor-pointer"
            >
              Reset
            </button>
          </div>
        )}

        {/* Auto-Fading On-Canvas Live Action HUD */}
        <AnimatePresence>
          {hudFeedback && (
            <motion.div
              key={hudFeedback.key}
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.98 }}
              transition={STATOR_TRANSITION.micro}
              data-studio-hud="active"
              className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-3 py-1.5 rounded-lg bg-[#101112]/90 backdrop-blur-md border border-white/15 text-white shadow-lg flex items-center gap-2 text-xs whitespace-nowrap"
            >
              <span className="text-white/75 font-medium">{hudFeedback.label}</span>
              {hudFeedback.detail && (
                <>
                  <span aria-hidden="true" className="text-white/35">
                    ·
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-white">
                    {hudFeedback.detail}
                  </span>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
