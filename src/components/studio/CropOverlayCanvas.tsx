import React, { useEffect, useRef, useState } from 'react';
import { Crop, ZoomIn, ZoomOut, Grid, RotateCcw, Pipette, X } from 'lucide-react';
import {
  CensorRegion,
  MediaAdjustments,
  MediaEffectsConfig,
  NormalizedCropRect,
  RotationDegrees,
  WatermarkConfig,
} from '../../types/queue.ts';
import {
  applyCanvasDecorations,
  applyPixelEffectsBuffer,
  buildEffectsCssFilter,
  hasPixelOnlyEffects,
} from '../../utils/pixelEffects.ts';
import {
  applyCropDragDelta,
  CropDragEdge,
  projectScreenDeltaToLocalCrop,
} from '../../utils/cropGeometry.ts';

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
  showCheckerboard: boolean;
  onToggleCheckerboard: () => void;
}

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
  showCheckerboard,
  onToggleCheckerboard,
}) => {
  const [cropMode, setCropMode] = useState(false);
  const [zoom, setZoom] = useState<1 | 1.5 | 2>(1);
  const [liveEffectUrl, setLiveEffectUrl] = useState<string | null>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const activeCrop = cropRect || { x: 0.08, y: 0.08, w: 0.84, h: 0.84 };
  const censorRegions = effects?.censorRegions || [];

  const needsPixelPreview = hasPixelOnlyEffects(effects) && !eyedropperActive;
  const effectiveCheckerboard = showCheckerboard || Boolean(effects?.bgRemoval?.enabled);

  // Live debounced stage preview for pixel-buffer effects (Smart BG removal, pixel art, halftone, distortion, etc.)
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

        // Apply pixel-level effects (omit CSS-duplicated color/preset/censor overlays which stay crisp on top)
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

  const previewBorderWidth = Math.min(20, Math.round((effects?.borderWidthPx || 0) * 0.4));
  const previewBorderRadius = Math.min(64, Math.round((effects?.borderRadiusPx || 0) * 0.45));

  return (
    <div className="space-y-2.5 w-full">
      {/* Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              const next = !cropMode;
              setCropMode(next);
              if (next && !cropRect) {
                onChangeCropRect({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
              }
            }}
            className={`h-7 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer border transition-colors ${
              cropMode || cropRect
                ? 'bg-[#EEEDE9] text-[#191A1D] border-transparent'
                : 'bg-[#1B1C1F] text-[#E4E4E7] border-[#313338] hover:text-white'
            }`}
          >
            <Crop className="w-3.5 h-3.5" />
            <span>{cropMode ? 'Editing Crop' : cropRect ? 'Crop Active' : 'Crop Area'}</span>
          </button>

          {cropRect && (
            <button
              type="button"
              onClick={() => {
                onChangeCropRect(undefined);
                setCropMode(false);
              }}
              className="h-7 px-2 rounded-md bg-[#1B1C1F] border border-[#313338] text-[11px] font-mono text-[#B4B5B8] hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear Crop</span>
            </button>
          )}

          {eyedropperActive && (
            <span className="h-7 px-2.5 rounded-md bg-[#EEEDE9] text-[#191A1D] text-[11px] font-medium inline-flex items-center gap-1.5">
              <Pipette className="w-3 h-3" />
              <span>Click image to sample chroma color</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleCheckerboard}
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

          <button
            type="button"
            onClick={() => setZoom((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1))}
            className="h-7 px-2 rounded-md bg-[#1B1C1F] border border-[#313338] text-[11px] font-mono text-[#E4E4E7] inline-flex items-center gap-1 cursor-pointer"
          >
            {zoom === 1 ? <ZoomIn className="w-3 h-3" /> : <ZoomOut className="w-3 h-3" />}
            <span>{zoom === 1 ? 'Fit' : `${zoom}×`}</span>
          </button>
        </div>
      </div>

      {/* Interactive Image Frame */}
      <div
        className={`relative w-full h-[290px] sm:h-[360px] rounded-xl border border-[#313338] overflow-hidden flex items-center justify-center ${
          effectiveCheckerboard ? 'stator-checkerboard' : 'bg-[#101112]'
        }`}
      >
        <div
          ref={frameRef}
          style={{
            transform: `scale(${zoom}) rotate(${totalRotation}deg) scaleX(${flipH ? -1 : 1}) scaleY(${
              flipV ? -1 : 1
            })`,
            transition: 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          className="relative max-w-full max-h-full flex items-center justify-center"
        >
          <img
            ref={imgRef}
            src={liveEffectUrl || imageUrl}
            alt={alt}
            draggable={false}
            onClick={handleImageClickEyedropper}
            style={{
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
            }}
            className={`max-h-[270px] sm:max-h-[340px] max-w-full object-contain select-none ${
              eyedropperActive ? 'cursor-crosshair' : ''
            }`}
          />

          {/* Interactive Censor Blur / Pixelate Regions */}
          {censorRegions.map((region, idx) => (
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
              className="absolute border border-dashed border-[#EEEDE9] shadow-[0_0_0_1px_rgba(0,0,0,0.7)] cursor-move touch-none"
            >
              <span className="absolute top-0.5 left-1 px-1 py-0.5 rounded bg-black/75 text-white text-[9px] font-mono pointer-events-none">
                #{idx + 1} {region.mode === 'blur' ? 'BLUR' : 'PIXEL'}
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
                  className="absolute -top-2 -right-2 w-4 h-4 rounded-full bg-[#191A1D] border border-white/70 text-white flex items-center justify-center cursor-pointer"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
              <div
                onPointerDown={(e) => startCensorDrag(region.id, 'se', e)}
                className="absolute -bottom-1.5 -right-1.5 w-3 h-3 rounded-sm bg-[#EEEDE9] border border-[#191A1D] cursor-nwse-resize"
              />
            </div>
          ))}

          {watermark?.enabled &&
            (() => {
              const mode = watermark.mode || 'text';
              const safeColor =
                watermark.color && /^#[0-9a-fA-F]{3,8}$/.test(watermark.color)
                  ? watermark.color
                  : '#FFFFFF';
              const scale = Math.min(2.5, Math.max(0.4, watermark.scale ?? 1));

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
                    style={{ opacity: watermark.opacity }}
                    className={`absolute pointer-events-none ${watermarkStylePos[watermark.position]}`}
                  >
                    <img
                      src={watermark.logoDataUrl}
                      alt="Watermark logo"
                      style={{
                        maxHeight: `${Math.round(44 * scale)}px`,
                        maxWidth: `${Math.round(120 * scale)}px`,
                      }}
                      className="object-contain drop-shadow select-none"
                    />
                  </div>
                );
              }

              if (watermark.text.trim()) {
                return (
                  <div
                    style={{
                      opacity: watermark.opacity,
                      color: safeColor,
                      fontSize: `${Math.round(12 * scale)}px`,
                    }}
                    className={`absolute pointer-events-none px-2.5 py-1 rounded bg-black/45 font-semibold tracking-tight ${watermarkStylePos[watermark.position]}`}
                  >
                    {watermark.text}
                  </div>
                );
              }
              return null;
            })()}

          {(cropMode || cropRect) && (
            <div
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
                className="absolute -top-1.5 -left-1.5 w-3.5 h-3.5 rounded-sm bg-white border border-[#191A1D] cursor-nwse-resize"
              />
              <div
                onPointerDown={(e) => startHandleDrag('ne', e)}
                className="absolute -top-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-white border border-[#191A1D] cursor-nesw-resize"
              />
              <div
                onPointerDown={(e) => startHandleDrag('sw', e)}
                className="absolute -bottom-1.5 -left-1.5 w-3.5 h-3.5 rounded-sm bg-white border border-[#191A1D] cursor-nesw-resize"
              />
              <div
                onPointerDown={(e) => startHandleDrag('se', e)}
                className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 rounded-sm bg-white border border-[#191A1D] cursor-nwse-resize"
              />
              <span className="absolute top-1 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-mono tabular-nums pointer-events-none">
                {Math.round(activeCrop.w * 100)}% × {Math.round(activeCrop.h * 100)}%
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
