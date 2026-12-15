import React, { useEffect, useRef, useState } from 'react';
import { Reorder } from 'motion/react';
import { Upload, Download, LayoutGrid, ArrowLeft, ArrowRight, Trash2, GripVertical } from 'lucide-react';
import {
  CollageConfig,
  CollageLayoutMode,
  DEFAULT_COLLAGE_CONFIG,
  renderCollageCanvas,
} from '../../utils/designToolsEngine.ts';
import { STATOR_SPRING, useStatorReducedMotion } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useSharedMedia } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl } from '../ui/Primitives.tsx';

interface CollageItem {
  id: string;
  file: File;
  previewUrl: string;
  bitmap: ImageBitmap;
}

export interface CollageStitcherTabProps {
  onToast: (msg: string) => void;
}

export const CollageStitcherTab: React.FC<CollageStitcherTabProps> = ({ onToast }) => {
  const reducedMotion = useStatorReducedMotion();
  const [items, setItems] = useState<CollageItem[]>([]);
  const [config, setConfig] = useState<CollageConfig>({ ...DEFAULT_COLLAGE_CONFIG });
  const [dims, setDims] = useState<{ width: number; height: number } | null>(null);
  const [exportFormat, setExportFormat] = useState<'PNG' | 'JPEG' | 'WEBP'>('PNG');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!canvasRef.current || items.length === 0) {
      setDims(null);
      return;
    }
    const res = renderCollageCanvas(
      canvasRef.current,
      items.map((i) => i.bitmap),
      config
    );
    setDims(res);
  }, [items, config]);

  const sharedMedia = useSharedMedia();
  const autoSeededRef = useRef(false);

  const addFiles = async (fileList: File[], fromTray = false) => {
    const valid = fileList.filter((f) => f.type.startsWith('image/'));
    if (valid.length === 0) return;
    if (!fromTray) {
      sharedMedia?.registerFiles(valid, true);
    }
    const loaded: CollageItem[] = [];
    for (const file of valid) {
      try {
        const bitmap = await createImageBitmap(file);
        loaded.push({
          id: `col-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          file,
          previewUrl: URL.createObjectURL(file),
          bitmap,
        });
      } catch {
        // skip unreadable image
      }
    }
    if (loaded.length > 0) {
      setItems((prev) => [...prev, ...loaded]);
      if (!fromTray) playUiSound('click');
    }
  };

  useEffect(() => {
    if (autoSeededRef.current || items.length > 0 || !sharedMedia) return;
    const trayImages = sharedMedia.findCompatibleAssets({ categories: ['image'], excludeSvg: true });
    if (trayImages.length > 0) {
      autoSeededRef.current = true;
      void addFiles(trayImages.map((a) => a.file), true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedMedia]);

  const moveItem = (idx: number, dir: -1 | 1) => {
    const next = idx + dir;
    if (next < 0 || next >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      [copy[idx], copy[next]] = [copy[next], copy[idx]];
      return copy;
    });
  };

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        target.bitmap.close();
      }
      return prev.filter((i) => i.id !== id);
    });
  };

  const handleDownload = async () => {
    if (!canvasRef.current || items.length === 0) return;
    const mime =
      exportFormat === 'JPEG' ? 'image/jpeg' : exportFormat === 'WEBP' ? 'image/webp' : 'image/png';
    const ext = exportFormat === 'JPEG' ? 'jpg' : exportFormat === 'WEBP' ? 'webp' : 'png';
    const blob = await new Promise<Blob | null>((res) => canvasRef.current!.toBlob(res, mime, 0.93));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stator_collage_${items.length}img.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    playUiSound('success');
    onToast(`Exported stitched collage (${dims?.width}×${dims?.height})`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) void addFiles(Array.from(e.target.files));
          e.target.value = '';
        }}
      />

      {/* Preview + Filmstrip */}
      <div className="rounded-xl bg-[#101112] border border-[#313338] p-4 flex flex-col gap-3 min-h-[420px]">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="h-8 px-3 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Add Images ({items.length})</span>
          </button>
          {dims && (
            <span className="text-[11px] font-mono tabular-nums text-[#9A9DA6]">
              {dims.width} × {dims.height} px
            </span>
          )}
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files) void addFiles(Array.from(e.dataTransfer.files));
          }}
          className="flex-1 rounded-lg border border-[#292B30] bg-[#141518] flex items-center justify-center p-3 overflow-hidden min-h-[300px]"
        >
          {items.length === 0 ? (
            <div className="text-center space-y-2.5 px-6 py-10">
              <LayoutGrid className="w-7 h-7 text-[#EEEDE9] mx-auto" />
              <p className="text-sm font-semibold text-white">Collage &amp; Image Stitcher</p>
              <p className="text-xs text-[#9A9DA6] max-w-sm">
                Drop 2 or more images to stitch side-by-side, vertically, in clean grids, or Bento layouts.
              </p>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="h-8 px-4 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-medium cursor-pointer"
              >
                Select Images
              </button>
            </div>
          ) : (
            <canvas ref={canvasRef} className="max-w-full max-h-[380px] object-contain rounded" />
          )}
        </div>

        {items.length > 0 && (
          <Reorder.Group
            axis="x"
            values={items}
            onReorder={setItems}
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            {items.map((it, idx) => (
              <Reorder.Item
                key={it.id}
                value={it}
                dragListener={items.length > 1 && !reducedMotion}
                layout={reducedMotion ? undefined : 'position'}
                transition={STATOR_SPRING.reorder}
                className="shrink-0 w-24 rounded-lg bg-[#1B1C1F] border border-[#313338] p-1.5 space-y-1 cursor-grab active:cursor-grabbing"
              >
                <div className="relative">
                  <img
                    src={it.previewUrl}
                    alt={it.file.name}
                    draggable={false}
                    className="w-full h-14 object-cover rounded pointer-events-none select-none"
                  />
                  {items.length > 1 && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1 left-1 w-4 h-4 rounded bg-black/70 text-white/80 flex items-center justify-center"
                    >
                      <GripVertical className="w-2.5 h-2.5" />
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between text-[#9A9DA6]">
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveItem(idx, -1)}
                    aria-label="Move image left"
                    className="p-0.5 hover:text-white disabled:opacity-25 cursor-pointer"
                  >
                    <ArrowLeft className="w-3 h-3" />
                  </button>
                  <span className="text-[10px] font-mono tabular-nums">#{idx + 1}</span>
                  <button
                    type="button"
                    disabled={idx === items.length - 1}
                    onClick={() => moveItem(idx, 1)}
                    aria-label="Move image right"
                    className="p-0.5 hover:text-white disabled:opacity-25 cursor-pointer"
                  >
                    <ArrowRight className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(it.id)}
                    aria-label={`Remove ${it.file.name}`}
                    className="p-0.5 hover:text-red-400 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </Reorder.Item>
            ))}
          </Reorder.Group>
        )}
      </div>

      {/* Controls */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Layout Pattern
            </label>
            <select
              aria-label="Collage layout pattern"
              value={config.layout}
              onChange={(e) =>
                setConfig((c) => ({ ...c, layout: e.target.value as CollageLayoutMode }))
              }
              className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
            >
              <option value="horizontal">Horizontal Strip (Side-by-Side)</option>
              <option value="vertical">Vertical Stack</option>
              <option value="grid-2x2">2-Column Grid</option>
              <option value="grid-3x3">3-Column Grid</option>
              <option value="auto-grid">Auto Balanced Grid</option>
              <option value="bento">Bento Hero + Stack</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Image Fit
            </label>
            <SegmentedControl
              layoutId="stator-collage-fit"
              ariaLabel="Collage cell fit"
              size="xs"
              fullWidth
              value={config.fit}
              onChange={(fit) => setConfig((c) => ({ ...c, fit }))}
              options={[
                { value: 'cover', label: 'Fill / Cover' },
                { value: 'contain', label: 'Fit / Contain' },
              ]}
            />
          </div>

          <div className="space-y-2.5">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Gap</span>
                <span className="text-[var(--stator-fg)]">{config.gap}px</span>
              </div>
              <PrecisionSlider
                aria-label="Collage cell gap"
                min={0}
                max={48}
                step={2}
                value={config.gap}
                onChange={(gap) => setConfig((c) => ({ ...c, gap }))}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Outer Padding</span>
                <span className="text-[var(--stator-fg)]">{config.padding}px</span>
              </div>
              <PrecisionSlider
                aria-label="Collage outer padding"
                min={0}
                max={64}
                step={2}
                value={config.padding}
                onChange={(padding) => setConfig((c) => ({ ...c, padding }))}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Tile Radius</span>
                <span className="text-[var(--stator-fg)]">{config.borderRadius}px</span>
              </div>
              <PrecisionSlider
                aria-label="Collage tile corner radius"
                min={0}
                max={28}
                step={2}
                value={config.borderRadius}
                onChange={(borderRadius) => setConfig((c) => ({ ...c, borderRadius }))}
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-[var(--stator-fg-muted)]">Canvas Fill</span>
              <input
                type="color"
                value={config.bgColor}
                onChange={(e) => setConfig((c) => ({ ...c, bgColor: e.target.value }))}
                aria-label="Collage canvas fill color"
                className="w-8 h-7 rounded border border-[var(--stator-border-control)] cursor-pointer"
              />
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
          <SegmentedControl
            layoutId="stator-collage-fmt"
            ariaLabel="Collage export format"
            size="xs"
            fullWidth
            value={exportFormat}
            onChange={setExportFormat}
            options={[
              { value: 'PNG', label: 'PNG' },
              { value: 'JPEG', label: 'JPEG' },
              { value: 'WEBP', label: 'WebP' },
            ]}
          />
          <Button
            variant="primary"
            disabled={items.length === 0}
            onClick={() => void handleDownload()}
            className="w-full"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Collage ({exportFormat})</span>
          </Button>
        </div>
      </div>
    </div>
  );
};
