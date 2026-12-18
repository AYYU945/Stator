import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  Download,
  Undo2,
  Redo2,
  Trash2,
  MousePointer2,
  ArrowUpRight,
  Square,
  Highlighter,
  Hash,
  Type,
  EyeOff,
  Search,
  Send,
  FileArchive,
} from 'lucide-react';
import JSZip from 'jszip';
import { LabDropZone } from '../ui/LabDropZone.tsx';
import {
  buildMarkupAgentBrief,
  clamp01,
  getNextStepNumber,
  hitTestAnnotations,
  MarkupAnnotation,
  MarkupToolType,
  moveAnnotation,
  renderMarkupScene,
} from '../../utils/markupEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl } from '../ui/Primitives.tsx';
import { CopyFeedbackButton } from '../ui/MotionPrimitives.tsx';

export interface MarkupStudioTabProps {
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

const SWATCH_COLORS = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6', '#191A1D', '#FFFFFF'];

const TOOLS: Array<{ id: MarkupToolType; label: string; icon: React.ReactNode }> = [
  { id: 'select', label: 'Move', icon: <MousePointer2 className="w-3.5 h-3.5" /> },
  { id: 'arrow', label: 'Arrow', icon: <ArrowUpRight className="w-3.5 h-3.5" /> },
  { id: 'rect', label: 'Box', icon: <Square className="w-3.5 h-3.5" /> },
  { id: 'highlight', label: 'Highlight', icon: <Highlighter className="w-3.5 h-3.5" /> },
  { id: 'step', label: 'Step', icon: <Hash className="w-3.5 h-3.5" /> },
  { id: 'text', label: 'Label', icon: <Type className="w-3.5 h-3.5" /> },
  { id: 'redact', label: 'Redact', icon: <EyeOff className="w-3.5 h-3.5" /> },
  { id: 'loupe', label: 'Loupe', icon: <Search className="w-3.5 h-3.5" /> },
];

export const MarkupStudioTab: React.FC<MarkupStudioTabProps> = ({
  onOpenFileInStudio,
  onToast,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(null);
  const [activeTool, setActiveTool] = useState<MarkupToolType>('arrow');
  const [activeColor, setActiveColor] = useState('#EF4444');
  const [strokeWidth, setStrokeWidth] = useState(4);
  const [fontSize, setFontSize] = useState(20);
  const [redactBlockSize, setRedactBlockSize] = useState(14);
  const [loupeZoom, setLoupeZoom] = useState(2.2);
  const [draftText, setDraftText] = useState('Key detail');
  const [exportFormat, setExportFormat] = useState<'PNG' | 'WEBP'>('PNG');

  const [annotations, setAnnotations] = useState<MarkupAnnotation[]>([]);
  const [past, setPast] = useState<MarkupAnnotation[][]>([]);
  const [future, setFuture] = useState<MarkupAnnotation[][]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const bitmapRef = useRef<ImageBitmap | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const dragStateRef = useRef<{
    mode: 'draw' | 'move';
    annId: string;
    lastX: number;
    lastY: number;
    snapshotBeforeDrag: MarkupAnnotation[];
  } | null>(null);

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['image'], excludeSvg: true },
    (file) => {
      void loadImage(file, true);
    }
  );

  const loadImage = async (file: File, fromTray = false) => {
    try {
      const bmp = await createImageBitmap(file);
      bitmapRef.current?.close();
      bitmapRef.current = bmp;
      setSourceFile(file);
      setImageDims({ w: bmp.width, h: bmp.height });
      setAnnotations([]);
      setPast([]);
      setFuture([]);
      setSelectedId(null);
      if (!fromTray) {
        registerLocalFile(file);
        playUiSound('click');
      }
    } catch {
      onToast('Could not decode image for annotation.');
    }
  };

  useEffect(() => {
    return () => {
      bitmapRef.current?.close();
    };
  }, []);

  const commitAnnotations = (next: MarkupAnnotation[], prevSnapshot: MarkupAnnotation[] = annotations) => {
    setPast((p) => [...p.slice(-24), prevSnapshot]);
    setFuture([]);
    setAnnotations(next);
  };

