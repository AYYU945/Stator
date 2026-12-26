import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ClipboardPaste,
  Columns2,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Maximize2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { Kbd } from '../components/ui/Primitives.tsx';
import { LocalDirectoryEntry, formatBytesCompact } from '../lib/runtimeAdapter.ts';
import { MOTION_EASE_OUT, MOTION_SPRING_TIGHT } from './motionTokens.ts';
import type { DesktopPreset } from './desktopPresets.ts';

export type StageViewMode = 'single' | 'compare';

export interface MediaStageProps {
  activeEntry: LocalDirectoryEntry | null;
  activePath: string | null;
  activeExt: string;
  activeLabel: string;
  sourceUrl: string | null;
  outputUrl: string | null;
  dimensions: string;
  isVideo: boolean;
  isImage: boolean;
  zoom: number;
  pan: { x: number; y: number };
  checkerboard: boolean;
  peekingOriginal: boolean;
  compareMode: StageViewMode;
  dragOver: boolean;
  scrubbingExif: boolean;
  recentFolders: string[];
  quickPresets: DesktopPreset[];
  onZoomChange: (next: number) => void;
  onPanChange: (next: { x: number; y: number }) => void;
  onToggleCheckerboard: () => void;
  onChangeCompareMode: (mode: StageViewMode) => void;
  onDimensionsDetected: (dims: string) => void;
  onOpenFiles: () => void;
  onOpenFolder: () => void;
  onPasteImage: () => void;
  onApplyPreset: (preset: DesktopPreset) => void;
  onOpenRecentFolder: (dir: string) => void;
  onStripExif: (path: string) => void;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

const SNAP_CENTER = 50;
const SNAP_THRESHOLD = 2.5;

const MediaStageImpl: React.FC<MediaStageProps> = ({
  activeEntry,
  activePath,
  activeExt,
  activeLabel,
  sourceUrl,
  outputUrl,
  dimensions,
  isVideo,
  isImage,
  zoom,
  pan,
  checkerboard,
  peekingOriginal,
  compareMode,
  dragOver,
  scrubbingExif,
  recentFolders,
  quickPresets,
  onZoomChange,
  onPanChange,
  onToggleCheckerboard,
  onChangeCompareMode,
  onDimensionsDetected,
  onOpenFiles,
  onOpenFolder,
  onPasteImage,
  onApplyPreset,
  onOpenRecentFolder,
  onStripExif,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const compareContainerRef = useRef<HTMLDivElement>(null);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [splitPct, setSplitPct] = useState(50);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [snappedCenter, setSnappedCenter] = useState(false);
  const [compareAspect, setCompareAspect] = useState<string | null>(null);

  // Attach non-passive wheel listener so zoom never triggers browser scroll warnings.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.14 : -0.14;
      onZoomChange(Number(clamp(zoom + delta, 0.25, 6).toFixed(2)));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoom, onZoomChange]);

  const canCompare = Boolean(isImage && sourceUrl && outputUrl);
  const effectiveCompare = canCompare && compareMode === 'compare' && !peekingOriginal;

  const updateSplitFromClientX = (clientX: number, bypassSnap: boolean) => {
    const box = compareContainerRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return;
    let pct = clamp(((clientX - box.left) / box.width) * 100, 2, 98);
    if (!bypassSnap && Math.abs(pct - SNAP_CENTER) <= SNAP_THRESHOLD) {
      pct = SNAP_CENTER;
      setSnappedCenter(true);
    } else {
      setSnappedCenter(false);
    }
    setSplitPct(pct);
  };

