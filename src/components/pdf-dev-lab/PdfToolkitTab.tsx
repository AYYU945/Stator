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
} from 'lucide-react';
import {
  exportPdfPagesAsImages,
  mergePdfFiles,
  parsePageRangeExpression,
  PdfPageThumb,
  rebuildPdfPages,
  renderPdfThumbnails,
} from '../../utils/pdfToolsEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { Button, SegmentedControl } from '../ui/Primitives.tsx';

type PdfMode = 'merge' | 'organize' | 'to-images';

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

  const mergeInputRef = useRef<HTMLInputElement>(null);
  const orgInputRef = useRef<HTMLInputElement>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);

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

  const loadOrgPdf = async (file: File) => {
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

  const loadImgPdf = async (file: File) => {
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          layoutId="stator-pdf-submode"
          ariaLabel="PDF toolkit mode"
          size="xs"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'merge', label: 'Merge PDFs' },
            { value: 'organize', label: 'Split / Reorder / Rotate' },
            { value: 'to-images', label: 'PDF → Images' },
          ]}
        />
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
              if (list.length > 0) setMergeFiles((prev) => [...prev, ...list]);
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
    </div>
  );
};
