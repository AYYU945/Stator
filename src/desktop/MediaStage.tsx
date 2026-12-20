import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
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
  onZoomChange: (next: number) => void;
  onPanChange: (next: { x: number; y: number }) => void;
  onToggleCheckerboard: () => void;
  onChangeCompareMode: (mode: StageViewMode) => void;
  onDimensionsDetected: (dims: string) => void;
  onOpenFiles: () => void;
  onOpenFolder: () => void;
  onOpenRecentFolder: (dir: string) => void;
  onStripExif: (path: string) => void;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export const MediaStage: React.FC<MediaStageProps> = ({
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
  onZoomChange,
  onPanChange,
  onToggleCheckerboard,
  onChangeCompareMode,
  onDimensionsDetected,
  onOpenFiles,
  onOpenFolder,
  onOpenRecentFolder,
  onStripExif,
}) => {
  const viewportRef = useRef<HTMLDivElement>(null);
  const compareContainerRef = useRef<HTMLDivElement>(null);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const [splitPct, setSplitPct] = useState(50);
  const [draggingSplit, setDraggingSplit] = useState(false);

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

  const updateSplitFromClientX = (clientX: number) => {
    const box = compareContainerRef.current?.getBoundingClientRect();
    if (!box || box.width <= 0) return;
    const pct = ((clientX - box.left) / box.width) * 100;
    setSplitPct(clamp(pct, 2, 98));
  };

  const handleSplitPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setDraggingSplit(true);
    updateSplitFromClientX(e.clientX);
    const onMove = (ev: PointerEvent) => updateSplitFromClientX(ev.clientX);
    const onUp = () => {
      setDraggingSplit(false);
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

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Stage Toolbar */}
      <div className="h-9 shrink-0 px-3 border-b border-[var(--stator-border)] bg-[var(--stator-shell)] flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2 min-w-0 font-mono text-[10px] text-[var(--stator-fg-muted)]">
          <span className="truncate">{activePath || 'No media selected'}</span>
          {peekingOriginal && (
            <span className="border border-[var(--stator-fg)] bg-[var(--stator-surface)] px-1.5 py-0.5 text-[var(--stator-fg)] shrink-0">
              Original Peek
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {/* View Mode Segmented Control */}
          {canCompare && (
            <div
              className="relative flex items-center border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-0.5 rounded-sm"
              role="group"
              aria-label="Preview mode"
            >
              {(['single', 'compare'] as StageViewMode[]).map((vm) => {
                const active = compareMode === vm;
                return (
                  <button
                    key={vm}
                    type="button"
                    onClick={() => onChangeCompareMode(vm)}
                    aria-pressed={active}
                    className={`relative px-2 py-0.5 text-[10px] font-medium cursor-pointer transition-colors ${
                      active ? 'text-[var(--stator-cta-fg)]' : 'text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="stage-view-mode-pill"
                        transition={MOTION_SPRING_TIGHT}
                        className="absolute inset-0 bg-[var(--stator-cta-bg)] rounded-[2px]"
                        aria-hidden="true"
                      />
                    )}
                    <span className="relative z-10 inline-flex items-center gap-1">
                      {vm === 'compare' && <Columns2 className="w-3 h-3" />}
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
            className={`border px-1.5 py-0.5 text-[10px] cursor-pointer rounded-sm transition-colors ${
              checkerboard
                ? 'border-[var(--stator-fg)] text-[var(--stator-fg)] bg-[var(--stator-surface)]'
                : 'border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
            }`}
          >
            Checker
          </button>

          <button
            type="button"
            onClick={() => {
              onZoomChange(1);
              onPanChange({ x: 0, y: 0 });
            }}
            title="Fit to stage"
            className="border border-[var(--stator-border)] px-1.5 py-0.5 text-[10px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] rounded-sm cursor-pointer"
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
            className="border border-[var(--stator-border)] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] rounded-sm cursor-pointer min-w-[42px] text-center"
          >
            {Math.round(zoom * 100)}%
          </button>

          <span className="hidden lg:inline-flex items-center gap-1 text-[10px] text-[var(--stator-fg-subtle)] ml-1">
            <Kbd>Space</Kbd> Peek
          </span>
        </div>
      </div>

      {/* Main Canvas Viewport */}
      <div
        ref={viewportRef}
        className={`flex-1 min-h-0 relative overflow-hidden p-4 flex items-center justify-center ${
          checkerboard ? 'stator-checkerboard' : 'bg-[var(--stator-stage)]'
        } ${activePath && !effectiveCompare ? 'cursor-grab active:cursor-grabbing' : ''}`}
        onPointerDown={(e) => {
          if (!activePath || effectiveCompare) return;
          if ((e.target as HTMLElement)?.closest('video, button, a')) return;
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
        {/* Drag-over Targeting Reticle Overlay */}
        {dragOver && (
          <motion.div
            initial={{ opacity: 0, scale: 0.99 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.14, ease: MOTION_EASE_OUT }}
            className="pointer-events-none absolute inset-3 z-30 border-2 border-dashed border-[#F4F4F5]/70 bg-black/45 flex flex-col items-center justify-center text-[#F4F4F5]"
          >
            <Upload className="w-6 h-6 mb-2" />
            <div className="text-xs font-medium">Drop files or folder to load locally</div>
            <div className="font-mono text-[10px] text-[#B8B8C0] mt-1">
              Zero upload, zero-copy desktop paths
            </div>
          </motion.div>
        )}

        <div
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
          className={`max-w-full max-h-full flex items-center justify-center ${
            draggingSplit ? '' : 'transition-transform duration-75'
          }`}
        >
          {effectiveCompare && sourceUrl && outputUrl ? (
            <div
              ref={compareContainerRef}
              onPointerDown={handleSplitPointerDown}
              data-testid="stage-split-compare"
              className="relative select-none border border-white/15 bg-[#0e0e11] overflow-hidden cursor-ew-resize max-w-full max-h-full"
            >
              {/* Output (Right / Base Layer) */}
              <img
                src={outputUrl}
                alt={`${activeLabel} converted output`}
                draggable={false}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0) {
                    onDimensionsDetected(`${img.naturalWidth}x${img.naturalHeight}`);
                  }
                }}
                className="block max-w-full max-h-[calc(100vh-290px)] w-auto h-auto object-contain"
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

              {/* 1px Vertical Hairline Slider */}
              <div
                role="slider"
                aria-label="Before and after split comparison"
                aria-valuemin={2}
                aria-valuemax={98}
                aria-valuenow={Math.round(splitPct)}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') {
                    e.stopPropagation();
                    setSplitPct((v) => clamp(v - 4, 2, 98));
                  } else if (e.key === 'ArrowRight') {
                    e.stopPropagation();
                    setSplitPct((v) => clamp(v + 4, 2, 98));
                  }
                }}
                style={{ left: `${splitPct}%` }}
                className="absolute top-0 bottom-0 -translate-x-1/2 w-px bg-white/95 z-10 cursor-ew-resize"
              >
                <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-5 h-7 border border-white/80 bg-[#09090B]/90 flex items-center justify-center">
                  <span className="w-px h-3 bg-white/90 mr-0.5" />
                  <span className="w-px h-3 bg-white/90" />
                </div>
              </div>

              {/* Corner Source/Output Tags */}
              <div className="pointer-events-none absolute top-2 left-2 px-1.5 py-0.5 bg-[#09090B]/85 border border-white/15 font-mono text-[9px] text-[#F4F4F5] uppercase tracking-wider">
                Source
              </div>
              <div className="pointer-events-none absolute top-2 right-2 px-1.5 py-0.5 bg-[#09090B]/85 border border-white/15 font-mono text-[9px] text-[#F4F4F5] uppercase tracking-wider">
                Output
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
              className="block max-w-full max-h-[calc(100vh-290px)] w-auto h-auto object-contain border border-white/12 shadow-[0_14px_40px_rgba(0,0,0,0.45)]"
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
              className="block max-w-full max-h-[calc(100vh-290px)] border border-white/12 bg-black"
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
                <span className="border border-white/15 px-1.5 py-0.5">
                  {dimensions}
                </span>
                <span className="border border-white/15 px-1.5 py-0.5">
                  Zero-copy path
                </span>
              </div>
            </div>
          ) : (
            <div className="w-[440px] max-w-[76vw] border border-dashed border-white/20 bg-[#121216]/90 p-7 text-center text-[#F4F4F5]">
              <Maximize2 className="w-5 h-5 mx-auto text-[#B8B8C0]" />
              <h2 className="mt-3 text-xs font-semibold tracking-tight">
                Drop local files or a folder here
              </h2>
              <p className="mt-1 text-[11px] text-[#9696A0]">
                Stator processes media locally with zero network egress.
              </p>
              <div className="mt-4 flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={onOpenFiles}
                  className="inline-flex items-center gap-1.5 border border-white/80 bg-[#F4F4F5] text-[#09090B] px-3 py-1.5 text-[11px] font-medium rounded-sm cursor-pointer hover:opacity-90"
                >
                  <Upload className="w-3 h-3" />
                  Open Files
                </button>
                <button
                  type="button"
                  onClick={onOpenFolder}
                  className="inline-flex items-center gap-1.5 border border-white/20 bg-[#1D1D23] text-[#F4F4F5] px-3 py-1.5 text-[11px] rounded-sm cursor-pointer hover:border-white/40"
                >
                  <FolderOpen className="w-3 h-3" />
                  Open Folder
                </button>
              </div>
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
                        className="w-full text-left px-2 py-1 border border-white/10 bg-[#0E0E11] hover:border-white/30 font-mono text-[10px] text-[#B8B8C0] hover:text-[#F4F4F5] truncate cursor-pointer rounded-sm"
                      >
                        {dir}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="mt-4 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[10px] text-[#9696A0]">
                <span className="inline-flex items-center gap-1"><Kbd>Ctrl+O</Kbd> Files</span>
                <span className="inline-flex items-center gap-1"><Kbd>Ctrl+Shift+O</Kbd> Folder</span>
                <span className="inline-flex items-center gap-1"><Kbd>Ctrl+V</Kbd> Paste</span>
                <span className="inline-flex items-center gap-1"><Kbd>Ctrl+K</Kbd> Commands</span>
              </div>
            </div>
          )}
        </div>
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
              <button
                type="button"
                disabled={scrubbingExif}
                onClick={() => onStripExif(activePath)}
                className="inline-flex items-center gap-1 border border-[var(--stator-warning)]/45 bg-[var(--stator-warning-soft)] text-[var(--stator-warning)] px-1.5 py-0.5 text-[10px] font-medium rounded-sm cursor-pointer hover:opacity-85 disabled:opacity-50"
              >
                {scrubbingExif ? 'Stripping...' : 'EXIF detected: Strip EXIF'}
              </button>
            ) : (
              <span className="inline-flex items-center gap-1 text-[var(--stator-success)]">
                <ShieldCheck className="w-3 h-3" />
                Metadata clean
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