  const handleSplitPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setDraggingSplit(true);
    updateSplitFromClientX(e.clientX, e.shiftKey);
    const onMove = (ev: PointerEvent) => updateSplitFromClientX(ev.clientX, ev.shiftKey);
    const onUp = () => {
      setDraggingSplit(false);
      setSnappedCenter(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const colorAlphaHint =
    activeExt === 'png' || activeExt === 'webp' || activeExt === 'avif' || activeExt === 'svg'
      ? 'RGBA / Alpha'
      : activeExt === 'jpg' || activeExt === 'jpeg'
      ? 'RGB 8-bit'
      : isVideo
      ? 'YUV Video'
      : activeExt
      ? activeExt.toUpperCase()
      : '--';

  const handleResetView = () => {
    onZoomChange(1);
    onPanChange({ x: 0, y: 0 });
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Clean Minimal Stage Header (no crowding) */}
      <div className="h-8 shrink-0 px-3 border-b border-[var(--stator-border)] bg-[var(--stator-shell)] flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0 font-mono text-[10px] text-[var(--stator-fg-muted)]">
          <span className="truncate">{activePath || 'Workspace ready'}</span>
          {peekingOriginal && (
            <span className="border border-[var(--stator-fg)] bg-[var(--stator-surface)] px-1.5 py-0.5 text-[var(--stator-fg)] shrink-0">
              Original Peek
            </span>
          )}
        </div>
        <div className="hidden lg:inline-flex items-center gap-1.5 text-[10px] text-[var(--stator-fg-subtle)] shrink-0">
          <Kbd>Space</Kbd>
          <span>Peek Original</span>
        </div>
      </div>

      {/* Main Canvas Viewport */}
      <div
        ref={viewportRef}
        className={`flex-1 min-h-0 relative overflow-hidden p-3 flex flex-col items-center gap-2 ${
          checkerboard ? 'stator-checkerboard' : 'bg-[var(--stator-stage)]'
        } ${activePath && !effectiveCompare ? 'cursor-grab active:cursor-grabbing' : ''}`}
        onPointerDown={(e) => {
          if (!activePath || effectiveCompare) return;
          if ((e.target as HTMLElement)?.closest('video, button, a, [data-stage-toolbar]')) return;
          panDragRef.current = {
            startX: e.clientX,
            startY: e.clientY,
            origX: pan.x,
            origY: pan.y,
          };
        }}
        onPointerMove={(e) => {
          const drag = panDragRef.current;
          if (!drag) return;
          onPanChange({
            x: drag.origX + (e.clientX - drag.startX),
            y: drag.origY + (e.clientY - drag.startY),
          });
        }}
        onPointerUp={() => {
          panDragRef.current = null;
        }}
        onPointerLeave={() => {
          panDragRef.current = null;
        }}
      >
        {/* Drag-over Targeting Reticle Overlay (corner brackets tighten on drag) */}
        <motion.div
          aria-hidden={!dragOver}
          initial={false}
          animate={{ opacity: dragOver ? 1 : 0 }}
          transition={{ duration: 0.14, ease: MOTION_EASE_OUT }}
          className={`pointer-events-none absolute inset-3 z-30 bg-black/50 flex flex-col items-center justify-center text-[#F4F4F5] ${
            dragOver ? 'visible' : 'invisible'
          }`}
        >
          <motion.span
            initial={false}
            animate={{
              transform: dragOver ? 'translate(0px, 0px)' : 'translate(-8px, -8px)',
            }}
            transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
            className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-[#F4F4F5]"
          />
          <motion.span
            initial={false}
            animate={{
              transform: dragOver ? 'translate(0px, 0px)' : 'translate(8px, -8px)',
            }}
            transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
            className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-[#F4F4F5]"
          />
          <motion.span
            initial={false}
            animate={{
              transform: dragOver ? 'translate(0px, 0px)' : 'translate(-8px, 8px)',
            }}
            transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
            className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-[#F4F4F5]"
          />
          <motion.span
            initial={false}
            animate={{
              transform: dragOver ? 'translate(0px, 0px)' : 'translate(8px, 8px)',
            }}
            transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
            className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-[#F4F4F5]"
          />
          <motion.div
            initial={false}
            animate={{ transform: dragOver ? 'scale(1)' : 'scale(0.96)' }}
            transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
            className="flex flex-col items-center border border-[#F4F4F5]/30 bg-[#09090B]/85 px-6 py-4"
          >
            <Upload className="w-5 h-5 mb-2" />
            <div className="text-xs font-semibold">Release to load locally</div>
            <div className="font-mono text-[10px] text-[#B8B8C0] mt-1">
              Zero upload, local disk paths
            </div>
          </motion.div>
        </motion.div>

        <div className="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">
        <div
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
          }}
          className={`max-w-full max-h-full h-full flex items-center justify-center will-change-transform ${
            draggingSplit ? '' : 'transition-transform duration-100 ease-out'
          }`}
        >
          {effectiveCompare && sourceUrl && outputUrl ? (
            <div
              ref={compareContainerRef}
              onPointerDown={handleSplitPointerDown}
              data-testid="stage-split-compare"
              style={compareAspect ? { aspectRatio: compareAspect } : undefined}
              className="relative select-none border border-white/15 bg-[#0e0e11] overflow-hidden cursor-ew-resize max-w-full max-h-full"
            >
              {/* Output (Right / Base Layer) */}
              <img
                src={outputUrl}
                alt={`${activeLabel} converted output`}
                draggable={false}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                    setCompareAspect(`${img.naturalWidth} / ${img.naturalHeight}`);
                    onDimensionsDetected(`${img.naturalWidth}x${img.naturalHeight}`);
                  }
                }}
                className="block w-full h-full max-w-full max-h-full object-contain"
              />

              {/* Source (Left Clipped Layer) */}
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <img
                  src={sourceUrl}
                  alt={`${activeLabel} source`}
                  draggable={false}
                  className="block w-full h-full object-contain"
                />
              </div>

              {/* 1px Vertical Hairline Slider (GPU-composited translate3d, keyboard focusable) */}
              <div
                style={{ transform: `translate3d(${splitPct - 50}%, 0, 0)` }}
                className="pointer-events-none absolute inset-0 z-10 flex justify-center will-change-transform"
              >
                <div className="relative h-full w-px bg-white/95">
                  <button
                    type="button"
                    role="slider"
                    aria-label="Before and after split comparison. Hold Shift while dragging to bypass 50 percent snap."
                    aria-valuemin={2}
                    aria-valuemax={98}
                    aria-valuenow={Math.round(splitPct)}
                    onKeyDown={(e) => {
                      const step = e.shiftKey ? 1 : 4;
                      if (e.key === 'ArrowLeft') {
                        e.stopPropagation();
                        e.preventDefault();
                        setSplitPct((v) => clamp(v - step, 2, 98));
                      } else if (e.key === 'ArrowRight') {
                        e.stopPropagation();
                        e.preventDefault();
                        setSplitPct((v) => clamp(v + step, 2, 98));
                      } else if (e.key === 'Home') {
                        e.stopPropagation();
                        e.preventDefault();
                        setSplitPct(50);
                      }
                    }}
                    className={`pointer-events-auto absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-8 border bg-[#09090B]/92 flex items-center justify-center cursor-ew-resize transition-transform duration-150 ease-out focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 ${
                      draggingSplit
                        ? 'scale-105 border-white'
                        : snappedCenter
                        ? 'border-white'
                        : 'border-white/75'
                    }`}
                  >
                    <span className="w-px h-3 bg-white/95 mr-1" />
                    <span className="w-px h-3 bg-white/95" />
                  </button>
                  {snappedCenter && (
                    <div className="absolute top-2.5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 bg-[#09090B]/92 border border-white/60 font-mono text-[9px] tabular-nums text-[#F4F4F5] whitespace-nowrap">
                      50%
                    </div>
                  )}
                </div>
              </div>

              {/* Clean floating BEFORE / AFTER labels that never clip */}
              <div className="pointer-events-none absolute top-2.5 left-2.5 z-20 px-1.5 py-0.5 bg-[#09090B]/88 border border-white/25 font-mono text-[9px] font-medium text-[#F4F4F5] uppercase tracking-wider">
                Before
              </div>
              <div className="pointer-events-none absolute top-2.5 right-2.5 z-20 px-1.5 py-0.5 bg-[#09090B]/88 border border-white/25 font-mono text-[9px] font-medium text-[#F4F4F5] uppercase tracking-wider">
                After
              </div>
            </div>
          ) : isImage && sourceUrl ? (
            <img
              src={peekingOriginal ? sourceUrl : outputUrl || sourceUrl}
              alt={activeLabel || 'Active image'}
              draggable={false}
              onLoad={(e) => {
                const img = e.currentTarget;
                if (img.naturalWidth > 0) {
                  onDimensionsDetected(`${img.naturalWidth}x${img.naturalHeight}`);
                }
              }}
              className="block max-w-full max-h-full w-auto h-auto object-contain border border-white/12 shadow-[0_14px_40px_rgba(0,0,0,0.45)]"
            />
          ) : isVideo && sourceUrl ? (
            <video
              src={sourceUrl}
              controls
              playsInline
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.videoWidth > 0) {
                  onDimensionsDetected(`${v.videoWidth}x${v.videoHeight}`);
                }
              }}
              className="block max-w-full max-h-full border border-white/12 bg-black"
            />
          ) : activePath ? (
            <div className="w-[420px] max-w-[70vw] aspect-video border border-white/15 bg-[#151519] flex flex-col items-center justify-center p-6 text-center text-[#F4F4F5] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
              {isVideo ? (
                <Film className="w-8 h-8 opacity-75" />
              ) : (
                <ImageIcon className="w-8 h-8 opacity-75" />
              )}
              <div className="mt-3 text-sm font-medium">{activeLabel}</div>
              <div className="mt-1 font-mono text-[10px] text-[#9696A0] break-all">
                {activePath}
              </div>
              <div className="mt-3 flex flex-wrap justify-center items-center gap-1.5 font-mono text-[10px] text-[#B8B8C0]">
                <span className="border border-white/15 px-1.5 py-0.5 uppercase">
                  {activeExt || 'FILE'}
                </span>
                <span className="border border-white/15 px-1.5 py-0.5 tabular-nums">
                  {dimensions}
                </span>
                <span className="border border-white/15 px-1.5 py-0.5">
                  Local path
                </span>
              </div>
            </div>
          ) : (
            <div className="w-[500px] max-w-[82vw] border border-dashed border-white/25 bg-[#111115]/92 p-7 text-center text-[#F4F4F5]">
              <Maximize2 className="w-5 h-5 mx-auto text-[#B8B8C0]" aria-hidden="true" />
              <h2 className="mt-3 text-sm font-semibold tracking-tight">
                Drop files or folders here
              </h2>
              <p className="mt-1 text-[11px] text-[#B8B8C0]">
                Convert images and video locally with native FFmpeg. No files leave your machine.
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onOpenFiles}
                  className="inline-flex items-center gap-1.5 border border-[#F4F4F5] bg-[#F4F4F5] text-[#09090B] px-3 py-1.5 text-[11px] font-semibold cursor-pointer hover:opacity-90 active:scale-[0.98] transition-transform"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Browse Files
                  <span className="font-mono text-[9px] opacity-70 ml-0.5">(Ctrl+O)</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenFolder}
                  className="inline-flex items-center gap-1.5 border border-white/25 bg-[#1B1B20] text-[#F4F4F5] px-3 py-1.5 text-[11px] cursor-pointer hover:border-white/45 active:scale-[0.98] transition-transform"
                >
                  <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                  Open Folder
                </button>
                <button
                  type="button"
                  onClick={onPasteImage}
                  className="inline-flex items-center gap-1.5 border border-white/25 bg-[#1B1B20] text-[#F4F4F5] px-3 py-1.5 text-[11px] cursor-pointer hover:border-white/45 active:scale-[0.98] transition-transform"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
                  Paste Image
                  <span className="font-mono text-[9px] opacity-70 ml-0.5">(Ctrl+V)</span>
                </button>
              </div>

              {/* 3 Quick-Start Preset Chips */}
              {quickPresets.length > 0 && (
                <div className="mt-5 pt-4 border-t border-white/12">
                  <div className="font-mono text-[9px] uppercase tracking-wider text-[#9696A0] mb-2">
                    Quick-Start Presets
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-left">
                    {quickPresets.slice(0, 3).map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => onApplyPreset(preset)}
                        className="border border-white/15 bg-[#0C0C0F] hover:border-white/45 p-2 cursor-pointer transition-colors flex flex-col justify-between"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-[10.5px] font-medium text-[#F4F4F5] leading-tight">
                            {preset.name}
                          </span>
                          {preset.tag && (
                            <span className="font-mono text-[8px] px-1 border border-white/20 text-[#B8B8C0] shrink-0">
                              {preset.tag}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-[#9696A0] mt-1 leading-snug">
                          {preset.description}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {recentFolders.length > 0 && (
                <div className="mt-4 pt-3 border-t border-white/10 text-left">
                  <div className="font-mono text-[9px] uppercase tracking-wider text-[#9696A0] mb-1.5">
                    Recent Folders
                  </div>
                  <div className="space-y-1">
                    {recentFolders.slice(0, 3).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => onOpenRecentFolder(dir)}
                        className="w-full text-left px-2 py-1 border border-white/10 bg-[#0E0E11] hover:border-white/30 font-mono text-[10px] text-[#B8B8C0] hover:text-[#F4F4F5] truncate cursor-pointer"
                      >
                        {dir}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        </div>

        {/* Floating Sharp-Cornered Stage Toolbar (anchored below frame, zero overlap) */}
        {activePath && (
          <div
            data-stage-toolbar
            data-testid="floating-stage-toolbar"
            className="shrink-0 z-20 flex items-center gap-1 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[var(--stator-fg)] px-1.5 py-1 shadow-[0_6px_18px_rgba(0,0,0,0.28)] whitespace-nowrap max-w-full overflow-x-auto no-scrollbar"
          >
            <button
              type="button"
              onClick={handleResetView}
              title="Fit media to viewport"
              className="px-2 py-0.5 text-[10px] font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer transition-colors shrink-0 whitespace-nowrap"
            >
              Fit
            </button>
            <button
              type="button"
              onClick={() => {
                onZoomChange(1);
                onPanChange({ x: 0, y: 0 });
              }}
              title="Reset zoom to 100%"
              className="px-2 py-0.5 font-mono text-[10px] tabular-nums text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer transition-colors shrink-0 whitespace-nowrap"
            >
              100%
            </button>
            <span
              className="px-1.5 font-mono text-[10px] tabular-nums text-[var(--stator-fg)] border-x border-[var(--stator-border)] min-w-[40px] text-center shrink-0"
              aria-label={`Current zoom ${Math.round(zoom * 100)} percent`}
            >
              {Math.round(zoom * 100)}%
            </span>

            {canCompare && (
              <div
                className="relative flex items-center border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-0.5 ml-0.5 shrink-0"
                role="group"
                aria-label="Preview compare mode"
              >
                {(['single', 'compare'] as StageViewMode[]).map((vm) => {
                  const active = compareMode === vm;
                  return (
                    <button
                      key={vm}
                      type="button"
                      onClick={() => onChangeCompareMode(vm)}
                      aria-pressed={active}
                      title={vm === 'compare' ? 'Compare Before/After (hold Shift while dragging to bypass 50% snap)' : 'Single preview'}
                      className={`relative px-2 py-0.5 text-[10px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                        active ? 'text-[var(--stator-cta-fg)]' : 'text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="stage-view-mode-pill"
                          transition={MOTION_SPRING_TIGHT}
                          className="absolute inset-0 bg-[var(--stator-cta-bg)]"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-1">
                        {vm === 'compare' && <Columns2 className="w-3 h-3" aria-hidden="true" />}
                        {vm === 'single' ? 'Single' : 'Split'}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={onToggleCheckerboard}
              aria-pressed={checkerboard}
              title="Toggle transparency checkerboard"
              className={`border px-2 py-0.5 text-[10px] cursor-pointer transition-colors ml-0.5 shrink-0 whitespace-nowrap ${
                checkerboard
                  ? 'border-[var(--stator-fg)] text-[var(--stator-fg)] bg-[var(--stator-surface-2)]'
                  : 'border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
              }`}
            >
              Checker
            </button>

            {activeEntry?.hasExifHeader && (
              <button
                type="button"
                disabled={scrubbingExif}
                onClick={() => onStripExif(activePath)}
                title="Remove camera, GPS, and EXIF metadata losslessly"
                className="border border-[var(--stator-warning)]/55 bg-[var(--stator-warning-soft)] text-[var(--stator-warning)] px-2 py-0.5 text-[10px] font-medium cursor-pointer hover:opacity-90 disabled:opacity-50 ml-0.5 shrink-0 whitespace-nowrap"
              >
                {scrubbingExif ? 'Stripping...' : 'Strip EXIF'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Real File Metadata Strip */}
      {activePath && (
        <div
          data-testid="stage-metadata-strip"
          className="h-7 shrink-0 px-3 border-t border-[var(--stator-border)] bg-[var(--stator-shell)] flex items-center justify-between gap-3 font-mono text-[10px] tabular-nums text-[var(--stator-fg-muted)] overflow-hidden whitespace-nowrap"
        >
          <div className="flex items-center gap-2.5 min-w-0 truncate">
            <span className="text-[var(--stator-fg)] font-medium uppercase">{activeExt || 'FILE'}</span>
            <span className="text-[var(--stator-border-control)]">|</span>
            <span>{dimensions}</span>
            <span className="text-[var(--stator-border-control)]">|</span>
            <span>
              {activeEntry && activeEntry.sizeBytes > 0
                ? formatBytesCompact(activeEntry.sizeBytes)
                : '--'}
            </span>
            <span className="text-[var(--stator-border-control)]">|</span>
            <span>{colorAlphaHint}</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeEntry?.hasExifHeader ? (
              <span className="text-[var(--stator-warning)]">EXIF present</span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[var(--stator-success)]">
                <ShieldCheck className="w-3 h-3" aria-hidden="true" />
                Metadata clean
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export const MediaStage = React.memo(MediaStageImpl);
