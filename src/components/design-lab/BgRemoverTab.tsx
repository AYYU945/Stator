import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  Download,
  Eraser,
  Paintbrush,
  RotateCcw,
  Undo2,
  ArrowUpRight,
  SplitSquareHorizontal,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Info,
} from 'lucide-react';
import {
  applyMaskBrushStroke,
  BgFillType,
  BgRemoverMode,
  buildCutoutImageData,
  computeBackgroundRemovalMask,
  renderBgRemovedComposite,
} from '../../utils/bgRemoverEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl, ToggleSwitch } from '../ui/Primitives.tsx';

export interface BgRemoverTabProps {
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

export const BgRemoverTab: React.FC<BgRemoverTabProps> = ({
  onOpenFileInStudio,
  onToast,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceDims, setSourceDims] = useState<{ w: number; h: number } | null>(null);
  const [mode, setMode] = useState<BgRemoverMode>('smart-matting');
  const [sensitivity, setSensitivity] = useState(36);
  const [edgeSoftness, setEdgeSoftness] = useState(1);
  const [despillStrength, setDespillStrength] = useState(40);
  const [edgeProtect, setEdgeProtect] = useState(55);
  const [removeInteriorHoles, setRemoveInteriorHoles] = useState(false);
  const [useManualChroma, setUseManualChroma] = useState(false);
  const [chromaColor, setChromaColor] = useState('#FFFFFF');

  const [brushMode, setBrushMode] = useState<'none' | 'erase' | 'restore'>('none');
  const [brushSize, setBrushSize] = useState(22);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [foregroundPct, setForegroundPct] = useState<number>(0);
  const [lowEdgeContrast, setLowEdgeContrast] = useState(false);
  const [boundaryContrastScore, setBoundaryContrastScore] = useState<number>(100);
  const [quickStripOpen, setQuickStripOpen] = useState(true);
  const [undoDepth, setUndoDepth] = useState(0);

  const [fillType, setFillType] = useState<BgFillType>('transparent');
  const [solidColor, setSolidColor] = useState('#F4F3F0');
  const [gradientStart, setGradientStart] = useState('#191A1D');
  const [gradientEnd, setGradientEnd] = useState('#42454E');
  const [gradientAngle, setGradientAngle] = useState(135);
  const [bgImageBitmap, setBgImageBitmap] = useState<ImageBitmap | null>(null);
  const [exportFormat, setExportFormat] = useState<'PNG' | 'WEBP'>('PNG');

  const sourceRgbaRef = useRef<Uint8ClampedArray | null>(null);
  const alphaMaskRef = useRef<Uint8ClampedArray | null>(null);
  const bgRgbRef = useRef<[number, number, number]>([255, 255, 255]);
  const undoStackRef = useRef<Uint8ClampedArray[]>([]);
  const isDrawingRef = useRef(false);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bgImgInputRef = useRef<HTMLInputElement>(null);

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['image'], excludeSvg: true },
    (file) => {
      void loadSourceImage(file, true);
    }
  );

  const redrawCanvas = () => {
    const canvas = previewCanvasRef.current;
    const srcRgba = sourceRgbaRef.current;
    const mask = alphaMaskRef.current;
    if (!canvas || !srcRgba || !mask || !sourceDims) return;

    if (compareOriginal) {
      canvas.width = sourceDims.w;
      canvas.height = sourceDims.h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const data = ctx.createImageData(sourceDims.w, sourceDims.h);
      data.data.set(srcRgba);
      ctx.putImageData(data, 0, 0);
      return;
    }

    const cutout = buildCutoutImageData(
      srcRgba,
      mask,
      bgRgbRef.current,
      despillStrength,
      sourceDims.w,
      sourceDims.h
    );
    renderBgRemovedComposite(canvas, cutout, sourceDims.w, sourceDims.h, {
      fillType,
      solidColor,
      gradientStart,
      gradientEnd,
      gradientAngle,
      bgImage: bgImageBitmap,
    });
  };

  const runAutoMask = () => {
    const srcRgba = sourceRgbaRef.current;
    if (!srcRgba || !sourceDims) return;
    const res = computeBackgroundRemovalMask(srcRgba, sourceDims.w, sourceDims.h, {
      mode,
      sensitivity,
      edgeSoftness,
      despillStrength,
      edgeProtect,
      removeInteriorHoles,
      chromaColor: useManualChroma ? chromaColor : undefined,
    });
    alphaMaskRef.current = res.alphaMask;
    bgRgbRef.current = res.bgRgb;
    undoStackRef.current = [];
    setUndoDepth(0);
    setForegroundPct(Math.round(res.foregroundRatio * 100));
    setLowEdgeContrast(res.lowEdgeContrast);
    setBoundaryContrastScore(res.boundaryContrastScore);
    redrawCanvas();
  };

  const loadSourceImage = async (file: File, fromTray = false) => {
    try {
      if (!fromTray) registerLocalFile(file);
      const bmp = await createImageBitmap(file);
      // Cap interactive working buffer to 1600px max dimension for smooth real-time brush + matting
      const maxEdge = 1600;
      const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
      const w = Math.max(8, Math.round(bmp.width * scale));
      const h = Math.max(8, Math.round(bmp.height * scale));

      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const ctx = off.getContext('2d');
      if (!ctx) {
        bmp.close();
        return;
      }
      ctx.drawImage(bmp, 0, 0, w, h);
      bmp.close();

      sourceRgbaRef.current = ctx.getImageData(0, 0, w, h).data;
      setSourceFile(file);
      setSourceDims({ w, h });
      setCompareOriginal(false);
      playUiSound('click');
    } catch {
      onToast('Could not decode image for background removal.');
    }
  };

  // Re-run auto matting when source or matting sliders change
  useEffect(() => {
    if (!sourceDims || !sourceRgbaRef.current) return;
    runAutoMask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    sourceDims,
    mode,
    sensitivity,
    edgeSoftness,
    edgeProtect,
    removeInteriorHoles,
    useManualChroma,
    chromaColor,
  ]);

  // Re-render composite when fill / despill / compare changes (preserves manual brush strokes!)
  useEffect(() => {
    redrawCanvas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fillType, solidColor, gradientStart, gradientEnd, gradientAngle, bgImageBitmap, despillStrength, compareOriginal]);

  const applyPointerBrush = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (brushMode === 'none' || !alphaMaskRef.current || !sourceDims) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const cx = ((e.clientX - rect.left) / rect.width) * sourceDims.w;
    const cy = ((e.clientY - rect.top) / rect.height) * sourceDims.h;
    const scaledRadius = brushSize * (sourceDims.w / rect.width);

    applyMaskBrushStroke(
      alphaMaskRef.current,
      sourceDims.w,
      sourceDims.h,
      cx,
      cy,
      scaledRadius,
      brushMode
    );
    redrawCanvas();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (brushMode === 'none' || !alphaMaskRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    undoStackRef.current.push(new Uint8ClampedArray(alphaMaskRef.current));
    if (undoStackRef.current.length > 15) undoStackRef.current.shift();
    setUndoDepth(undoStackRef.current.length);
    isDrawingRef.current = true;
    applyPointerBrush(e);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    applyPointerBrush(e);
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
  };

  const handleUndoBrush = () => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    alphaMaskRef.current = prev;
    setUndoDepth(undoStackRef.current.length);
    playUiSound('tick');
    redrawCanvas();
  };

  const exportCutoutBlob = async (): Promise<{ blob: Blob; filename: string } | null> => {
    const canvas = previewCanvasRef.current;
    if (!canvas || !sourceFile) return null;
    if (compareOriginal) {
      setCompareOriginal(false);
    }
    const mime = exportFormat === 'WEBP' ? 'image/webp' : 'image/png';
    const ext = exportFormat === 'WEBP' ? 'webp' : 'png';
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, 0.94));
    if (!blob) return null;
    const stem = sourceFile.name.replace(/\.[^/.]+$/, '') || 'cutout';
    return { blob, filename: `${stem}_cutout.${ext}` };
  };

  const handleDownload = async () => {
    const res = await exportCutoutBlob();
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

  const handleSendToStudio = async () => {
    if (!onOpenFileInStudio) return;
    const res = await exportCutoutBlob();
    if (!res) return;
    const file = new File([res.blob], res.filename, { type: res.blob.type });
    onOpenFileInStudio(file);
    onToast(`Opened ${res.filename} in Studio`);
  };

  return (
    <div className="space-y-3">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void loadSourceImage(f);
          e.target.value = '';
        }}
      />
      <input
        ref={bgImgInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            try {
              const bmp = await createImageBitmap(f);
              setBgImageBitmap((prev) => {
                prev?.close();
                return bmp;
              });
              setFillType('image');
            } catch {
              onToast('Could not load replacement background image.');
            }
          }
          e.target.value = '';
        }}
      />

      {/* Sticky Collapsible Quick-Tune Strip: keeps Tolerance, Edge Seal, Feather, Despill & Brush Size above the canvas */}
      <div className="sticky top-0 z-10 rounded-lg bg-[var(--stator-surface)] border border-[var(--stator-border)] px-3.5 py-2.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setQuickStripOpen((v) => !v)}
            aria-expanded={quickStripOpen}
            className="inline-flex items-center gap-2 text-xs font-medium text-[var(--stator-fg)] cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
            <span>Matting &amp; Brush Controls</span>
            {quickStripOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
            )}
          </button>

          <div className="flex items-center gap-2 text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
            {!quickStripOpen && (
              <span className="hidden sm:inline">
                Tol {sensitivity}% · Seal {edgeProtect}% · Feather {edgeSoftness}px · Despill {despillStrength}% · Brush {brushSize}px
              </span>
            )}
            {sourceFile && (
              <button
                type="button"
                onClick={runAutoMask}
                className="h-6 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {quickStripOpen && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-2.5 mt-2 border-t border-[var(--stator-border)]">
            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Tolerance</span>
                <span className="text-[var(--stator-fg)]">{sensitivity}%</span>
              </div>
              <PrecisionSlider
                aria-label="Tolerance"
                min={5}
                max={95}
                step={1}
                value={sensitivity}
                defaultValueForReset={36}
                onChange={setSensitivity}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Edge Seal</span>
                <span className="text-[var(--stator-fg)]">{mode === 'smart-matting' ? `${edgeProtect}%` : 'Off'}</span>
              </div>
              <PrecisionSlider
                aria-label="Edge Seal"
                min={0}
                max={100}
                step={5}
                value={edgeProtect}
                disabled={mode !== 'smart-matting'}
                defaultValueForReset={55}
                onChange={setEdgeProtect}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Feather</span>
                <span className="text-[var(--stator-fg)]">{edgeSoftness}px</span>
              </div>
              <PrecisionSlider
                aria-label="Feather"
                min={0}
                max={8}
                step={1}
                value={edgeSoftness}
                defaultValueForReset={1}
                onChange={setEdgeSoftness}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Despill</span>
                <span className="text-[var(--stator-fg)]">{despillStrength}%</span>
              </div>
              <PrecisionSlider
                aria-label="Despill"
                min={0}
                max={100}
                step={5}
                value={despillStrength}
                defaultValueForReset={40}
                onChange={setDespillStrength}
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Brush Size</span>
                <span className="text-[var(--stator-fg)]">{brushSize}px</span>
              </div>
              <PrecisionSlider
                aria-label="Brush Size"
                min={6}
                max={64}
                step={2}
                value={brushSize}
                defaultValueForReset={22}
                onChange={setBrushSize}
              />
            </div>
          </div>
        )}
      </div>

      {/* Low Edge Contrast Inline Guidance */}
      {sourceFile && lowEdgeContrast && (
        <div
          role="status"
          data-testid="bg-low-contrast-hint"
          className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-strong)]/40 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-[var(--stator-fg-muted)]"
        >
          <Info className="w-4 h-4 text-[var(--stator-fg)] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <span className="font-semibold text-[var(--stator-fg)]">Low edge contrast detected</span>{' '}
            <span className="font-mono text-[11px] tabular-nums">({boundaryContrastScore}/100).</span>{' '}
            Foreground and background share very similar tones. Raise <span className="font-medium text-[var(--stator-fg)]">Edge Seal</span> to hold thin panel borders, touch up with the <span className="font-medium text-[var(--stator-fg)]">Erase / Restore Brush</span>, or use an optional local ML cutout workflow for complex white-on-white photos.
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-4 items-start">
        {/* Left Interactive Darkroom Stage */}
        <div className="rounded-xl bg-[#101112] border border-[#313338] p-3.5 flex flex-col gap-3 min-h-[380px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-3 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{sourceFile ? 'Replace Image' : 'Upload Image'}</span>
              </button>

              {sourceFile && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setBrushMode((m) => (m === 'erase' ? 'none' : 'erase'))}
                    className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      brushMode === 'erase'
                        ? 'bg-[#EEEDE9] text-[#191A1D] border-transparent'
                        : 'bg-[#1B1C1F] text-[#E4E4E7] border-[#313338] hover:text-white'
                    }`}
                  >
                    <Eraser className="w-3.5 h-3.5" />
                    <span>Erase BG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBrushMode((m) => (m === 'restore' ? 'none' : 'restore'))}
                    className={`h-8 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      brushMode === 'restore'
                        ? 'bg-[#EEEDE9] text-[#191A1D] border-transparent'
                        : 'bg-[#1B1C1F] text-[#E4E4E7] border-[#313338] hover:text-white'
                    }`}
                  >
                    <Paintbrush className="w-3.5 h-3.5" />
                    <span>Restore</span>
                  </button>
                  {undoDepth > 0 && (
                    <button
                      type="button"
                      onClick={handleUndoBrush}
                      title="Undo last brush stroke"
                      className="h-8 px-2 rounded-lg bg-[#1B1C1F] border border-[#313338] text-xs text-[#E4E4E7] hover:text-white inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Undo2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}
            </div>

            {sourceFile && (
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono tabular-nums text-[#9A9DA6]">
                  {sourceDims?.w}×{sourceDims?.h} · Subject {foregroundPct}%
                </span>
                <button
                  type="button"
                  onClick={() => setCompareOriginal((v) => !v)}
                  className={`h-7 px-2.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                    compareOriginal
                      ? 'bg-[#EEEDE9] text-[#191A1D] border-transparent'
                      : 'bg-[#1B1C1F] text-[#E4E4E7] border-[#313338]'
                  }`}
                >
                  <SplitSquareHorizontal className="w-3 h-3" />
                  <span>{compareOriginal ? 'Showing Original' : 'Compare'}</span>
                </button>
              </div>
            )}
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f && f.type.startsWith('image/')) void loadSourceImage(f);
            }}
            className="flex-1 rounded-lg border border-[#292B30] stator-checkerboard overflow-hidden flex items-center justify-center p-3 relative min-h-[320px]"
          >
            {!sourceFile ? (
              <div className="text-center space-y-2.5 px-6 py-10 bg-[#101112]/90 rounded-xl border border-[#313338]">
                <Eraser className="w-7 h-7 text-[#EEEDE9] mx-auto" />
                <p className="text-sm font-semibold text-white">
                  Local Image Background Remover
                </p>
                <p className="text-xs text-[#9A9DA6] max-w-sm">
                  Drop any product photo, logo, or portrait for instant perimeter-sealed cutout, despill halo cleanup, and brush refinement.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 px-4 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-medium cursor-pointer"
                >
                  Select Image
                </button>
              </div>
            ) : (
              <canvas
                ref={previewCanvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className={`max-w-full max-h-[420px] object-contain touch-none select-none ${
                  brushMode !== 'none' ? 'cursor-crosshair' : 'cursor-default'
                }`}
              />
            )}
          </div>
        </div>

        {/* Right Control Panel */}
        <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4 lg:sticky lg:top-28">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
                Matting Algorithm
              </label>
              <SegmentedControl
                layoutId="stator-bg-remover-mode"
                ariaLabel="Background removal algorithm"
                size="xs"
                fullWidth
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'smart-matting', label: 'Smart Subject' },
                  { value: 'chroma-global', label: 'Global Color Key' },
                ]}
              />
            </div>

            <div className="space-y-2.5">
              {mode === 'smart-matting' && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--stator-fg-muted)]">
                    Punch enclosed interior holes (logos/rings)
                  </span>
                  <ToggleSwitch
                    checked={removeInteriorHoles}
                    onChange={setRemoveInteriorHoles}
                    ariaLabel="Punch enclosed interior holes"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[var(--stator-fg-muted)]">
                  Target specific color
                </span>
                <div className="flex items-center gap-2">
                  {useManualChroma && (
                    <input
                      type="color"
                      value={chromaColor}
                      onChange={(e) => setChromaColor(e.target.value)}
                      aria-label="Manual target background color"
                      className="w-7 h-6 rounded border border-[var(--stator-border-control)] bg-transparent cursor-pointer"
                    />
                  )}
                  <ToggleSwitch
                    checked={useManualChroma}
                    onChange={setUseManualChroma}
                    ariaLabel="Target specific color"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
              <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
                Replacement Background
              </label>
              <SegmentedControl
                layoutId="stator-bg-fill-type"
                ariaLabel="Replacement background type"
                size="xs"
                fullWidth
                value={fillType}
                onChange={(v) => {
                  if (v === 'image' && !bgImageBitmap) {
                    bgImgInputRef.current?.click();
                  } else {
                    setFillType(v);
                  }
                }}
                options={[
                  { value: 'transparent', label: 'Alpha' },
                  { value: 'solid', label: 'Solid' },
                  { value: 'gradient', label: 'Grad' },
                  { value: 'image', label: 'Photo' },
                ]}
              />

              {fillType === 'solid' && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">{solidColor}</span>
                  <input
                    type="color"
                    value={solidColor}
                    onChange={(e) => setSolidColor(e.target.value)}
                    aria-label="Solid background color"
                    className="w-9 h-7 rounded border border-[var(--stator-border-control)] cursor-pointer"
                  />
                </div>
              )}

              {fillType === 'gradient' && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={gradientStart}
                      onChange={(e) => setGradientStart(e.target.value)}
                      aria-label="Gradient start color"
                      className="w-8 h-7 rounded border border-[var(--stator-border-control)] cursor-pointer"
                    />
                    <input
                      type="color"
                      value={gradientEnd}
                      onChange={(e) => setGradientEnd(e.target.value)}
                      aria-label="Gradient end color"
                      className="w-8 h-7 rounded border border-[var(--stator-border-control)] cursor-pointer"
                    />
                    <span className="ml-auto text-[10px] font-mono text-[var(--stator-fg-muted)]">
                      {gradientAngle}°
                    </span>
                  </div>
                  <PrecisionSlider
                    aria-label="Gradient angle"
                    min={0}
                    max={360}
                    step={15}
                    value={gradientAngle}
                    onChange={setGradientAngle}
                  />
                </div>
              )}

              {fillType === 'image' && (
                <button
                  type="button"
                  onClick={() => bgImgInputRef.current?.click()}
                  className="w-full h-7 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)] cursor-pointer"
                >
                  {bgImageBitmap ? 'Change Background Image' : 'Choose Background Image'}
                </button>
              )}
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">Export</span>
              <SegmentedControl
                layoutId="stator-bg-export-fmt"
                ariaLabel="Cutout export format"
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
              disabled={!sourceFile}
              onClick={() => void handleDownload()}
              className="w-full"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download Cutout ({exportFormat})</span>
            </Button>
            {onOpenFileInStudio && sourceFile && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleSendToStudio()}
                className="w-full"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Open Cutout in Studio</span>
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
