import React, { useEffect, useMemo, useRef, useState } from 'react';
import { LabDropZone } from '../ui/LabDropZone.tsx';
import {
  Upload,
  Download,
  RotateCcw,
  SplitSquareHorizontal,
  FileCode2,
  Send,
  Sliders,
  X,
} from 'lucide-react';
import {
  applyColorGradeToRgba,
  buildMonotonicCurveLut,
  ColorGradeConfig,
  computeRgbHistogram,
  createDefaultColorGradeConfig,
  CubeLut3D,
  CurveChannel,
  FILM_LOOK_PRESETS,
  parseCubeLut,
  RgbHistogramData,
  serializeGradeToCubeLut,
} from '../../utils/colorGradeEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import {
  Button,
  PrecisionSlider,
  SegmentedControl,
  TwoStepConfirmButton,
} from '../ui/Primitives.tsx';

export interface ColorGradeTabProps {
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
  onShowUndoToast?: (message: string, onUndo: () => void, undoLabel?: string) => void;
}

const CHANNEL_COLORS: Record<CurveChannel, string> = {
  master: '#F5F5F7',
  r: '#EF4444',
  g: '#22C55E',
  b: '#3B82F6',
};

export const ColorGradeTab: React.FC<ColorGradeTabProps> = ({
  onOpenFileInStudio,
  onToast,
  onShowUndoToast,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [fullDims, setFullDims] = useState<{ w: number; h: number } | null>(null);
  const [previewDims, setPreviewDims] = useState<{ w: number; h: number } | null>(null);

  const [config, setConfig] = useState<ColorGradeConfig>(() => createDefaultColorGradeConfig());
  const [activePresetId, setActivePresetId] = useState<string>('neutral');
  const [activeCurveChannel, setActiveCurveChannel] = useState<CurveChannel>('master');
  const [customLut, setCustomLut] = useState<CubeLut3D | null>(null);
  const [compareBefore, setCompareBefore] = useState(false);
  const [exportFormat, setExportFormat] = useState<'PNG' | 'WEBP'>('PNG');
  const [exporting, setExporting] = useState(false);

  const previewSrcRef = useRef<Uint8ClampedArray | null>(null);
  const fullBitmapRef = useRef<ImageBitmap | null>(null);
  const stageCanvasRef = useRef<HTMLCanvasElement>(null);
  const histCanvasRef = useRef<HTMLCanvasElement>(null);
  const curveCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lutInputRef = useRef<HTMLInputElement>(null);
  const draggingPtIdxRef = useRef<number | null>(null);

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['image'], excludeSvg: true },
    (file) => {
      void loadImage(file, true);
    }
  );

  const loadImage = async (file: File, fromTray = false) => {
    try {
      const bmp = await createImageBitmap(file);
      fullBitmapRef.current?.close();
      fullBitmapRef.current = bmp;
      setSourceFile(file);
      setFullDims({ w: bmp.width, h: bmp.height });

      const maxEdge = 900;
      const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
      const pw = Math.max(64, Math.round(bmp.width * scale));
      const ph = Math.max(64, Math.round(bmp.height * scale));
      const off = document.createElement('canvas');
      off.width = pw;
      off.height = ph;
      const ctx = off.getContext('2d');
      if (ctx) {
        ctx.drawImage(bmp, 0, 0, pw, ph);
        previewSrcRef.current = new Uint8ClampedArray(ctx.getImageData(0, 0, pw, ph).data);
        setPreviewDims({ w: pw, h: ph });
      }
      if (!fromTray) {
        registerLocalFile(file);
        playUiSound('click');
      }
    } catch {
      onToast('Could not decode image for color grading.');
    }
  };

  useEffect(() => {
    return () => {
      fullBitmapRef.current?.close();
    };
  }, []);

  // Render graded preview + live RGB/Luminance histogram
  useEffect(() => {
    const src = previewSrcRef.current;
    const canvas = stageCanvasRef.current;
    if (!src || !canvas || !previewDims) return;

    const rgba = compareBefore ? src : applyColorGradeToRgba(src, config, customLut);
    if (canvas.width !== previewDims.w || canvas.height !== previewDims.h) {
      canvas.width = previewDims.w;
      canvas.height = previewDims.h;
    }
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const imgData = ctx.createImageData(previewDims.w, previewDims.h);
      imgData.data.set(rgba);
      ctx.putImageData(imgData, 0, 0);
    }

    const hist = computeRgbHistogram(rgba);
    drawHistogramCanvas(histCanvasRef.current, hist);
  }, [config, customLut, compareBefore, previewDims]);

  const activeCurveLut = useMemo(
    () => buildMonotonicCurveLut(config.curves[activeCurveChannel]),
    [config.curves, activeCurveChannel]
  );

  // Render interactive Tone Curve spline canvas
  useEffect(() => {
    const canvas = curveCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = '#121316';
    ctx.fillRect(0, 0, w, h);

    // 4x4 photographic grid
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) {
      const gx = (w / 4) * i;
      const gy = (h / 4) * i;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }

    // Identity diagonal
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(w, 0);
    ctx.stroke();
    ctx.setLineDash([]);

    // Monotonic spline LUT line
    ctx.strokeStyle = CHANNEL_COLORS[activeCurveChannel];
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * w;
      const y = h - (activeCurveLut[i] / 255) * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Draggable control points
    const pts = config.curves[activeCurveChannel];
    for (const pt of pts) {
      const cx = pt.x * w;
      const cy = (1 - pt.y) * h;
      ctx.fillStyle = '#121316';
      ctx.strokeStyle = CHANNEL_COLORS[activeCurveChannel];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }, [activeCurveLut, activeCurveChannel, config.curves]);

  const getCurvePointerCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / Math.max(1, rect.height))),
    };
  };

  const handleCurvePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const { x, y } = getCurvePointerCoords(e);
    const pts = config.curves[activeCurveChannel];
    let nearestIdx = -1;
    let nearestDist = 0.085;
    pts.forEach((p, i) => {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < nearestDist) {
        nearestDist = d;
        nearestIdx = i;
      }
    });

    if (nearestIdx !== -1) {
      draggingPtIdxRef.current = nearestIdx;
      return;
    }

    // Insert new control point cleanly sorted
    if (pts.length < 8) {
      const nextPts = [...pts, { x, y }].sort((a, b) => a.x - b.x);
      const insertedIdx = nextPts.findIndex((p) => p.x === x && p.y === y);
      draggingPtIdxRef.current = insertedIdx;
      setActivePresetId('custom');
      setConfig((prev) => ({
        ...prev,
        curves: { ...prev.curves, [activeCurveChannel]: nextPts },
      }));
    }
  };

  const handleCurvePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const idx = draggingPtIdxRef.current;
    if (idx === null) return;
    const { x, y } = getCurvePointerCoords(e);
    setActivePresetId('custom');
    setConfig((prev) => {
      const pts = [...prev.curves[activeCurveChannel]];
      if (!pts[idx]) return prev;
      const isFirst = idx === 0;
      const isLast = idx === pts.length - 1;
      const minX = isFirst ? 0 : pts[idx - 1].x + 0.03;
      const maxX = isLast ? 1 : pts[idx + 1].x - 0.03;
      pts[idx] = {
        x: isFirst ? 0 : isLast ? 1 : Math.max(minX, Math.min(maxX, x)),
        y,
      };
      return {
        ...prev,
        curves: { ...prev.curves, [activeCurveChannel]: pts },
      };
    });
  };

  const handleCurvePointerUp = () => {
    draggingPtIdxRef.current = null;
  };

  const handleCurveDoubleClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    const y = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / Math.max(1, rect.height)));
    const pts = config.curves[activeCurveChannel];
    const hitIdx = pts.findIndex((p, i) => i > 0 && i < pts.length - 1 && Math.hypot(p.x - x, p.y - y) < 0.09);
    if (hitIdx !== -1) {
      setConfig((prev) => ({
        ...prev,
        curves: {
          ...prev.curves,
          [activeCurveChannel]: prev.curves[activeCurveChannel].filter((_, i) => i !== hitIdx),
        },
      }));
      playUiSound('tick');
    } else {
      setConfig((prev) => ({
        ...prev,
        curves: {
          ...prev.curves,
          [activeCurveChannel]: [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
          ],
        },
      }));
      playUiSound('tick');
    }
  };

  const applyPreset = (presetId: string) => {
    const found = FILM_LOOK_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    const base = createDefaultColorGradeConfig();
    setActivePresetId(presetId);
    setConfig({
      ...base,
      ...found.config,
      splitTone: { ...base.splitTone, ...(found.config.splitTone || {}) },
      curves: { ...base.curves, ...(found.config.curves || {}) },
    });
    playUiSound('tick');
  };

  const handleLoadCubeLut = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseCubeLut(text);
      setCustomLut(parsed);
      playUiSound('success');
      onToast(`Loaded 3D LUT "${parsed.title}" (${parsed.size}³)`);
    } catch (err: any) {
      onToast(err?.message || 'Invalid .cube LUT file.');
    }
  };

  const handleExportCubeLut = () => {
    const cubeText = serializeGradeToCubeLut(config, `Stator_${activePresetId}`, 17, customLut);
    const blob = new Blob([cubeText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stator_${activePresetId}_17.cube`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    playUiSound('success');
    onToast('Exported 17³ Adobe .cube 3D LUT');
  };

  const renderFullResolutionBlob = async (): Promise<{ blob: Blob; filename: string } | null> => {
    const bmp = fullBitmapRef.current;
    if (!bmp || !fullDims || !sourceFile) return null;
    const canvas = document.createElement('canvas');
    canvas.width = fullDims.w;
    canvas.height = fullDims.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0);
    const imgData = ctx.getImageData(0, 0, fullDims.w, fullDims.h);
    const graded = applyColorGradeToRgba(imgData.data, config, customLut);
    imgData.data.set(graded);
    ctx.putImageData(imgData, 0, 0);

    const mime = exportFormat === 'WEBP' ? 'image/webp' : 'image/png';
    const ext = exportFormat === 'WEBP' ? 'webp' : 'png';
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, 0.94));
    if (!blob) return null;
    const stem = sourceFile.name.replace(/\.[^/.]+$/, '') || 'graded';
    return { blob, filename: `${stem}_graded.${ext}` };
  };

  const handleExportImage = async () => {
    setExporting(true);
    try {
      const res = await renderFullResolutionBlob();
      if (!res) return;
      const url = URL.createObjectURL(res.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      playUiSound('success');
      onToast(`Exported ${res.filename}`);
    } finally {
      setExporting(false);
    }
  };

  const handleSendToStudio = async () => {
    setExporting(true);
    try {
      const res = await renderFullResolutionBlob();
      if (!res) return;
      const outFile = new File([res.blob], res.filename, { type: res.blob.type });
      registerLocalFile(outFile);
      onOpenFileInStudio?.(outFile);
      playUiSound('success');
      onToast(`Sent ${res.filename} to Core Studio`);
    } finally {
      setExporting(false);
    }
  };

  return (
    <LabDropZone
      acceptKinds={['image']}
      expectedLabel="PNG, JPEG, WebP, or AVIF image"
      onFilesDrop={(files) => {
        if (files[0]) void loadImage(files[0]);
      }}
      onInvalidDrop={onToast}
      className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void loadImage(f);
          e.target.value = '';
        }}
      />
      <input
        ref={lutInputRef}
        type="file"
        accept=".cube,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleLoadCubeLut(f);
          e.target.value = '';
        }}
      />

      {/* Left: Darkroom Stage + Film Look Strip */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
              <Upload className="w-3.5 h-3.5" />
              <span>{sourceFile ? 'Open Image' : 'Load Photo'}</span>
            </Button>
            <Button
              variant={compareBefore ? 'primary' : 'secondary'}
              size="sm"
              disabled={!sourceFile}
              onClick={() => setCompareBefore((v) => !v)}
            >
              <SplitSquareHorizontal className="w-3.5 h-3.5" />
              <span>{compareBefore ? 'Viewing Original' : 'Before / After'}</span>
            </Button>
          </div>
          <TwoStepConfirmButton
            defaultLabel="Reset Grade"
            confirmLabel="Confirm Reset"
            size="sm"
            icon={<RotateCcw className="w-3.5 h-3.5" />}
            onConfirm={() => {
              const prevConfig: ColorGradeConfig = {
                ...config,
                splitTone: { ...config.splitTone },
                curves: {
                  master: config.curves.master.map((p) => ({ ...p })),
                  r: config.curves.r.map((p) => ({ ...p })),
                  g: config.curves.g.map((p) => ({ ...p })),
                  b: config.curves.b.map((p) => ({ ...p })),
                },
              };
              const prevPresetId = activePresetId;
              const prevLut = customLut;
              applyPreset('neutral');
              setCustomLut(null);
              onShowUndoToast?.('Reset color grade and tone curves', () => {
                setConfig(prevConfig);
                setActivePresetId(prevPresetId);
                setCustomLut(prevLut);
                playUiSound('tick');
              });
            }}
          />
        </div>

        {sourceFile && previewDims ? (
          <div className="rounded-xl bg-[#101112] border border-[var(--stator-border)] min-h-[380px] p-3 flex items-center justify-center overflow-hidden">
            <canvas
              ref={stageCanvasRef}
              className="max-w-full max-h-[520px] object-contain rounded"
            />
          </div>
        ) : (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="rounded-xl border border-dashed border-[var(--stator-border-control)] bg-[var(--stator-surface-2)]/40 py-20 text-center space-y-2.5 cursor-pointer hover:border-[var(--stator-fg)]/40 transition-colors"
          >
            <Sliders className="w-7 h-7 mx-auto text-[var(--stator-fg-muted)]" />
            <p className="text-sm font-medium text-[var(--stator-fg)]">
              Open a photo for 100% local Pro Color Grading
            </p>
            <p className="text-xs text-[var(--stator-fg-muted)]">
              Interactive RGB tone curves, live luminance histogram, split-toning, film looks, and Adobe .cube 3D LUT support.
            </p>
          </div>
        )}

        {/* Cinematic Film Look Presets */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Film Look Presets
            </span>
            {fullDims && sourceFile && (
              <span className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                {sourceFile.name} · {fullDims.w}×{fullDims.h}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {FILM_LOOK_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.id)}
                className={`px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  activePresetId === preset.id
                    ? 'bg-[var(--stator-surface-2)] border-[var(--stator-fg)] text-[var(--stator-fg)]'
                    : 'bg-[var(--stator-surface)] border-[var(--stator-border)] hover:border-[var(--stator-border-strong)] text-[var(--stator-fg-muted)]'
                }`}
              >
                <div className="text-xs font-medium text-[var(--stator-fg)] truncate">{preset.name}</div>
                <div className="text-[10px] text-[var(--stator-fg-muted)] truncate">{preset.subtitle}</div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right: Live Histogram, Tone Curve Spline, Tonal & Split-Tone Inspector */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col gap-4 max-h-[820px] overflow-y-auto">
        {/* Live RGB + Luminance Histogram */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium text-[var(--stator-fg-muted)]">Live RGB Histogram</span>
            <span className="font-mono text-[10px] text-[var(--stator-fg-muted)]">R · G · B · Luma</span>
          </div>
          <canvas
            ref={histCanvasRef}
            width={300}
            height={78}
            className="w-full h-[78px] rounded-lg border border-[var(--stator-border)] bg-[#121316]"
          />
        </div>

        {/* Interactive Tone Curve Spline */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Tone Curve
            </span>
            <SegmentedControl
              layoutId="stator-curve-channel"
              ariaLabel="Tone curve channel"
              size="xs"
              value={activeCurveChannel}
              onChange={setActiveCurveChannel}
              options={[
                { value: 'master', label: 'RGB' },
                { value: 'r', label: 'R' },
                { value: 'g', label: 'G' },
                { value: 'b', label: 'B' },
              ]}
            />
          </div>
          <canvas
            ref={curveCanvasRef}
            width={300}
            height={160}
            onPointerDown={handleCurvePointerDown}
            onPointerMove={handleCurvePointerMove}
            onPointerUp={handleCurvePointerUp}
            onDoubleClick={handleCurveDoubleClick}
            className="w-full h-[160px] rounded-lg border border-[var(--stator-border)] cursor-crosshair touch-none"
          />
          <p className="text-[10px] text-[var(--stator-fg-muted)]">
            Click to add point, drag to sculpt curve, double-click point to remove or empty area to reset.
          </p>
        </div>

        {/* Basic Tonal Sliders */}
        <div className="space-y-2.5 pt-2 border-t border-[var(--stator-border)]">
          <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">Light &amp; Color</span>
          <PrecisionSlider
            label="Exposure"
            value={config.exposure}
            min={-2}
            max={2}
            step={0.05}
            unit="EV"
            onChange={(exposure) => {
              setActivePresetId('custom');
              setConfig((c) => ({ ...c, exposure }));
            }}
          />
          <PrecisionSlider
            label="Contrast"
            value={config.contrast}
            min={-100}
            max={100}
            step={1}
            onChange={(contrast) => {
              setActivePresetId('custom');
              setConfig((c) => ({ ...c, contrast }));
            }}
          />
          <PrecisionSlider
            label="Highlights"
            value={config.highlights}
            min={-100}
            max={100}
            step={1}
            onChange={(highlights) => {
              setActivePresetId('custom');
              setConfig((c) => ({ ...c, highlights }));
            }}
          />
          <PrecisionSlider
            label="Shadows"
            value={config.shadows}
            min={-100}
            max={100}
            step={1}
            onChange={(shadows) => {
              setActivePresetId('custom');
              setConfig((c) => ({ ...c, shadows }));
            }}
          />
          <PrecisionSlider
            label="Temperature"
            value={config.temperature}
            min={-100}
            max={100}
            step={1}
            onChange={(temperature) => {
              setActivePresetId('custom');
              setConfig((c) => ({ ...c, temperature }));
            }}
          />
          <PrecisionSlider
            label="Tint"
            value={config.tint}
            min={-100}
            max={100}
            step={1}
            onChange={(tint) => {
              setActivePresetId('custom');
              setConfig((c) => ({ ...c, tint }));
            }}
          />
          <PrecisionSlider
            label="Vibrance"
            value={config.vibrance}
            min={-100}
            max={100}
            step={1}
            onChange={(vibrance) => {
              setActivePresetId('custom');
              setConfig((c) => ({ ...c, vibrance }));
            }}
          />
          <PrecisionSlider
            label="Saturation"
            value={config.saturation}
            min={-100}
            max={100}
            step={1}
            onChange={(saturation) => {
              setActivePresetId('custom');
              setConfig((c) => ({ ...c, saturation }));
            }}
          />
        </div>

        {/* Split Toning */}
        <div className="space-y-2.5 pt-2 border-t border-[var(--stator-border)]">
          <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">Split Toning</span>
          <PrecisionSlider
            label="Shadow Hue"
            value={config.splitTone.shadowHue}
            min={0}
            max={360}
            step={1}
            unit="°"
            onChange={(shadowHue) =>
              setConfig((c) => ({ ...c, splitTone: { ...c.splitTone, shadowHue } }))
            }
          />
          <PrecisionSlider
            label="Shadow Tint"
            value={config.splitTone.shadowSat}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(shadowSat) =>
              setConfig((c) => ({ ...c, splitTone: { ...c.splitTone, shadowSat } }))
            }
          />
          <PrecisionSlider
            label="Highlight Hue"
            value={config.splitTone.highlightHue}
            min={0}
            max={360}
            step={1}
            unit="°"
            onChange={(highlightHue) =>
              setConfig((c) => ({ ...c, splitTone: { ...c.splitTone, highlightHue } }))
            }
          />
          <PrecisionSlider
            label="Highlight Tint"
            value={config.splitTone.highlightSat}
            min={0}
            max={100}
            step={1}
            unit="%"
            onChange={(highlightSat) =>
              setConfig((c) => ({ ...c, splitTone: { ...c.splitTone, highlightSat } }))
            }
          />
        </div>

        {/* .cube 3D LUT Import / Export */}
        <div className="space-y-2 pt-2 border-t border-[var(--stator-border)]">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
              3D .cube LUT
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => lutInputRef.current?.click()}
                className="text-[11px] font-medium text-[var(--stator-fg)] hover:underline cursor-pointer"
              >
                Import .cube
              </button>
              <span className="text-[var(--stator-fg-muted)]">·</span>
              <button
                type="button"
                onClick={handleExportCubeLut}
                className="text-[11px] font-medium text-[var(--stator-fg)] hover:underline cursor-pointer inline-flex items-center gap-1"
              >
                <FileCode2 className="w-3 h-3" />
                Export .cube
              </button>
            </div>
          </div>
          {customLut && (
            <div className="space-y-2 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] p-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono truncate text-[var(--stator-fg)]">
                  {customLut.title} ({customLut.size}³)
                </span>
                <button
                  type="button"
                  onClick={() => setCustomLut(null)}
                  className="text-[var(--stator-fg-muted)] hover:text-red-500 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <PrecisionSlider
                label="LUT Intensity"
                value={config.lutStrength}
                min={0}
                max={100}
                step={1}
                unit="%"
                onChange={(lutStrength) => setConfig((c) => ({ ...c, lutStrength }))}
              />
            </div>
          )}
        </div>

        {/* Export Actions */}
        <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
          <SegmentedControl
            layoutId="stator-grade-fmt"
            ariaLabel="Graded image export format"
            size="xs"
            fullWidth
            value={exportFormat}
            onChange={setExportFormat}
            options={[
              { value: 'PNG', label: 'PNG Lossless' },
              { value: 'WEBP', label: 'WebP High' },
            ]}
          />
          <Button
            variant="primary"
            disabled={!sourceFile || exporting}
            onClick={() => void handleExportImage()}
            className="w-full"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{exporting ? 'Rendering Full-Res…' : `Export Graded ${exportFormat}`}</span>
          </Button>
          {onOpenFileInStudio && (
            <Button
              variant="secondary"
              size="sm"
              disabled={!sourceFile || exporting}
              onClick={() => void handleSendToStudio()}
              className="w-full"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send to Core Studio</span>
            </Button>
          )}
        </div>
      </div>
    </LabDropZone>
  );
};

function drawHistogramCanvas(canvas: HTMLCanvasElement | null, hist: RgbHistogramData) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#121316';
  ctx.fillRect(0, 0, w, h);

  const drawChannel = (bins: Uint32Array, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (let i = 0; i < 256; i++) {
      const x = (i / 255) * w;
      const norm = Math.min(1, bins[i] / Math.max(1, hist.maxBin));
      ctx.lineTo(x, h - norm * (h - 4));
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
  };

  ctx.globalCompositeOperation = 'screen';
  drawChannel(hist.r, 'rgba(239, 68, 68, 0.55)');
  drawChannel(hist.g, 'rgba(34, 197, 94, 0.55)');
  drawChannel(hist.b, 'rgba(59, 130, 246, 0.55)');
  ctx.globalCompositeOperation = 'source-over';

  ctx.strokeStyle = 'rgba(245, 245, 247, 0.65)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < 256; i++) {
    const x = (i / 255) * w;
    const norm = Math.min(1, hist.luma[i] / Math.max(1, hist.maxBin));
    const y = h - norm * (h - 4);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
}
