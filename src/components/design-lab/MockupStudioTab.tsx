import React, { useEffect, useRef, useState } from 'react';
import { Upload, Download, Monitor, ArrowUpRight } from 'lucide-react';
import {
  DEFAULT_MOCKUP_CONFIG,
  MockupAspect,
  MockupBackdropId,
  MockupFrameStyle,
  MockupRenderConfig,
  renderScreenshotMockup,
} from '../../utils/designToolsEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl } from '../ui/Primitives.tsx';

export interface MockupStudioTabProps {
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

export const MockupStudioTab: React.FC<MockupStudioTabProps> = ({
  onOpenFileInStudio,
  onToast,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [config, setConfig] = useState<MockupRenderConfig>({ ...DEFAULT_MOCKUP_CONFIG });
  const [outputDims, setOutputDims] = useState<{ width: number; height: number } | null>(null);
  const [exportFormat, setExportFormat] = useState<'PNG' | 'WEBP'>('PNG');

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      bitmap?.close();
    };
  }, [bitmap]);

  useEffect(() => {
    if (!bitmap || !canvasRef.current) return;
    const dims = renderScreenshotMockup(canvasRef.current, bitmap, config);
    setOutputDims(dims);
  }, [bitmap, config]);

  const handleLoadFile = async (file: File, fromTray = false) => {
    try {
      if (!fromTray) registerLocalFile(file);
      const nextBmp = await createImageBitmap(file);
      setBitmap((prev) => {
        prev?.close();
        return nextBmp;
      });
      setSourceFile(file);
      if (!fromTray) playUiSound('click');
    } catch {
      onToast('Could not decode screenshot image.');
    }
  };

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['image'], excludeSvg: true },
    (file) => {
      void handleLoadFile(file, true);
    }
  );

  const exportBlob = async (): Promise<{ blob: Blob; filename: string } | null> => {
    if (!canvasRef.current || !sourceFile) return null;
    const mime = exportFormat === 'WEBP' ? 'image/webp' : 'image/png';
    const ext = exportFormat === 'WEBP' ? 'webp' : 'png';
    const blob = await new Promise<Blob | null>((res) => canvasRef.current!.toBlob(res, mime, 0.94));
    if (!blob) return null;
    const stem = sourceFile.name.replace(/\.[^/.]+$/, '') || 'mockup';
    return { blob, filename: `${stem}_mockup_${config.scaleMultiplier}x.${ext}` };
  };

  const handleDownload = async () => {
    const res = await exportBlob();
    if (!res) return;
    const url = URL.createObjectURL(res.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = res.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    playUiSound('success');
    onToast(`Downloaded ${res.filename}`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleLoadFile(f);
          e.target.value = '';
        }}
      />

      {/* Preview Stage */}
      <div className="rounded-xl bg-[#101112] border border-[#313338] p-4 flex flex-col gap-3 min-h-[420px]">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="h-8 px-3 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{sourceFile ? 'Replace Screenshot' : 'Upload Screenshot'}</span>
          </button>
          {outputDims && (
            <span className="text-[11px] font-mono tabular-nums text-[#9A9DA6]">
              {outputDims.width} × {outputDims.height} px · {config.scaleMultiplier}×
            </span>
          )}
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f && f.type.startsWith('image/')) void handleLoadFile(f);
          }}
          className="flex-1 rounded-lg border border-[#292B30] stator-checkerboard flex items-center justify-center p-3 overflow-hidden min-h-[340px]"
        >
          {!bitmap ? (
            <div className="text-center space-y-2.5 px-6 py-10 bg-[#101112]/90 rounded-xl border border-[#313338]">
              <Monitor className="w-7 h-7 text-[#EEEDE9] mx-auto" />
              <p className="text-sm font-semibold text-white">Screenshot Mockup Studio</p>
              <p className="text-xs text-[#9A9DA6] max-w-sm">
                Frame any screenshot inside clean macOS, minimal browser, or phone chrome with studio backdrops for docs &amp; launch posts.
              </p>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="h-8 px-4 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-medium cursor-pointer"
              >
                Choose Screenshot
              </button>
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              className="max-w-full max-h-[420px] object-contain rounded"
            />
          )}
        </div>
      </div>

      {/* Inspector Controls */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Device / Window Frame
            </label>
            <select
              aria-label="Mockup frame style"
              value={config.frameStyle}
              onChange={(e) =>
                setConfig((c) => ({ ...c, frameStyle: e.target.value as MockupFrameStyle }))
              }
              className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
            >
              <option value="macos-dark">macOS Window (Dark)</option>
              <option value="macos-light">macOS Window (Light)</option>
              <option value="browser-minimal">Minimal Browser Bar</option>
              <option value="phone">Phone Bezel</option>
              <option value="none">Frameless Card</option>
            </select>
          </div>

          {config.frameStyle === 'browser-minimal' && (
            <div className="space-y-1">
              <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
                Address Bar Label
              </label>
              <input
                type="text"
                value={config.browserUrl}
                onChange={(e) => setConfig((c) => ({ ...c, browserUrl: e.target.value }))}
                className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                Aspect Ratio
              </label>
              <select
                aria-label="Mockup aspect ratio"
                value={config.aspect}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, aspect: e.target.value as MockupAspect }))
                }
                className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
              >
                <option value="auto">Auto Fit</option>
                <option value="16:9">16:9 Wide</option>
                <option value="4:3">4:3 Deck</option>
                <option value="1:1">1:1 Square</option>
                <option value="4:5">4:5 Social</option>
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)] mb-1">
                Studio Backdrop
              </label>
              <select
                aria-label="Studio backdrop"
                value={config.backdrop}
                onChange={(e) =>
                  setConfig((c) => ({ ...c, backdrop: e.target.value as MockupBackdropId }))
                }
                className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
              >
                <option value="graphite">Graphite Dark</option>
                <option value="ivory">Soft Ivory</option>
                <option value="slate-mesh">Deep Slate</option>
                <option value="warm-stone">Warm Stone</option>
                <option value="custom">Custom Gradient</option>
                <option value="transparent">Transparent</option>
              </select>
            </div>
          </div>

          {config.backdrop === 'custom' && (
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={config.customBgStart}
                onChange={(e) => setConfig((c) => ({ ...c, customBgStart: e.target.value }))}
                aria-label="Backdrop start color"
                className="w-8 h-7 rounded border border-[var(--stator-border-control)] cursor-pointer"
              />
              <input
                type="color"
                value={config.customBgEnd}
                onChange={(e) => setConfig((c) => ({ ...c, customBgEnd: e.target.value }))}
                aria-label="Backdrop end color"
                className="w-8 h-7 rounded border border-[var(--stator-border-control)] cursor-pointer"
              />
              <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                Custom Stops
              </span>
            </div>
          )}

          <div className="space-y-2.5">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Outer Padding</span>
                <span className="text-[var(--stator-fg)]">{config.paddingPct}%</span>
              </div>
              <PrecisionSlider
                aria-label="Mockup padding percentage"
                min={4}
                max={24}
                step={1}
                value={config.paddingPct}
                onChange={(v) => setConfig((c) => ({ ...c, paddingPct: v }))}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Corner Radius</span>
                <span className="text-[var(--stator-fg)]">{config.borderRadius}px</span>
              </div>
              <PrecisionSlider
                aria-label="Mockup corner radius"
                min={0}
                max={32}
                step={2}
                value={config.borderRadius}
                onChange={(v) => setConfig((c) => ({ ...c, borderRadius: v }))}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Shadow Depth</span>
                <span className="text-[var(--stator-fg)]">{config.shadowDepth}%</span>
              </div>
              <PrecisionSlider
                aria-label="Mockup shadow depth"
                min={0}
                max={100}
                step={5}
                value={config.shadowDepth}
                onChange={(v) => setConfig((c) => ({ ...c, shadowDepth: v }))}
              />
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
          <div className="flex items-center justify-between gap-2">
            <SegmentedControl
              layoutId="stator-mockup-scale"
              ariaLabel="Mockup resolution scale"
              size="xs"
              value={String(config.scaleMultiplier) as '1' | '2'}
              onChange={(v) => setConfig((c) => ({ ...c, scaleMultiplier: Number(v) as 1 | 2 }))}
              options={[
                { value: '1', label: '1× HD' },
                { value: '2', label: '2× Retina' },
              ]}
            />
            <SegmentedControl
              layoutId="stator-mockup-fmt"
              ariaLabel="Mockup format"
              size="xs"
              value={exportFormat}
              onChange={setExportFormat}
              options={[
                { value: 'PNG', label: 'PNG' },
                { value: 'WEBP', label: 'WebP' },
              ]}
            />
          </div>
          <Button
            variant="primary"
            disabled={!bitmap}
            onClick={() => void handleDownload()}
            className="w-full"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Mockup ({exportFormat})</span>
          </Button>
          {onOpenFileInStudio && bitmap && (
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                const res = await exportBlob();
                if (res) {
                  onOpenFileInStudio(new File([res.blob], res.filename, { type: res.blob.type }));
                }
              }}
              className="w-full"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Open in Studio</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
