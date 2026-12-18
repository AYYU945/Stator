import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, Download, Diff, ArrowLeftRight, LayoutGrid } from 'lucide-react';
import {
  buildImageDiffQaJson,
  computePixelImageDiff,
  ImageDiffReport,
} from '../../utils/qaPrivacyPdfEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useSharedMedia } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl, ToggleSwitch } from '../ui/Primitives.tsx';
import { CopyFeedbackButton } from '../ui/MotionPrimitives.tsx';
import { LabDropZone } from '../ui/LabDropZone.tsx';

export interface ImageDiffTabProps {
  onToast: (msg: string) => void;
}

type DiffViewMode = 'heatmap' | 'split' | 'onion';

function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const ImageDiffTab: React.FC<ImageDiffTabProps> = ({ onToast }) => {
  const [fileA, setFileA] = useState<File | null>(null);
  const [fileB, setFileB] = useState<File | null>(null);
  const [viewMode, setViewMode] = useState<DiffViewMode>('heatmap');
  const [tolerance, setTolerance] = useState(6);
  const [dimUnchanged, setDimUnchanged] = useState(true);
  const [highlightHex, setHighlightHex] = useState('#FF2E63');
  const [splitPct, setSplitPct] = useState(50);
  const [onionOpacity, setOnionOpacity] = useState(50);
  const [diffDims, setDiffDims] = useState<{ w: number; h: number } | null>(null);

  const buffersRef = useRef<{ a: Uint8ClampedArray; b: Uint8ClampedArray; w: number; h: number } | null>(null);
  const inputARef = useRef<HTMLInputElement>(null);
  const inputBRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const sharedMedia = useSharedMedia();
  const syncedRef = useRef(false);

  // Auto-populate first 2 images from Shared Media Tray if available
  useEffect(() => {
    if (!sharedMedia || syncedRef.current || fileA || fileB) return;
    const imgs = sharedMedia.findCompatibleAssets({ categories: ['image'], excludeSvg: true });
    if (imgs.length >= 2) {
      syncedRef.current = true;
      setFileA(imgs[0].file);
      setFileB(imgs[1].file);
    } else if (imgs.length === 1) {
      syncedRef.current = true;
      setFileA(imgs[0].file);
    }
  }, [sharedMedia, fileA, fileB]);

  // Decode & align both images onto a shared comparison grid
  useEffect(() => {
    if (!fileA || !fileB) {
      buffersRef.current = null;
      setDiffDims(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [bmpA, bmpB] = await Promise.all([createImageBitmap(fileA), createImageBitmap(fileB)]);
        try {
          if (cancelled) return;
          const maxEdge = 1100;
          const baseW = Math.max(bmpA.width, bmpB.width);
          const baseH = Math.max(bmpA.height, bmpB.height);
          const scale = Math.min(1, maxEdge / Math.max(baseW, baseH));
          const w = Math.max(32, Math.round(baseW * scale));
          const h = Math.max(32, Math.round(baseH * scale));

          const off = document.createElement('canvas');
          off.width = w;
          off.height = h;
          const ctx = off.getContext('2d');
          if (!ctx) return;

          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(bmpA, 0, 0, w, h);
          const a = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data);

          ctx.clearRect(0, 0, w, h);
          ctx.drawImage(bmpB, 0, 0, w, h);
          const b = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data);

          buffersRef.current = { a, b, w, h };
          setDiffDims({ w, h });
        } finally {
          bmpA.close();
          bmpB.close();
        }
      } catch {
        onToast('Could not decode images for pixel diff comparison.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fileA, fileB, onToast]);

  const report: ImageDiffReport | null = useMemo(() => {
    const bufs = buffersRef.current;
    if (!bufs || !diffDims) return null;
    return computePixelImageDiff(bufs.a, bufs.b, bufs.w, bufs.h, {
      tolerance,
      highlightRgb: hexToRgbTuple(highlightHex),
      dimUnchanged,
    });
  }, [diffDims, tolerance, highlightHex, dimUnchanged]);

  // Paint selected diff view mode onto preview canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const bufs = buffersRef.current;
    if (!canvas || !bufs || !report) return;
    canvas.width = bufs.w;
    canvas.height = bufs.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (viewMode === 'heatmap') {
      const img = ctx.createImageData(bufs.w, bufs.h);
      img.data.set(report.heatmapRgba);
      ctx.putImageData(img, 0, 0);
    } else if (viewMode === 'split') {
      const splitX = Math.round((splitPct / 100) * bufs.w);
      const out = ctx.createImageData(bufs.w, bufs.h);
      const d = out.data;
      for (let y = 0; y < bufs.h; y++) {
        for (let x = 0; x < bufs.w; x++) {
          const p = (y * bufs.w + x) * 4;
          const src = x < splitX ? bufs.a : bufs.b;
          d[p] = src[p];
          d[p + 1] = src[p + 1];
          d[p + 2] = src[p + 2];
          d[p + 3] = src[p + 3];
        }
      }
      ctx.putImageData(out, 0, 0);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, bufs.h);
      ctx.stroke();
    } else {
      const alpha = onionOpacity / 100;
      const inv = 1 - alpha;
      const out = ctx.createImageData(bufs.w, bufs.h);
      const d = out.data;
      for (let i = 0; i < d.length; i += 4) {
        d[i] = Math.round(bufs.a[i] * inv + bufs.b[i] * alpha);
        d[i + 1] = Math.round(bufs.a[i + 1] * inv + bufs.b[i + 1] * alpha);
        d[i + 2] = Math.round(bufs.a[i + 2] * inv + bufs.b[i + 2] * alpha);
        d[i + 3] = 255;
      }
      ctx.putImageData(out, 0, 0);
    }
  }, [report, viewMode, splitPct, onionOpacity]);

  const handleDownloadDiffPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stator_image_diff_${viewMode}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      playUiSound('success');
      onToast('Downloaded visual diff report PNG');
    }, 'image/png');
  };

  const handleExportVisionStrip = () => {
    const bufs = buffersRef.current;
    if (!bufs || !report) return;

    const gap = 12;
    const headerH = 28;
    const footerH = 28;
    const pad = 12;
    const maxPanelW = 560;
    const scale = Math.min(1, maxPanelW / Math.max(1, bufs.w));
    const pw = Math.max(80, Math.round(bufs.w * scale));
    const ph = Math.max(60, Math.round(bufs.h * scale));

    const strip = document.createElement('canvas');
    strip.width = pad * 2 + pw * 3 + gap * 2;
    strip.height = headerH + ph + footerH + pad;
    const ctx = strip.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#101112';
    ctx.fillRect(0, 0, strip.width, strip.height);

    const panels: Array<{ label: string; data: Uint8ClampedArray }> = [
      { label: 'BEFORE', data: bufs.a },
      { label: 'AFTER', data: bufs.b },
      { label: 'DIFF HEATMAP', data: report.heatmapRgba },
    ];

    const tmp = document.createElement('canvas');
    tmp.width = bufs.w;
    tmp.height = bufs.h;
    const tmpCtx = tmp.getContext('2d');
    if (!tmpCtx) return;

    panels.forEach((panel, idx) => {
      const px = pad + idx * (pw + gap);
      const img = tmpCtx.createImageData(bufs.w, bufs.h);
      img.data.set(panel.data);
      tmpCtx.putImageData(img, 0, 0);

      ctx.fillStyle = '#E6E7EB';
      ctx.font = '600 11px "JetBrains Mono Variable", "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText(panel.label, px, headerH / 2 + 2);

      ctx.drawImage(tmp, 0, 0, bufs.w, bufs.h, px, headerH, pw, ph);
      ctx.strokeStyle = '#313338';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, headerH + 0.5, pw - 1, ph - 1);
    });

    ctx.fillStyle = '#9A9DA6';
    ctx.font = '500 11px "JetBrains Mono Variable", "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';
    const psnrText = report.psnrDb >= 99 ? 'Identical' : `${report.psnrDb} dB`;
    ctx.fillText(
      `PSNR ${psnrText}  |  MSE ${report.mse}  |  Changed ${report.diffPercent}%  |  Regions ${report.diffRegions.length}`,
      pad,
      headerH + ph + footerH / 2 + 4
    );

    strip.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vision-diff-strip.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      playUiSound('success');
      onToast('Exported vision-diff-strip.png');
    }, 'image/png');
  };

  const qaJsonText = useMemo(() => {
    if (!report) return '';
    return JSON.stringify(
      buildImageDiffQaJson(report, {
        before: fileA?.name,
        after: fileB?.name,
        tolerance,
      }),
      null,
      2
    );
  }, [report, fileA, fileB, tolerance]);

  return (
    <LabDropZone
      acceptKinds={['image']}
      expectedLabel="PNG, JPEG, WebP, or AVIF image"
      onFilesDrop={(files) => {
        if (files.length >= 2) {
          setFileA(files[0]);
          setFileB(files[1]);
          sharedMedia?.registerFiles([files[0], files[1]], false);
        } else if (files[0]) {
          if (!fileA) {
            setFileA(files[0]);
          } else {
            setFileB(files[0]);
          }
          sharedMedia?.registerFiles([files[0]], false);
        }
      }}
      onInvalidDrop={onToast}
      className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5"
    >
      <input
        ref={inputARef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setFileA(f);
            sharedMedia?.registerFiles([f], false);
            playUiSound('click');
          }
          e.target.value = '';
        }}
      />
      <input
        ref={inputBRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setFileB(f);
            sharedMedia?.registerFiles([f], false);
            playUiSound('click');
          }
          e.target.value = '';
        }}
      />

      {/* Left: Visual Diff Stage & QA Telemetry */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => inputARef.current?.click()}>
              <Upload className="w-3.5 h-3.5" />
              <span>{fileA ? `A: ${fileA.name.slice(0, 18)}` : 'Load Baseline (A)'}</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={() => inputBRef.current?.click()}>
              <Upload className="w-3.5 h-3.5" />
              <span>{fileB ? `B: ${fileB.name.slice(0, 18)}` : 'Load Candidate (B)'}</span>
            </Button>
            {fileA && fileB && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setFileA(fileB);
                  setFileB(fileA);
                  playUiSound('tick');
                }}
              >
                <ArrowLeftRight className="w-3.5 h-3.5" />
                <span>Swap</span>
              </Button>
            )}
          </div>
          <SegmentedControl
            layoutId="stator-img-diff-view"
            ariaLabel="Image diff view mode"
            size="xs"
            value={viewMode}
            onChange={setViewMode}
            options={[
              { value: 'heatmap', label: 'Heatmap' },
              { value: 'split', label: 'Split' },
              { value: 'onion', label: 'Onion-Skin' },
            ]}
          />
        </div>

        {report ? (
          <>
            <div className="rounded-xl bg-[#101112] border border-[var(--stator-border)] min-h-[360px] p-3 flex items-center justify-center overflow-hidden">
              <canvas
                ref={canvasRef}
                className="max-w-full max-h-[500px] object-contain rounded"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 border-t border-[var(--stator-border)]">
              <div>
                <div className="text-[10px] text-[var(--stator-fg-muted)]">
                  Changed Area
                </div>
                <div className="text-sm font-mono font-semibold tabular-nums text-[var(--stator-fg)]">
                  {report.diffPercent}%
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--stator-fg-muted)]">
                  PSNR Quality
                </div>
                <div className="text-sm font-mono font-semibold tabular-nums text-[var(--stator-fg)]">
                  {report.psnrDb >= 99 ? 'Identical' : `${report.psnrDb} dB`}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--stator-fg-muted)]">
                  Changed Pixels
                </div>
                <div className="text-sm font-mono font-semibold tabular-nums text-[var(--stator-fg)]">
                  {report.changedPixels.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-[var(--stator-fg-muted)]">
                  Max Delta
                </div>
                <div className="text-sm font-mono font-semibold tabular-nums text-[var(--stator-fg)]">
                  {report.maxDelta} / 441
                </div>
              </div>
            </div>

            {report.diffRegions.length > 0 && (
              <div className="pt-2 border-t border-[var(--stator-border)] space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono text-[var(--stator-fg-muted)]">
                  <span>Changed Regions ({report.diffRegions.length})</span>
                  <span>MSE {report.mse}</span>
                </div>
                <div className="max-h-24 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {report.diffRegions.slice(0, 6).map((reg, idx) => (
                    <div
                      key={`${reg.x}-${reg.y}-${idx}`}
                      className="px-2 py-1 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] flex items-center justify-between text-[10px] font-mono tabular-nums text-[var(--stator-fg)]"
                    >
                      <span>{reg.x},{reg.y} ({reg.w}x{reg.h})</span>
                      <span className="text-[var(--stator-fg-muted)]">{reg.changedPct}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="rounded-xl border border-dashed border-[var(--stator-border-control)] py-16 text-center space-y-2">
            <Diff className="w-7 h-7 mx-auto text-[var(--stator-fg-muted)]" />
            <p className="text-sm font-medium text-[var(--stator-fg)]">
              Load Baseline (A) and Candidate (B) images for pixel-by-pixel visual QA
            </p>
            <p className="text-xs text-[var(--stator-fg-muted)]">
              Detect UI regressions, compression artifacts, and subtle color shifts with Heatmap, Split, and Onion-Skin overlays.
            </p>
          </div>
        )}
      </div>

      {/* Right: Diff Threshold & Export Inspector */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <PrecisionSlider
            label="Delta Tolerance"
            value={tolerance}
            min={0}
            max={60}
            step={1}
            onChange={setTolerance}
          />

          {viewMode === 'heatmap' && (
            <>
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--stator-fg-muted)]">Diff Highlight Color</span>
                <input
                  type="color"
                  value={highlightHex}
                  onChange={(e) => setHighlightHex(e.target.value)}
                  className="w-7 h-6 cursor-pointer bg-transparent border-0"
                />
              </div>
              <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
                <span>Dim unchanged monochrome pixels</span>
                <ToggleSwitch
                  checked={dimUnchanged}
                  onChange={setDimUnchanged}
                  ariaLabel="Dim unchanged monochrome pixels"
                />
              </div>
            </>
          )}

          {viewMode === 'split' && (
            <PrecisionSlider
              label="Split Curtain Position"
              value={splitPct}
              min={5}
              max={95}
              step={1}
              unit="%"
              onChange={setSplitPct}
            />
          )}

          {viewMode === 'onion' && (
            <PrecisionSlider
              label="Candidate B Opacity"
              value={onionOpacity}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={setOnionOpacity}
            />
          )}
        </div>

        <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
          <Button
            variant="primary"
            disabled={!report}
            onClick={handleDownloadDiffPng}
            className="w-full"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Diff Snapshot PNG</span>
          </Button>
          {report ? (
            <CopyFeedbackButton
              textToCopy={qaJsonText}
              label="Copy QA JSON"
              copiedLabel="Copied QA JSON"
              onCopied={() => onToast('Copied visual QA JSON report')}
              size="sm"
              className="w-full"
            />
          ) : (
            <Button variant="secondary" size="sm" disabled className="w-full">
              <span>Copy QA JSON</span>
            </Button>
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={!report}
            onClick={handleExportVisionStrip}
            className="w-full"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Export Vision Diff Strip</span>
          </Button>
        </div>
      </div>
    </LabDropZone>
  );
};