  const handleUndo = () => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [annotations, ...f.slice(0, 24)]);
    setAnnotations(previous);
    setSelectedId(null);
    playUiSound('tick');
  };

  const handleRedo = () => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((f) => f.slice(1));
    setPast((p) => [...p.slice(-24), annotations]);
    setAnnotations(next);
    setSelectedId(null);
    playUiSound('tick');
  };

  // Redraw preview canvas whenever scene changes
  useEffect(() => {
    const canvas = canvasRef.current;
    const bmp = bitmapRef.current;
    if (!canvas || !bmp || !imageDims) return;
    const maxW = 1120;
    const scale = Math.min(1, maxW / Math.max(1, imageDims.w));
    const pw = Math.max(120, Math.round(imageDims.w * scale));
    const ph = Math.max(120, Math.round(imageDims.h * scale));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderMarkupScene(ctx, bmp, annotations, pw, ph, selectedId);
  }, [annotations, selectedId, imageDims]);

  const getNormalizedPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      nx: clamp01((e.clientX - rect.left) / Math.max(1, rect.width)),
      ny: clamp01((e.clientY - rect.top) / Math.max(1, rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!bitmapRef.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const { nx, ny } = getNormalizedPointer(e);

    if (activeTool === 'select') {
      const hit = hitTestAnnotations(annotations, nx, ny);
      setSelectedId(hit?.id ?? null);
      if (hit) {
        dragStateRef.current = {
          mode: 'move',
          annId: hit.id,
          lastX: nx,
          lastY: ny,
          snapshotBeforeDrag: annotations,
        };
      }
      return;
    }

    const id = `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    if (activeTool === 'step') {
      const newAnn: MarkupAnnotation = {
        id,
        type: 'step',
        x1: nx,
        y1: ny,
        x2: nx,
        y2: ny,
        color: activeColor,
        strokeWidth,
        fontSize,
        stepNumber: getNextStepNumber(annotations),
      };
      commitAnnotations([...annotations, newAnn]);
      setSelectedId(id);
      playUiSound('tick');
      return;
    }

    if (activeTool === 'text') {
      const newAnn: MarkupAnnotation = {
        id,
        type: 'text',
        x1: nx,
        y1: ny,
        x2: nx,
        y2: ny,
        color: activeColor,
        strokeWidth,
        fontSize,
        text: draftText.trim() || 'Callout',
      };
      commitAnnotations([...annotations, newAnn]);
      setSelectedId(id);
      playUiSound('tick');
      return;
    }

    const newAnn: MarkupAnnotation = {
      id,
      type: activeTool,
      x1: nx,
      y1: ny,
      x2: nx,
      y2: ny,
      color: activeColor,
      strokeWidth,
      fontSize,
      redactBlockSize,
      loupeZoom,
    };
    const snapshotBeforeDrag = annotations;
    setAnnotations((prev) => [...prev, newAnn]);
    setSelectedId(id);
    dragStateRef.current = {
      mode: 'draw',
      annId: id,
      lastX: nx,
      lastY: ny,
      snapshotBeforeDrag,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragStateRef.current;
    if (!drag) return;
    const { nx, ny } = getNormalizedPointer(e);

    if (drag.mode === 'move') {
      const dx = nx - drag.lastX;
      const dy = ny - drag.lastY;
      drag.lastX = nx;
      drag.lastY = ny;
      setAnnotations((prev) =>
        prev.map((a) => (a.id === drag.annId ? moveAnnotation(a, dx, dy) : a))
      );
    } else {
      setAnnotations((prev) =>
        prev.map((a) => (a.id === drag.annId ? { ...a, x2: nx, y2: ny } : a))
      );
    }
  };

  const handlePointerUp = () => {
    const drag = dragStateRef.current;
    if (!drag) return;
    dragStateRef.current = null;
    setPast((p) => [...p.slice(-24), drag.snapshotBeforeDrag]);
    setFuture([]);
    playUiSound('tick');
  };

  const selectedAnn = annotations.find((a) => a.id === selectedId) || null;

  const updateSelected = (patch: Partial<MarkupAnnotation>) => {
    if (!selectedId) return;
    commitAnnotations(
      annotations.map((a) => (a.id === selectedId ? { ...a, ...patch } : a))
    );
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    commitAnnotations(annotations.filter((a) => a.id !== selectedId));
    setSelectedId(null);
    playUiSound('tick');
  };

  const updateAnnotationNote = (id: string, note: string) => {
    setAnnotations((prev) => prev.map((a) => (a.id === id ? { ...a, note } : a)));
  };

  const renderAnnotatedCanvas = (): HTMLCanvasElement | null => {
    const bmp = bitmapRef.current;
    if (!bmp || !imageDims || !sourceFile) return null;
    const canvas = document.createElement('canvas');
    canvas.width = imageDims.w;
    canvas.height = imageDims.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    renderMarkupScene(ctx, bmp, annotations, imageDims.w, imageDims.h, null);
    return canvas;
  };

  const renderFullResolutionBlob = async (): Promise<{ blob: Blob; filename: string } | null> => {
    if (!sourceFile) return null;
    const canvas = renderAnnotatedCanvas();
    if (!canvas) return null;

    const mime = exportFormat === 'WEBP' ? 'image/webp' : 'image/png';
    const ext = exportFormat === 'WEBP' ? 'webp' : 'png';
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, mime, 0.94));
    if (!blob) return null;
    const stem = sourceFile.name.replace(/\.[^/.]+$/, '') || 'annotated';
    return { blob, filename: `${stem}_markup.${ext}` };
  };

  const handleDownloadBriefZip = async () => {
    if (!sourceFile || !imageDims) return;
    const fullCanvas = renderAnnotatedCanvas();
    if (!fullCanvas) return;

    const zip = new JSZip();
    const annotatedBlob = await new Promise<Blob | null>((res) =>
      fullCanvas.toBlob(res, 'image/png')
    );
    if (!annotatedBlob) return;
    zip.file('annotated.png', await annotatedBlob.arrayBuffer());

    const { brief, markdown } = buildMarkupAgentBrief(
      annotations,
      imageDims.w,
      imageDims.h,
      sourceFile.name
    );

    const cropCanvas = document.createElement('canvas');
    const cropCtx = cropCanvas.getContext('2d');
    if (cropCtx) {
      for (const region of brief.regions) {
        const { x, y, w, h } = region.cropRect;
        cropCanvas.width = Math.max(2, w * 2);
        cropCanvas.height = Math.max(2, h * 2);
        cropCtx.imageSmoothingEnabled = true;
        cropCtx.imageSmoothingQuality = 'high';
        cropCtx.clearRect(0, 0, cropCanvas.width, cropCanvas.height);
        cropCtx.drawImage(fullCanvas, x, y, w, h, 0, 0, cropCanvas.width, cropCanvas.height);
        const cropBlob = await new Promise<Blob | null>((res) =>
          cropCanvas.toBlob(res, 'image/png')
        );
        if (cropBlob) {
          zip.file(region.cropFile, await cropBlob.arrayBuffer());
        }
      }
    }

    zip.file('brief.json', JSON.stringify(brief, null, 2));
    zip.file('prompt.md', markdown);

    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const stem = sourceFile.name.replace(/\.[^/.]+$/, '') || 'screenshot';
    const filename = `${stem}_agent_brief.zip`;
    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    playUiSound('success');
    onToast(`Downloaded ${filename} (${brief.regions.length} 2x crops)`);
  };

  const agentBriefMarkdown =
    sourceFile && imageDims
      ? buildMarkupAgentBrief(annotations, imageDims.w, imageDims.h, sourceFile.name).markdown
      : '';

  const handleExport = async () => {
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
  };

  const handleSendToStudio = async () => {
    const res = await renderFullResolutionBlob();
    if (!res) return;
    const outFile = new File([res.blob], res.filename, { type: res.blob.type });
    registerLocalFile(outFile);
    onOpenFileInStudio?.(outFile);
    playUiSound('success');
    onToast(`Sent ${res.filename} to Core Studio`);
  };

  return (
    <LabDropZone
      acceptKinds={['image']}
      expectedLabel="PNG, JPEG, WebP, or AVIF image"
      onFilesDrop={(files) => {
        if (files[0]) void loadImage(files[0]);
      }}
      onInvalidDrop={onToast}
      className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5"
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

      {/* Left: Darkroom Stage + Floating Markup Toolbar */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1">
            {TOOLS.map((t) => {
              const active = activeTool === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTool(t.id);
                    playUiSound('tick');
                  }}
                  className={`h-8 px-2.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-transparent'
                      : 'bg-[var(--stator-surface-2)] text-[var(--stator-fg)] border-[var(--stator-border-control)] hover:border-[var(--stator-border-strong)]'
                  }`}
                >
                  {t.icon}
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <Button variant="secondary" size="sm" disabled={past.length === 0} onClick={handleUndo}>
              <Undo2 className="w-3.5 h-3.5" />
            </Button>
            <Button variant="secondary" size="sm" disabled={future.length === 0} onClick={handleRedo}>
              <Redo2 className="w-3.5 h-3.5" />
            </Button>
            <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
              <Upload className="w-3.5 h-3.5" />
              <span>{sourceFile ? 'Replace' : 'Open Image'}</span>
            </Button>
          </div>
        </div>

        {sourceFile && imageDims ? (
          <div className="relative rounded-xl bg-[#101112] border border-[var(--stator-border)] overflow-hidden flex items-center justify-center min-h-[380px] p-3">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              className={`max-w-full max-h-[540px] object-contain rounded shadow-sm touch-none ${
                activeTool === 'select' ? 'cursor-grab' : 'cursor-crosshair'
              }`}
            />
          </div>
        ) : (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="rounded-xl border border-dashed border-[var(--stator-border-control)] bg-[var(--stator-surface-2)]/40 py-20 text-center space-y-2.5 cursor-pointer hover:border-[var(--stator-fg)]/40 transition-colors"
          >
            <ArrowUpRight className="w-7 h-7 mx-auto text-[var(--stator-fg-muted)]" />
            <p className="text-sm font-medium text-[var(--stator-fg)]">
              Drop or open a screenshot to annotate locally
            </p>
            <p className="text-xs text-[var(--stator-fg-muted)]">
              Add arrows, numbered step badges, highlighters, text callouts, pixel redaction, and magnifier loupes.
            </p>
          </div>
        )}

        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
          <span>
            {sourceFile && imageDims
              ? `${sourceFile.name} · ${imageDims.w} × ${imageDims.h}px`
              : 'Ready · Paste screenshot or load from tray'}
          </span>
          <span>{annotations.length} annotation{annotations.length === 1 ? '' : 's'}</span>
        </div>
      </div>

      {/* Right: Inspector Rail */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-2">
            <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Accent &amp; Stroke Color
            </label>
            <div className="flex items-center gap-1.5 flex-wrap">
              {SWATCH_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  aria-label={`Color ${hex}`}
                  onClick={() => {
                    setActiveColor(hex);
                    if (selectedAnn) updateSelected({ color: hex });
                  }}
                  style={{ backgroundColor: hex }}
                  className={`w-6 h-6 rounded-md border transition-transform cursor-pointer ${
                    activeColor === hex
                      ? 'ring-2 ring-[var(--stator-fg)] ring-offset-1 ring-offset-[var(--stator-surface)] scale-105'
                      : 'border-[var(--stator-border-strong)]'
                  }`}
                />
              ))}
              <input
                type="color"
                value={activeColor}
                aria-label="Custom annotation color"
                onChange={(e) => {
                  setActiveColor(e.target.value);
                  if (selectedAnn) updateSelected({ color: e.target.value });
                }}
                className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent p-0"
              />
            </div>
          </div>

          <PrecisionSlider
            label="Stroke Width"
            value={selectedAnn?.strokeWidth ?? strokeWidth}
            min={2}
            max={12}
            step={1}
            unit="px"
            onChange={(v) => {
              setStrokeWidth(v);
              if (selectedAnn) updateSelected({ strokeWidth: v });
            }}
          />

          {(activeTool === 'text' || selectedAnn?.type === 'text') && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                Callout Text
              </label>
              <input
                type="text"
                value={selectedAnn?.type === 'text' ? selectedAnn.text ?? '' : draftText}
                onChange={(e) => {
                  setDraftText(e.target.value);
                  if (selectedAnn?.type === 'text') updateSelected({ text: e.target.value });
                }}
                placeholder="Type annotation text…"
                className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
              />
            </div>
          )}

          {(activeTool === 'text' || activeTool === 'step' || selectedAnn?.type === 'text' || selectedAnn?.type === 'step') && (
            <PrecisionSlider
              label="Badge / Font Size"
              value={selectedAnn?.fontSize ?? fontSize}
              min={12}
              max={42}
              step={1}
              unit="px"
              onChange={(v) => {
                setFontSize(v);
                if (selectedAnn) updateSelected({ fontSize: v });
              }}
            />
          )}

          {(activeTool === 'redact' || selectedAnn?.type === 'redact') && (
            <PrecisionSlider
              label="Redaction Mosaic Size"
              value={selectedAnn?.redactBlockSize ?? redactBlockSize}
              min={6}
              max={32}
              step={2}
              unit="px"
              onChange={(v) => {
                setRedactBlockSize(v);
                if (selectedAnn?.type === 'redact') updateSelected({ redactBlockSize: v });
              }}
            />
          )}

          {(activeTool === 'loupe' || selectedAnn?.type === 'loupe') && (
            <PrecisionSlider
              label="Magnifier Zoom"
              value={selectedAnn?.loupeZoom ?? loupeZoom}
              min={1.4}
              max={3.8}
              step={0.2}
              unit="×"
              onChange={(v) => {
                setLoupeZoom(v);
                if (selectedAnn?.type === 'loupe') updateSelected({ loupeZoom: v });
              }}
            />
          )}

          {annotations.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-[var(--stator-border)]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                  Layers ({annotations.length})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    commitAnnotations([]);
                    setSelectedId(null);
                  }}
                  className="text-[11px] text-[var(--stator-fg-muted)] hover:text-red-500 cursor-pointer"
                >
                  Clear All
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto space-y-1.5">
                {annotations.map((ann, idx) => (
                  <div
                    key={ann.id}
                    onClick={() => setSelectedId(ann.id)}
                    className={`px-2 py-1.5 rounded-md text-xs cursor-pointer border space-y-1.5 ${
                      selectedId === ann.id
                        ? 'bg-[var(--stator-surface-2)] border-[var(--stator-border-strong)] text-[var(--stator-fg)]'
                        : 'border-[var(--stator-border)]/70 hover:bg-[var(--stator-surface-2)]/60 text-[var(--stator-fg-muted)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: ann.type === 'redact' ? '#6B7280' : ann.color }}
                        />
                        <span className="truncate font-medium capitalize">
                          {idx + 1}. {ann.type === 'step' ? `Step #${ann.stepNumber}` : ann.type === 'text' ? ann.text : ann.type}
                        </span>
                      </div>
                      <button
                        type="button"
                        aria-label="Delete annotation"
                        onClick={(e) => {
                          e.stopPropagation();
                          commitAnnotations(annotations.filter((a) => a.id !== ann.id));
                          if (selectedId === ann.id) setSelectedId(null);
                        }}
                        className="p-0.5 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                    {(ann.type === 'step' || ann.type === 'highlight' || ann.type === 'rect' || selectedId === ann.id) && (
                      <input
                        type="text"
                        value={ann.note ?? ''}
                        aria-label={`Agent note for annotation ${idx + 1}`}
                        placeholder="Optional defect note for agent..."
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => updateAnnotationNote(ann.id, e.target.value)}
                        className="w-full h-7 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-[11px] font-mono text-[var(--stator-fg)] placeholder:text-[var(--stator-fg-muted)]/70 focus:outline-none focus:border-[var(--stator-border-strong)]"
                      />
                    )}
                  </div>
                ))}
              </div>
              {selectedAnn && (
                <Button variant="secondary" size="sm" onClick={deleteSelected} className="w-full">
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Selected Layer</span>
                </Button>
              )}
            </div>
          )}
        </div>

        <div className="space-y-2.5 pt-3 border-t border-[var(--stator-border)]">
          <SegmentedControl
            layoutId="stator-markup-fmt"
            ariaLabel="Export format"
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
            disabled={!sourceFile}
            onClick={() => void handleExport()}
            className="w-full"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Full-Res {exportFormat}</span>
          </Button>
          <div className="grid grid-cols-1 gap-2 pt-1.5 border-t border-[var(--stator-border)]">
            {sourceFile ? (
              <CopyFeedbackButton
                textToCopy={agentBriefMarkdown}
                label="Copy Agent Brief"
                copiedLabel="Copied Brief"
                onCopied={() => onToast('Copied Markdown + JSON agent brief')}
                size="sm"
                className="w-full"
              />
            ) : (
              <Button variant="secondary" size="sm" disabled className="w-full">
                <span>Copy Agent Brief</span>
              </Button>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={!sourceFile}
              onClick={() => void handleDownloadBriefZip()}
              className="w-full"
            >
              <FileArchive className="w-3.5 h-3.5" />
              <span>Download Brief ZIP</span>
            </Button>
          </div>
          {onOpenFileInStudio && (
            <Button
              variant="secondary"
              size="sm"
              disabled={!sourceFile}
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
