import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  FileText,
  ArrowUp,
  ArrowDown,
  Download,
  Loader2,
  Check,
  AlertCircle,
} from 'lucide-react';
import { formatFileSize, QueueItem } from '../../types/queue.ts';
import {
  buildImagesToPdf,
  PdfFitMode,
  PdfMarginPreset,
  PdfOrientation,
  PdfPageSize,
} from '../../utils/pdfExporter.ts';
import { useDialogFocusTrap } from '../../hooks/useDialogFocusTrap.ts';

interface ImagesToPdfModalProps {
  open: boolean;
  imageItems: QueueItem[];
  onClose: () => void;
}

export const ImagesToPdfModal: React.FC<ImagesToPdfModalProps> = ({
  open,
  imageItems,
  onClose,
}) => {
  const [orderedIds, setOrderedIds] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [pageSize, setPageSize] = useState<PdfPageSize>('a4');
  const [orientation, setOrientation] = useState<PdfOrientation>('auto');
  const [margin, setMargin] = useState<PdfMarginPreset>('small');
  const [fitMode, setFitMode] = useState<PdfFitMode>('contain');
  const [filename, setFilename] = useState('stator_document.pdf');
  const [isBuilding, setIsBuilding] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    url: string;
    filename: string;
    pageCount: number;
    sizeBytes: number;
  } | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap({
    isOpen: open,
    containerRef: dialogRef,
    onClose: isBuilding ? undefined : onClose,
  });

  useEffect(() => {
    if (!open) return;
    const ids = imageItems.map((i) => i.id);
    setOrderedIds(ids);
    setSelectedIds(new Set(ids));
    setError(null);
    setProgress(0);
    setProgressLabel('');
    if (result?.url) {
      URL.revokeObjectURL(result.url);
    }
    setResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, imageItems.length]);

  useEffect(() => {
    return () => {
      if (result?.url) {
        URL.revokeObjectURL(result.url);
      }
    };
  }, [result]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBuilding) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isBuilding, onClose]);

  const itemMap = useMemo(() => new Map(imageItems.map((i) => [i.id, i])), [imageItems]);

  const orderedItems = useMemo(
    () => orderedIds.map((id) => itemMap.get(id)).filter((i): i is QueueItem => Boolean(i)),
    [orderedIds, itemMap]
  );

  const selectedItems = useMemo(
    () => orderedItems.filter((i) => selectedIds.has(i.id)),
    [orderedItems, selectedIds]
  );

  if (!open) return null;

  const moveItem = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= orderedIds.length) return;
    const copy = [...orderedIds];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    setOrderedIds(copy);
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleGenerate = async () => {
    if (selectedItems.length === 0 || isBuilding) return;
    setIsBuilding(true);
    setError(null);
    if (result?.url) URL.revokeObjectURL(result.url);
    setResult(null);

    try {
      const files: File[] = selectedItems
        .map((item) => {
          if (item.outputBlob && item.status === 'completed') {
            return new File([item.outputBlob], item.outputName || item.name, {
              type: item.outputBlob.type || item.file?.type || 'image/png',
            });
          }
          return item.file;
        })
        .filter((f): f is File => Boolean(f));

      const pdf = await buildImagesToPdf(
        files,
        { pageSize, orientation, margin, fitMode, filename },
        (pct, label) => {
          setProgress(pct);
          setProgressLabel(label);
        }
      );

      setResult({
        url: pdf.url,
        filename: pdf.filename,
        pageCount: pdf.pageCount,
        sizeBytes: pdf.sizeBytes,
      });

      // Trigger immediate local download
      const a = document.createElement('a');
      a.href = pdf.url;
      a.download = pdf.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (err: any) {
      setError(err?.message || 'Failed to build PDF locally.');
    } finally {
      setIsBuilding(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-[3px] p-4"
      onClick={() => !isBuilding && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label="Export Images to PDF"
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-[var(--stator-surface)] border border-[var(--stator-border-strong)] rounded-xl stator-modal-sheet overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[var(--stator-border)] flex items-center justify-between bg-[var(--stator-bg)]">
          <div className="flex items-center gap-2.5">
            <FileText className="w-4 h-4 text-[var(--stator-fg)]" />
            <div>
              <h2 className="text-[15px] font-semibold text-[var(--stator-fg)]">
                Export Images to PDF
              </h2>
              <p className="text-xs text-[var(--stator-fg-muted)]">
                100% local multi-page PDF assembly in browser memory. Uses converted outputs when ready.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isBuilding}
            aria-label="Close PDF exporter"
            className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] disabled:opacity-40 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Page & layout controls */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6B6D72] dark:text-[#8E9196] mb-1.5">
                Page Size
              </label>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(e.target.value as PdfPageSize)}
                className="w-full h-9 px-2.5 rounded-md border border-[#DCDAD5] dark:border-[#2E3036] bg-white dark:bg-[#141518] text-[12px] text-[#292A2D] dark:text-[#F4F3F0]"
              >
                <option value="a4">A4 (210 × 297 mm)</option>
                <option value="letter">US Letter</option>
                <option value="fit">Fit to Image</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6B6D72] dark:text-[#8E9196] mb-1.5">
                Orientation
              </label>
              <select
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as PdfOrientation)}
                disabled={pageSize === 'fit'}
                className="w-full h-9 px-2.5 rounded-md border border-[#DCDAD5] dark:border-[#2E3036] bg-white dark:bg-[#141518] text-[12px] text-[#292A2D] dark:text-[#F4F3F0] disabled:opacity-40"
              >
                <option value="auto">Auto per image</option>
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6B6D72] dark:text-[#8E9196] mb-1.5">
                Margin
              </label>
              <select
                value={margin}
                onChange={(e) => setMargin(e.target.value as PdfMarginPreset)}
                className="w-full h-9 px-2.5 rounded-md border border-[#DCDAD5] dark:border-[#2E3036] bg-white dark:bg-[#141518] text-[12px] text-[#292A2D] dark:text-[#F4F3F0]"
              >
                <option value="none">None (0 pt)</option>
                <option value="small">Small (24 pt)</option>
                <option value="medium">Medium (48 pt)</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6B6D72] dark:text-[#8E9196] mb-1.5">
                Image Fit
              </label>
              <select
                value={fitMode}
                onChange={(e) => setFitMode(e.target.value as PdfFitMode)}
                disabled={pageSize === 'fit'}
                className="w-full h-9 px-2.5 rounded-md border border-[#DCDAD5] dark:border-[#2E3036] bg-white dark:bg-[#141518] text-[12px] text-[#292A2D] dark:text-[#F4F3F0] disabled:opacity-40"
              >
                <option value="contain">Contain (Full image)</option>
                <option value="cover">Cover (Fill page)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#6B6D72] dark:text-[#8E9196] mb-1.5">
              Output Filename
            </label>
            <input
              type="text"
              value={filename}
              onChange={(e) => setFilename(e.target.value)}
              placeholder="stator_document.pdf"
              className="w-full h-9 px-3 rounded-md border border-[#DCDAD5] dark:border-[#2E3036] bg-white dark:bg-[#141518] text-[13px] font-mono text-[#292A2D] dark:text-[#F4F3F0]"
            />
          </div>

          {/* Page order list */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B6D72] dark:text-[#8E9196]">
                Pages ({selectedItems.length} of {orderedItems.length} selected)
              </span>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set(orderedIds))}
                  className="text-[#292A2D] dark:text-[#F4F3F0] hover:underline"
                >
                  Select all
                </button>
                <span className="text-[#DCDAD5] dark:text-[#2E3036]">|</span>
                <button
                  type="button"
                  onClick={() => setSelectedIds(new Set())}
                  className="text-[#6B6D72] dark:text-[#8E9196] hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>

            {orderedItems.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-[#DCDAD5] dark:border-[#2E3036] rounded-lg text-[13px] text-[#6B6D72]">
                Add one or more images to the Studio queue to assemble a PDF.
              </div>
            ) : (
              <div className="border border-[#E6E5E1] dark:border-[#24262A] rounded-lg divide-y divide-[#EFECE7] dark:divide-[#202226] max-h-60 overflow-y-auto">
                {orderedItems.map((item, idx) => {
                  const checked = selectedIds.has(item.id);
                  return (
                    <div
                      key={item.id}
                      className={`px-3 py-2 flex items-center gap-3 text-[12px] ${
                        checked
                          ? 'bg-white dark:bg-[#18191B]'
                          : 'bg-[#FAF9F7] dark:bg-[#131417] opacity-60'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(item.id)}
                        className="rounded border-[#DCDAD5]"
                      />
                      <span className="w-5 text-[11px] font-mono tabular-nums text-[#6B6D72]">
                        {idx + 1}
                      </span>
                      {item.previewUrl ? (
                        <img
                          src={item.previewUrl}
                          alt=""
                          className="w-8 h-8 rounded object-cover border border-[#E6E5E1] dark:border-[#2A2C30] shrink-0"
                        />
                      ) : null}
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-[#292A2D] dark:text-[#F4F3F0]">
                          {item.name}
                        </div>
                        <div className="text-[11px] font-mono text-[#6B6D72] dark:text-[#8E9196]">
                          {item.dimensions || 'Image'} · {formatFileSize(item.sizeBytes ?? 0)}
                          {item.status === 'completed' ? ' · Using processed output' : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => moveItem(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Move page up"
                          className="p-1 rounded hover:bg-[#F3F2EE] dark:hover:bg-[#222428] disabled:opacity-30"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveItem(idx, 1)}
                          disabled={idx === orderedItems.length - 1}
                          aria-label="Move page down"
                          className="p-1 rounded hover:bg-[#F3F2EE] dark:hover:bg-[#222428] disabled:opacity-30"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {isBuilding && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-[12px]">
                <span className="text-[#6B6D72] dark:text-[#989A9F]">{progressLabel}</span>
                <span className="font-mono tabular-nums text-[#292A2D] dark:text-[#F4F3F0]">
                  {progress}%
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#EFECE7] dark:bg-[#24262A] overflow-hidden">
                <div
                  className="h-full bg-[#292A2D] dark:bg-[#F4F3F0] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg border border-[#F6C8D0] dark:border-[#53232D] bg-[#FFF5F5] dark:bg-[#231518] text-[12px] text-[#D92D4B] dark:text-[#FB7185] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {result && (
            <div className="p-3 rounded-lg border border-[#CBEAD9] dark:border-[#214536] bg-[#F5FBF8] dark:bg-[#13221C] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[12px] text-emerald-800 dark:text-emerald-300">
                <Check className="w-4 h-4 shrink-0" />
                <span>
                  Built <strong>{result.filename}</strong> ({result.pageCount}{' '}
                  {result.pageCount === 1 ? 'page' : 'pages'}, {formatFileSize(result.sizeBytes)})
                </span>
              </div>
              <a
                href={result.url}
                download={result.filename}
                className="px-2.5 py-1 rounded bg-[#292A2D] text-white dark:bg-[#F4F3F0] dark:text-[#101112] text-[11px] font-semibold flex items-center gap-1"
              >
                <Download className="w-3 h-3" />
                Download again
              </a>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[#E6E5E1] dark:border-[#24262A] bg-[#FAF9F7] dark:bg-[#141518] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            disabled={isBuilding}
            className="px-3.5 py-2 rounded-md border border-[#DCDAD5] dark:border-[#2E3036] text-[12px] font-medium text-[#292A2D] dark:text-[#F4F3F0] hover:bg-[#F3F2EE] dark:hover:bg-[#222428] disabled:opacity-40"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={selectedItems.length === 0 || isBuilding}
            className="px-4 py-2 rounded-md bg-[#292A2D] text-white dark:bg-[#F4F3F0] dark:text-[#101112] text-[12px] font-semibold hover:opacity-90 disabled:opacity-40 flex items-center gap-2"
          >
            {isBuilding ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Building PDF…
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                Export {selectedItems.length} {selectedItems.length === 1 ? 'Page' : 'Pages'} as PDF
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
