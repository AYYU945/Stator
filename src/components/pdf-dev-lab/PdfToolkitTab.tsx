import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  Download,
  FileText,
  RotateCw,
  Trash2,
  ArrowUp,
  ArrowDown,
  Loader2,
  Package,
  PenTool,
  Image as ImageIcon,
  Eraser,
} from 'lucide-react';
import {
  exportPdfPagesAsImages,
  mergePdfFiles,
  parsePageRangeExpression,
  PdfPageThumb,
  rebuildPdfPages,
  renderPdfThumbnails,
} from '../../utils/pdfToolsEngine.ts';
import {
  buildPdfFromImagesLocal,
  signAndWatermarkPdfLocal,
} from '../../utils/qaPrivacyPdfEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useSharedMedia } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl, ToggleSwitch } from '../ui/Primitives.tsx';
import { LabDropZone } from '../ui/LabDropZone.tsx';

type PdfMode = 'merge' | 'organize' | 'to-images' | 'sign-watermark' | 'images-to-pdf';

interface EditablePage extends PdfPageThumb {
  uid: string;
  rotationDeg: number;
}

export interface PdfToolkitTabProps {
  onToast: (msg: string) => void;
}

export const PdfToolkitTab: React.FC<PdfToolkitTabProps> = ({ onToast }) => {
  const [mode, setMode] = useState<PdfMode>('merge');

  // Merge state
  const [mergeFiles, setMergeFiles] = useState<File[]>([]);
  const [merging, setMerging] = useState(false);

  // Organize / Split state
  const [orgFile, setOrgFile] = useState<File | null>(null);
  const [pages, setPages] = useState<EditablePage[]>([]);
  const [totalOrgPages, setTotalOrgPages] = useState(0);
  const [rangeExpr, setRangeExpr] = useState('');
  const [loadingThumbs, setLoadingThumbs] = useState(false);
  const [savingOrg, setSavingOrg] = useState(false);

  // PDF -> Images state
  const [imgPdfFile, setImgPdfFile] = useState<File | null>(null);
  const [imgTotalPages, setImgTotalPages] = useState(0);
  const [imgRangeExpr, setImgRangeExpr] = useState('');
  const [imgScale, setImgScale] = useState<1 | 2>(2);
  const [imgMime, setImgMime] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');
  const [renderingImgs, setRenderingImgs] = useState(false);
  const [imgProgress, setImgProgress] = useState(0);
  const [renderedImages, setRenderedImages] = useState<
    Array<{ name: string; blob: Blob; url: string }>
  >([]);
  const [imgZip, setImgZip] = useState<{ blob: Blob; filename: string } | null>(null);

  // Sign & Watermark state
  const [signPdfFile, setSignPdfFile] = useState<File | null>(null);
  const [sigInkColor, setSigInkColor] = useState('#111827');
  const [sigHasStrokes, setSigHasStrokes] = useState(false);
  const [sigPlacement, setSigPlacement] = useState<'first' | 'last' | 'all'>('last');
  const [sigXFrac, setSigXFrac] = useState(0.62);
  const [sigYFrac, setSigYFrac] = useState(0.08);
  const [sigWidthFrac, setSigWidthFrac] = useState(0.26);
  const [stampText, setStampText] = useState(`Signed ${new Date().toISOString().slice(0, 10)}`);
  const [watermarkText, setWatermarkText] = useState('');
  const [watermarkOpacity, setWatermarkOpacity] = useState(16);
  const [watermarkTiled, setWatermarkTiled] = useState(false);
  const [signingPdf, setSigningPdf] = useState(false);
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const sigDrawingRef = useRef(false);
  const signInputRef = useRef<HTMLInputElement>(null);

  // Images -> PDF composer state
  const [deckImages, setDeckImages] = useState<Array<{ id: string; file: File; previewUrl: string }>>([]);
  const [pdfPageSize, setPdfPageSize] = useState<'a4' | 'letter' | 'fit'>('a4');
  const [pdfOrientation, setPdfOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [pdfMarginPt, setPdfMarginPt] = useState(24);
  const [pdfFitMode, setPdfFitMode] = useState<'contain' | 'cover'>('contain');
  const [buildingPdf, setBuildingPdf] = useState(false);
  const deckInputRef = useRef<HTMLInputElement>(null);

  const mergeInputRef = useRef<HTMLInputElement>(null);
  const orgInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const sharedMedia = useSharedMedia();
  const syncedOrgKeyRef = useRef<string | null>(null);
  const syncedImgKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!sharedMedia) return;
    const pdfAssets = sharedMedia.findCompatibleAssets({ pdfOnly: true });
    if (pdfAssets.length === 0) return;
    if (mode === 'merge' && mergeFiles.length === 0) {
      setMergeFiles(pdfAssets.map((a) => a.file));
    }
    if (mode === 'sign-watermark' && !signPdfFile) {
      setSignPdfFile(pdfAssets[0].file);
    }
    const activePdf = sharedMedia.findCompatibleAsset({ pdfOnly: true });
    if (!activePdf) return;
    const key = `${activePdf.id}:${activePdf.name}:${activePdf.size}`;
    if (mode === 'organize' && syncedOrgKeyRef.current !== key) {
      syncedOrgKeyRef.current = key;
      void loadOrgPdf(activePdf.file, true);
    }
    if (mode === 'to-images' && syncedImgKeyRef.current !== key) {
      syncedImgKeyRef.current = key;
      void loadImgPdf(activePdf.file, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedMedia, mode]);

  useEffect(() => {
    return () => {
      pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      renderedImages.forEach((i) => URL.revokeObjectURL(i.url));
    };
  }, [renderedImages]);

  const handleMerge = async () => {
    if (mergeFiles.length < 1) return;
    setMerging(true);
    try {
      const res = await mergePdfFiles(mergeFiles);
      const a = document.createElement('a');
      a.href = res.url;
      a.download = res.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(res.url), 4000);
      playUiSound('success');
      onToast(`Merged ${mergeFiles.length} PDF(s) (${res.totalPages} pages)`);
    } catch (err: any) {
      onToast(err?.message || 'PDF merge failed.');
    } finally {
      setMerging(false);
    }
  };

  const loadOrgPdf = async (file: File, fromTray = false) => {
    if (!fromTray) {
      syncedOrgKeyRef.current = `local:${file.name}:${file.size}`;
      sharedMedia?.registerFiles([file], true);
    }
    setLoadingThumbs(true);
    try {
      pages.forEach((p) => URL.revokeObjectURL(p.previewUrl));
      const { totalPages, thumbs } = await renderPdfThumbnails(file, 48);
      setOrgFile(file);
      setTotalOrgPages(totalPages);
      setRangeExpr(`1-${totalPages}`);
      setPages(
        thumbs.map((t, i) => ({
          ...t,
          uid: `pg_${Date.now()}_${i}`,
          rotationDeg: 0,
        }))
      );
      playUiSound('click');
    } catch (err: any) {
      onToast(err?.message || 'Could not inspect PDF pages.');
    } finally {
      setLoadingThumbs(false);
    }
  };

  const applyRangeFilter = () => {
    if (!totalOrgPages) return;
    const nums = new Set(parsePageRangeExpression(rangeExpr, totalOrgPages));
    setPages((prev) => prev.filter((p) => nums.has(p.pageNumber)));
    playUiSound('tick');
  };

  const handleSaveOrganizedPdf = async () => {
    if (!orgFile || pages.length === 0) return;
    setSavingOrg(true);
    try {
      const res = await rebuildPdfPages(
        orgFile,
        pages.map((p) => ({ pageIndex: p.pageIndex, rotationDeg: p.rotationDeg }))
      );
      const a = document.createElement('a');
      a.href = res.url;
      a.download = res.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(res.url), 4000);
      playUiSound('success');
      onToast(`Saved ${res.filename} (${res.pageCount} pages)`);
    } catch (err: any) {
      onToast(err?.message || 'Could not save edited PDF.');
    } finally {
      setSavingOrg(false);
    }
  };

  const loadImgPdf = async (file: File, fromTray = false) => {
    if (!fromTray) {
      syncedImgKeyRef.current = `local:${file.name}:${file.size}`;
      sharedMedia?.registerFiles([file], true);
    }
    setImgPdfFile(file);
    setRenderedImages([]);
    setImgZip(null);
    try {
      const { totalPages, thumbs } = await renderPdfThumbnails(file, 1);
      thumbs.forEach((t) => URL.revokeObjectURL(t.previewUrl));
      setImgTotalPages(totalPages);
      setImgRangeExpr(`1-${Math.min(totalPages, 20)}`);
      playUiSound('click');
    } catch {
      onToast('Could not read PDF page count.');
    }
  };

  const handleRenderImages = async () => {
    if (!imgPdfFile || imgTotalPages < 1) return;
    const pageNums = parsePageRangeExpression(imgRangeExpr, imgTotalPages);
    if (pageNums.length === 0) {
      onToast('Enter at least one valid page number.');
      return;
    }
    setRenderingImgs(true);
    setImgProgress(0);
    try {
      const res = await exportPdfPagesAsImages(
        imgPdfFile,
        pageNums,
        imgScale,
        imgMime,
        setImgProgress
      );
      setRenderedImages(res.images);
      setImgZip({ blob: res.zipBlob, filename: res.zipFilename });
      playUiSound('success');
      onToast(`Rendered ${res.images.length} page(s) to images`);
    } catch (err: any) {
      onToast(err?.message || 'PDF to image rendering failed.');
    } finally {
      setRenderingImgs(false);
    }
  };

  // --- Sign & Watermark handlers ---
  const clearSignaturePad = () => {
    const c = sigCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx?.clearRect(0, 0, c.width, c.height);
    setSigHasStrokes(false);
  };

  const getSigPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / Math.max(1, rect.height)) * e.currentTarget.height,
    };
  };

  const handleSigDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = sigCanvasRef.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    sigDrawingRef.current = true;
    const { x, y } = getSigPos(e);
    ctx.strokeStyle = sigInkColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(x, y);
    setSigHasStrokes(true);
  };

  const handleSigMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!sigDrawingRef.current) return;
    const ctx = sigCanvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getSigPos(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const handleSigUp = () => {
    sigDrawingRef.current = false;
  };

  const handleApplySignWatermark = async () => {
    if (!signPdfFile) return;
    setSigningPdf(true);
    try {
      let signaturePngBytes: Uint8Array | null = null;
      if (sigHasStrokes && sigCanvasRef.current) {
        const blob = await new Promise<Blob | null>((res) =>
          sigCanvasRef.current?.toBlob(res, 'image/png')
        );
        if (blob) signaturePngBytes = new Uint8Array(await blob.arrayBuffer());
      }
      const res = await signAndWatermarkPdfLocal(signPdfFile, {
        signaturePngBytes,
        signaturePlacement: sigPlacement,
        sigXFrac,
        sigYFrac,
        sigWidthFrac,
        stampText,
        watermarkText,
        watermarkOpacity: watermarkOpacity / 100,
        watermarkTiled,
      });
      const a = document.createElement('a');
      a.href = res.url;
      a.download = res.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(res.url), 4000);
      playUiSound('success');
      onToast(`Saved signed PDF ${res.filename} (${res.pageCount} pages)`);
    } catch (err: any) {
      onToast(err?.message || 'PDF signing failed.');
    } finally {
      setSigningPdf(false);
    }
  };

  // --- Images -> PDF handlers ---
  const addDeckImages = (files: File[]) => {
    const valid = files.filter((f) => f.type.startsWith('image/'));
    if (valid.length === 0) return;
    sharedMedia?.registerFiles(valid, false);
    const items = valid.map((file, i) => ({
      id: `deck_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setDeckImages((prev) => [...prev, ...items]);
    playUiSound('click');
  };

  const handleBuildImagesPdf = async () => {
    if (deckImages.length === 0) return;
    setBuildingPdf(true);
    try {
      const res = await buildPdfFromImagesLocal(
        deckImages.map((d) => d.file),
        {
          pageSize: pdfPageSize,
          orientation: pdfOrientation,
          marginPt: pdfMarginPt,
          fitMode: pdfFitMode,
        }
      );
      const a = document.createElement('a');
      a.href = res.url;
      a.download = res.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(res.url), 4000);
      playUiSound('success');
      onToast(`Created ${res.filename} (${res.pageCount} page${res.pageCount === 1 ? '' : 's'})`);
    } catch (err: any) {
      onToast(err?.message || 'Images to PDF build failed.');
    } finally {
      setBuildingPdf(false);
    }
  };

  return (
    <LabDropZone
      acceptKinds={mode === 'images-to-pdf' ? ['image'] : ['pdf']}
      expectedLabel={mode === 'images-to-pdf' ? 'PNG, JPEG, WebP, or AVIF images' : 'PDF document'}
      onFilesDrop={(files) => {
        if (mode === 'images-to-pdf') {
          addDeckImages(files);
        } else if (mode === 'merge') {
          sharedMedia?.registerFiles(files, true);
          setMergeFiles((prev) => [...prev, ...files]);
        } else if (mode === 'organize' && files[0]) {
          void loadOrgPdf(files[0]);
        } else if (mode === 'to-images' && files[0]) {
          void loadImgPdf(files[0]);
        } else if (mode === 'sign-watermark' && files[0]) {
          setSignPdfFile(files[0]);
          sharedMedia?.registerFiles([files[0]], true);
        }
      }}
      onInvalidDrop={onToast}
      className="space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="overflow-x-auto pb-0.5 max-w-full">
          <SegmentedControl
            layoutId="stator-pdf-submode"
            ariaLabel="PDF toolkit mode"
            size="xs"
            value={mode}
            onChange={setMode}
            options={[
              { value: 'merge', label: 'Merge PDFs' },
              { value: 'organize', label: 'Split / Rotate' },
              { value: 'to-images', label: 'PDF → Images' },
              { value: 'sign-watermark', label: 'Sign & Watermark' },
              { value: 'images-to-pdf', label: 'Images → PDF' },
            ]}
          />
        </div>
        <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
          pdf-lib + pdf.js · 100% local in-browser
        </span>
      </div>

      {/* MODE 1: MERGE PDFS */}
      {mode === 'merge' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-5">
          <input
            ref={mergeInputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            className="hidden"
            onChange={(e) => {
              const list = Array.from(e.target.files || []);
              if (list.length > 0) {
                sharedMedia?.registerFiles(list, true);
                setMergeFiles((prev) => [...prev, ...list]);
              }
              e.target.value = '';
            }}
          />
          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <Button variant="secondary" size="sm" onClick={() => mergeInputRef.current?.click()}>
                <Upload className="w-3.5 h-3.5" />
                <span>Add PDF Files</span>
              </Button>
              {mergeFiles.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMergeFiles([])}
                  className="text-xs text-[var(--stator-fg-muted)] hover:text-red-500 cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>

            {mergeFiles.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--stator-border-control)] py-12 text-center space-y-2">
                <FileText className="w-6 h-6 mx-auto text-[var(--stator-fg-muted)]" />
                <p className="text-xs font-medium text-[var(--stator-fg)]">
                  Select 2 or more PDF files to merge in order
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {mergeFiles.map((f, idx) => (
                  <div
                    key={`${f.name}_${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] text-xs"
                  >
                    <div className="min-w-0 flex items-center gap-2">
                      <span className="font-mono text-[10px] text-[var(--stator-fg-muted)]">
                        {idx + 1}.
                      </span>
                      <span className="truncate font-medium text-[var(--stator-fg)]">{f.name}</span>
                      <span className="font-mono text-[10px] text-[var(--stator-fg-muted)]">
                        ({(f.size / 1024).toFixed(1)} KB)
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setMergeFiles((prev) => {
                            const next = [...prev];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            return next;
                          })
                        }
                        className="p-1 text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === mergeFiles.length - 1}
                        onClick={() =>
                          setMergeFiles((prev) => {
                            const next = [...prev];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            return next;
                          })
                        }
                        className="p-1 text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setMergeFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-[var(--stator-fg-muted)] hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[var(--stator-fg)]">Merge Summary</p>
              <p className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
                {mergeFiles.length} document(s) queued
              </p>
            </div>
            <Button
              variant="primary"
              disabled={mergeFiles.length < 1 || merging}
              onClick={() => void handleMerge()}
              className="w-full"
            >
              {merging ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Merging PDF…</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Merge &amp; Download PDF</span>
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* MODE 2: ORGANIZE / SPLIT / ROTATE */}
      {mode === 'organize' && (
        <div className="space-y-4">
          <input
            ref={orgInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadOrgPdf(f);
              e.target.value = '';
            }}
          />

          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => orgInputRef.current?.click()}>
                <Upload className="w-3.5 h-3.5" />
                <span>{orgFile ? 'Open Another PDF' : 'Open PDF to Edit'}</span>
              </Button>
              {orgFile && (
                <span className="text-xs font-mono text-[var(--stator-fg-muted)]">
                  {orgFile.name} · {pages.length}/{totalOrgPages} pages kept
                </span>
              )}
            </div>

            {orgFile && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={rangeExpr}
                  onChange={(e) => setRangeExpr(e.target.value)}
                  placeholder="e.g. 1-3, 5"
                  aria-label="Page range filter"
                  className="h-8 w-32 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] font-mono text-xs text-[var(--stator-fg)]"
                />
                <Button variant="secondary" size="sm" onClick={applyRangeFilter}>
                  Keep Range
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  disabled={pages.length === 0 || savingOrg}
                  onClick={() => void handleSaveOrganizedPdf()}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{savingOrg ? 'Saving…' : 'Save Edited PDF'}</span>
                </Button>
              </div>
            )}
          </div>

          {loadingThumbs ? (
            <div className="py-12 text-center text-xs text-[var(--stator-fg-muted)] inline-flex items-center justify-center w-full gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Rendering local PDF page thumbnails…</span>
            </div>
          ) : pages.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
              {pages.map((p, idx) => (
                <div
                  key={p.uid}
                  className="rounded-lg bg-[var(--stator-surface)] border border-[var(--stator-border)] p-2 flex flex-col gap-2"
                >
                  <div className="aspect-[3/4] rounded bg-[#101112] overflow-hidden flex items-center justify-center p-1">
                    <img
                      src={p.previewUrl}
                      alt={`Page ${p.pageNumber}`}
                      style={{ transform: `rotate(${p.rotationDeg}deg)` }}
                      className="max-w-full max-h-full object-contain transition-transform"
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono text-[var(--stator-fg-muted)]">
                    <span>P.{p.pageNumber}</span>
                    <span>{p.rotationDeg}°</span>
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      title="Rotate 90°"
                      onClick={() =>
                        setPages((prev) =>
                          prev.map((item) =>
                            item.uid === p.uid
                              ? { ...item, rotationDeg: (item.rotationDeg + 90) % 360 }
                              : item
                          )
                        )
                      }
                      className="flex-1 h-6 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] flex items-center justify-center text-[var(--stator-fg)] cursor-pointer"
                    >
                      <RotateCw className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      title="Move Left"
                      onClick={() =>
                        setPages((prev) => {
                          const next = [...prev];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          return next;
                        })
                      }
                      className="h-6 px-1.5 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[var(--stator-fg)] disabled:opacity-30 cursor-pointer text-[10px]"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      title="Remove Page"
                      onClick={() => setPages((prev) => prev.filter((item) => item.uid !== p.uid))}
                      className="h-6 px-1.5 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[var(--stator-fg-muted)] hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-[var(--stator-surface)] border border-dashed border-[var(--stator-border-control)] py-12 text-center text-xs text-[var(--stator-fg-muted)]">
              Open a PDF to inspect thumbnails, rotate pages, reorder, or split by page range.
            </div>
          )}
        </div>
      )}

      {/* MODE 3: PDF -> IMAGES */}
      {mode === 'to-images' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
          <input
            ref={imgInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadImgPdf(f);
              e.target.value = '';
            }}
          />
          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <Button variant="secondary" size="sm" onClick={() => imgInputRef.current?.click()}>
                <Upload className="w-3.5 h-3.5" />
                <span>{imgPdfFile ? 'Change PDF' : 'Select PDF'}</span>
              </Button>
              {imgPdfFile && (
                <span className="text-xs font-mono text-[var(--stator-fg-muted)]">
                  {imgPdfFile.name} · {imgTotalPages} page(s)
                </span>
              )}
            </div>

            {renderedImages.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[420px] overflow-y-auto">
                {renderedImages.map((img) => (
                  <div
                    key={img.name}
                    className="rounded-lg border border-[var(--stator-border)] bg-[var(--stator-surface-2)] p-2 space-y-1.5"
                  >
                    <img
                      src={img.url}
                      alt={img.name}
                      className="w-full aspect-[3/4] object-contain bg-white rounded"
                    />
                    <a
                      href={img.url}
                      download={img.name}
                      className="block text-[10px] font-mono text-[var(--stator-fg)] truncate hover:underline"
                    >
                      {img.name}
                    </a>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[var(--stator-border-control)] py-14 text-center text-xs text-[var(--stator-fg-muted)]">
                Render any PDF page range into crisp PNG, JPEG, or WebP images locally.
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                  Page Range (e.g. 1-5, 8)
                </label>
                <input
                  type="text"
                  value={imgRangeExpr}
                  onChange={(e) => setImgRangeExpr(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] font-mono text-xs text-[var(--stator-fg)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                  Output Format
                </label>
                <SegmentedControl
                  layoutId="stator-pdf-img-mime"
                  ariaLabel="PDF raster image format"
                  size="xs"
                  fullWidth
                  value={imgMime}
                  onChange={setImgMime}
                  options={[
                    { value: 'image/png', label: 'PNG' },
                    { value: 'image/jpeg', label: 'JPEG' },
                    { value: 'image/webp', label: 'WebP' },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                  Resolution Scale
                </label>
                <SegmentedControl
                  layoutId="stator-pdf-img-scale"
                  ariaLabel="PDF raster resolution scale"
                  size="xs"
                  fullWidth
                  value={String(imgScale)}
                  onChange={(v) => setImgScale(Number(v) as 1 | 2)}
                  options={[
                    { value: '1', label: 'Standard (1×)' },
                    { value: '2', label: 'Retina (2×)' },
                  ]}
                />
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
              <Button
                variant="primary"
                disabled={!imgPdfFile || renderingImgs}
                onClick={() => void handleRenderImages()}
                className="w-full"
              >
                {renderingImgs ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Rendering ({imgProgress}%)…</span>
                  </>
                ) : (
                  <span>Render Pages</span>
                )}
              </Button>
              {imgZip && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const url = URL.createObjectURL(imgZip.blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = imgZip.filename;
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 4000);
                    playUiSound('success');
                  }}
                  className="w-full"
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>Download All as ZIP</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODE 4: SIGN, STAMP & WATERMARK PDF */}
      {mode === 'sign-watermark' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_330px] gap-5">
          <input
            ref={signInputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setSignPdfFile(f);
                sharedMedia?.registerFiles([f], true);
                playUiSound('click');
              }
              e.target.value = '';
            }}
          />

          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="secondary" size="sm" onClick={() => signInputRef.current?.click()}>
                <Upload className="w-3.5 h-3.5" />
                <span>{signPdfFile ? 'Change PDF' : 'Select PDF to Sign'}</span>
              </Button>
              {signPdfFile && (
                <span className="text-xs font-mono text-[var(--stator-fg-muted)] truncate max-w-[260px]">
                  {signPdfFile.name} ({(signPdfFile.size / 1024).toFixed(1)} KB)
                </span>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5">
                  <PenTool className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
                  Freehand Signature Pad
                </span>
                <div className="flex items-center gap-2">
                  {['#111827', '#1D4ED8', '#0F766E'].map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Ink ${hex}`}
                      onClick={() => setSigInkColor(hex)}
                      style={{ backgroundColor: hex }}
                      className={`w-4 h-4 rounded-full cursor-pointer ${
                        sigInkColor === hex ? 'ring-2 ring-[var(--stator-fg)] ring-offset-1' : ''
                      }`}
                    />
                  ))}
                  <button
                    type="button"
                    onClick={clearSignaturePad}
                    className="text-xs text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Eraser className="w-3 h-3" /> Clear
                  </button>
                </div>
              </div>
              <canvas
                ref={sigCanvasRef}
                width={560}
                height={170}
                onPointerDown={handleSigDown}
                onPointerMove={handleSigMove}
                onPointerUp={handleSigUp}
                onPointerLeave={handleSigUp}
                className="w-full h-[170px] rounded-xl bg-white border border-[var(--stator-border-strong)] cursor-crosshair touch-none"
              />
              <p className="text-[11px] text-[var(--stator-fg-muted)]">
                Draw your signature above with mouse, trackpad, or stylus. Transparent ink is embedded locally via pdf-lib.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--stator-border)]">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                  Approval / Date Stamp
                </label>
                <input
                  type="text"
                  value={stampText}
                  onChange={(e) => setStampText(e.target.value)}
                  placeholder="e.g. Approved 2026-12-05"
                  className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                  Diagonal Watermark Text (Optional)
                </label>
                <input
                  type="text"
                  value={watermarkText}
                  onChange={(e) => setWatermarkText(e.target.value)}
                  placeholder="e.g. CONFIDENTIAL · DRAFT"
                  className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                />
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                  Apply Signature To
                </label>
                <SegmentedControl
                  layoutId="stator-pdf-sig-pages"
                  ariaLabel="Signature page placement"
                  size="xs"
                  fullWidth
                  value={sigPlacement}
                  onChange={setSigPlacement}
                  options={[
                    { value: 'first', label: 'First Page' },
                    { value: 'last', label: 'Last Page' },
                    { value: 'all', label: 'All Pages' },
                  ]}
                />
              </div>
              <PrecisionSlider
                label="Horizontal Position (X)"
                value={Math.round(sigXFrac * 100)}
                min={5}
                max={80}
                step={1}
                unit="%"
                onChange={(v) => setSigXFrac(v / 100)}
              />
              <PrecisionSlider
                label="Vertical Position (Bottom)"
                value={Math.round(sigYFrac * 100)}
                min={4}
                max={85}
                step={1}
                unit="%"
                onChange={(v) => setSigYFrac(v / 100)}
              />
              <PrecisionSlider
                label="Signature Width"
                value={Math.round(sigWidthFrac * 100)}
                min={12}
                max={48}
                step={1}
                unit="%"
                onChange={(v) => setSigWidthFrac(v / 100)}
              />
              {watermarkText.trim() && (
                <>
                  <PrecisionSlider
                    label="Watermark Opacity"
                    value={watermarkOpacity}
                    min={6}
                    max={45}
                    step={1}
                    unit="%"
                    onChange={setWatermarkOpacity}
                  />
                  <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
                    <span>Tile Watermark Across Page</span>
                    <ToggleSwitch
                      checked={watermarkTiled}
                      onChange={setWatermarkTiled}
                      ariaLabel="Tile Watermark Across Page"
                    />
                  </div>
                </>
              )}
            </div>

            <Button
              variant="primary"
              disabled={!signPdfFile || signingPdf || (!sigHasStrokes && !stampText.trim() && !watermarkText.trim())}
              onClick={() => void handleApplySignWatermark()}
              className="w-full"
            >
              {signingPdf ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Stamping PDF…</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Sign &amp; Download PDF</span>
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* MODE 5: IMAGES -> PDF COMPOSER */}
      {mode === 'images-to-pdf' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
          <input
            ref={deckInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/avif"
            multiple
            className="hidden"
            onChange={(e) => {
              const list = Array.from(e.target.files || []);
              if (list.length > 0) addDeckImages(list);
              e.target.value = '';
            }}
          />

          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <Button variant="secondary" size="sm" onClick={() => deckInputRef.current?.click()}>
                <Upload className="w-3.5 h-3.5" />
                <span>Add Images</span>
              </Button>
              {deckImages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    deckImages.forEach((d) => URL.revokeObjectURL(d.previewUrl));
                    setDeckImages([]);
                  }}
                  className="text-xs text-[var(--stator-fg-muted)] hover:text-red-500 cursor-pointer"
                >
                  Clear All
                </button>
              )}
            </div>

            {deckImages.length === 0 ? (
              <div
                onClick={() => deckInputRef.current?.click()}
                className="rounded-lg border border-dashed border-[var(--stator-border-control)] py-14 text-center space-y-2 cursor-pointer"
              >
                <ImageIcon className="w-6 h-6 mx-auto text-[var(--stator-fg-muted)]" />
                <p className="text-xs font-medium text-[var(--stator-fg)]">
                  Select multiple PNG, JPEG, or WebP images to compile into a clean multi-page PDF
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[380px] overflow-y-auto">
                {deckImages.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono text-[10px] text-[var(--stator-fg-muted)] w-4">
                        {idx + 1}.
                      </span>
                      <img
                        src={item.previewUrl}
                        alt={item.file.name}
                        className="w-9 h-9 rounded object-cover border border-[var(--stator-border)] shrink-0"
                      />
                      <span className="truncate font-medium text-[var(--stator-fg)]">
                        {item.file.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          setDeckImages((prev) => {
                            const next = [...prev];
                            [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                            return next;
                          })
                        }
                        className="p-1 text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === deckImages.length - 1}
                        onClick={() =>
                          setDeckImages((prev) => {
                            const next = [...prev];
                            [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                            return next;
                          })
                        }
                        className="p-1 text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          URL.revokeObjectURL(item.previewUrl);
                          setDeckImages((prev) => prev.filter((d) => d.id !== item.id));
                        }}
                        className="p-1 text-[var(--stator-fg-muted)] hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                  Page Size
                </label>
                <SegmentedControl
                  layoutId="stator-img2pdf-size"
                  ariaLabel="PDF page size"
                  size="xs"
                  fullWidth
                  value={pdfPageSize}
                  onChange={setPdfPageSize}
                  options={[
                    { value: 'a4', label: 'A4' },
                    { value: 'letter', label: 'Letter' },
                    { value: 'fit', label: 'Fit Image' },
                  ]}
                />
              </div>

              {pdfPageSize !== 'fit' && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                    Orientation
                  </label>
                  <SegmentedControl
                    layoutId="stator-img2pdf-orient"
                    ariaLabel="PDF page orientation"
                    size="xs"
                    fullWidth
                    value={pdfOrientation}
                    onChange={setPdfOrientation}
                    options={[
                      { value: 'portrait', label: 'Portrait' },
                      { value: 'landscape', label: 'Landscape' },
                    ]}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                  Image Scaling
                </label>
                <SegmentedControl
                  layoutId="stator-img2pdf-fit"
                  ariaLabel="PDF image fit"
                  size="xs"
                  fullWidth
                  value={pdfFitMode}
                  onChange={setPdfFitMode}
                  options={[
                    { value: 'contain', label: 'Contain' },
                    { value: 'cover', label: 'Cover' },
                  ]}
                />
              </div>

              <PrecisionSlider
                label="Page Margin"
                value={pdfMarginPt}
                min={0}
                max={72}
                step={4}
                unit="pt"
                onChange={setPdfMarginPt}
              />
            </div>

            <Button
              variant="primary"
              disabled={deckImages.length === 0 || buildingPdf}
              onClick={() => void handleBuildImagesPdf()}
              className="w-full"
            >
              {buildingPdf ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Building PDF…</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Build &amp; Download PDF ({deckImages.length}p)</span>
                </>
              )}
            </Button>
          </div>
        </div>
      )}
    </LabDropZone>
  );
};
