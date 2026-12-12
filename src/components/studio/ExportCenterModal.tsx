import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  X,
  Download,
  FolderOutput,
  Archive,
  Play,
  RotateCcw,
  AlertCircle,
  Loader2,
  Film,
  Clock,
  FileText,
  Tag,
} from 'lucide-react';
import { DEFAULT_PRESET_SETTINGS, QueueItem } from '../../types/queue.ts';
import { STATOR_SPRING, STATOR_TRANSITION } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { ffmpegManager } from '../../utils/ffmpegManager.ts';
import { BatchRenameRule, DEFAULT_BATCH_RENAME_RULE } from '../../utils/batchRename.ts';
import { AnimatedCheckmark, ProgressBar } from '../ui/Primitives.tsx';
import { ImagesToPdfModal } from './ImagesToPdfModal.tsx';
import { BatchRenamePanel } from './BatchRenamePanel.tsx';
import { useDialogFocusTrap } from '../../hooks/useDialogFocusTrap.ts';

export interface ExportCenterModalProps {
  isOpen: boolean;
  onClose: () => void;
  queue: QueueItem[];
  filenameTemplate: string;
  onUpdateFilenameTemplate: (tmpl: string) => void;
  batchRenameRule?: BatchRenameRule;
  onChangeBatchRenameRule?: (rule: BatchRenameRule) => void;
  onApplyBatchRename?: (rule: BatchRenameRule) => void;
  onConvertAll: () => void;
  onRetryItem: (id: string) => void;
  onExportZip: (preserveFolders?: boolean) => void;
  onExportFolder: (preserveFolders?: boolean) => void;
  onToast: (msg: string) => void;
}

export const ExportCenterModal: React.FC<ExportCenterModalProps> = ({
  isOpen,
  onClose,
  queue,
  filenameTemplate,
  onUpdateFilenameTemplate,
  batchRenameRule,
  onChangeBatchRenameRule,
  onApplyBatchRename,
  onConvertAll,
  onRetryItem,
  onExportZip,
  onExportFolder,
  onToast,
}) => {
  const [multiResBusy, setMultiResBusy] = useState<string | null>(null);
  const [multiResPct, setMultiResPct] = useState(0);
  const [selectedVideoId, setSelectedVideoId] = useState<string>('');
  const [selectedResolutions, setSelectedResolutions] = useState<
    Array<'4K' | '1080p' | '720p' | '480p'>
  >(['1080p', '720p', '480p']);
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [showBatchRename, setShowBatchRename] = useState(false);
  const [localRenameRule, setLocalRenameRule] = useState<BatchRenameRule>(DEFAULT_BATCH_RENAME_RULE);
  const [preserveFolders, setPreserveFolders] = useState(true);
  const dialogRef = useRef<HTMLDivElement>(null);
  const multiResCancelledRef = useRef(false);
  const effectiveRenameRule = batchRenameRule || localRenameRule;
  const handleRenameRuleChange = onChangeBatchRenameRule || setLocalRenameRule;

  useDialogFocusTrap({
    isOpen,
    containerRef: dialogRef,
    onClose,
    disabled: showPdfModal,
  });

  const readyItems = queue.filter((i) => (i.status === 'ready' || i.status === 'error') && !i.needsReconnect);
  const convertingItems = queue.filter((i) => i.status === 'converting');
  const completedItems = queue.filter((i) => i.status === 'completed');
  const videoItems = queue.filter((i) => i.typeCategory === 'video' && i.file);
  const imageItems = queue.filter((i) => i.typeCategory === 'image' && i.file);
  const hasNestedFolders = queue.some((i) => Boolean(i.relativePath && i.relativePath.includes('/')));
  const activeVideo =
    videoItems.find((v) => v.id === selectedVideoId) || videoItems[0] || null;

  const toggleRes = (res: '4K' | '1080p' | '720p' | '480p') => {
    setSelectedResolutions((prev) =>
      prev.includes(res)
        ? prev.length > 1
          ? prev.filter((r) => r !== res)
          : prev
        : [...prev, res]
    );
  };

  const handleMultiResExport = async () => {
    if (!activeVideo?.file || selectedResolutions.length === 0) return;
    multiResCancelledRef.current = false;
    try {
      setMultiResBusy('Preparing local video engine…');
      setMultiResPct(4);
      const out = await ffmpegManager.exportMultiResolutionZip(
        activeVideo.file,
        selectedResolutions,
        activeVideo.presetSettings || DEFAULT_PRESET_SETTINGS,
        (label, pct) => {
          setMultiResBusy(`${label} · ${pct}%`);
          setMultiResPct(pct);
        }
      );
      if (multiResCancelledRef.current) {
        URL.revokeObjectURL(out.url);
        return;
      }
      const a = document.createElement('a');
      a.href = out.url;
      a.download = out.filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(out.url), 10000);
      onToast(`Exported ${out.filename}`);
    } catch (err: any) {
      if (!multiResCancelledRef.current) {
        onToast(err?.message || 'Multi-resolution ZIP export failed');
      }
    } finally {
      setMultiResBusy(null);
      setMultiResPct(0);
    }
  };

  const handleCancelMultiRes = () => {
    multiResCancelledRef.current = true;
    setMultiResBusy(null);
    setMultiResPct(0);
    onToast('Cancelled multi-resolution ZIP export');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Export Center"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={STATOR_TRANSITION.overlay}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-[3px]"
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            initial={{ opacity: 0, y: 12, scale: 0.975 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={STATOR_SPRING.sheet}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border-strong)] stator-modal-sheet overflow-hidden flex flex-col max-h-[86vh]"
          >
            <div className="px-5 py-3.5 border-b border-[var(--stator-border)] flex items-center justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[var(--stator-fg)]">Export Center</h2>
                <p className="text-xs font-mono tabular-nums text-[var(--stator-fg-subtle)]">
                  {completedItems.length} completed · {convertingItems.length} active · {readyItems.length} pending
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Export Center"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

        {/* Naming Template & Multi-Res Tool */}
        <div className="px-5 py-3.5 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)]/40 space-y-3">
          <div className="space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label
                htmlFor="stator-output-naming-pattern"
                className="text-xs font-medium text-[var(--stator-fg)]"
              >
                Default Naming Pattern
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  id="stator-output-naming-pattern"
                  type="text"
                  value={filenameTemplate}
                  onChange={(e) => onUpdateFilenameTemplate(e.target.value)}
                  className="h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] w-44"
                />
                {['{name}', '{name}_stator', '{name}_{format}'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onUpdateFilenameTemplate(preset)}
                    className="hidden sm:inline-flex items-center h-8 px-2 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-[11px] font-mono text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
                {onApplyBatchRename && (
                  <button
                    type="button"
                    aria-expanded={showBatchRename}
                    onClick={() => setShowBatchRename((v) => !v)}
                    className={`h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      showBatchRename
                        ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-transparent'
                        : 'bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border-[var(--stator-border-control)] text-[var(--stator-fg)]'
                    }`}
                  >
                    <Tag className="w-3 h-3" />
                    <span>Batch Rename</span>
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] text-[var(--stator-fg-subtle)]">
              Applies to newly queued files. Applying Batch Rename overrides individual filenames shown below.
            </p>
          </div>

          {showBatchRename && onApplyBatchRename && (
            <div className="pt-2.5 border-t border-[var(--stator-border)]">
              <BatchRenamePanel
                compact
                queue={queue}
                rule={effectiveRenameRule}
                onChangeRule={handleRenameRuleChange}
                onApplyRename={onApplyBatchRename}
              />
            </div>
          )}

          {activeVideo && (
            <div className="pt-2.5 border-t border-[var(--stator-border)] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-[var(--stator-fg-muted)] flex items-center gap-2 min-w-0">
                  <Film className="w-3.5 h-3.5 text-[var(--stator-fg)] shrink-0" />
                  <span>Multi-Resolution ZIP:</span>
                  {videoItems.length > 1 ? (
                    <select
                      aria-label="Select video for multi-resolution export"
                      value={activeVideo.id}
                      onChange={(e) => setSelectedVideoId(e.target.value)}
                      className="h-8 px-2 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] max-w-[200px]"
                    >
                      {videoItems.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <strong className="text-[var(--stator-fg)] truncate max-w-[200px]">
                      {activeVideo.name}
                    </strong>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(['4K', '1080p', '720p', '480p'] as const).map((res) => {
                    const checked = selectedResolutions.includes(res);
                    return (
                      <button
                        key={res}
                        type="button"
                        aria-pressed={checked}
                        onClick={() => toggleRes(res)}
                        className={`h-8 px-2.5 rounded-md border text-[11px] font-mono cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-transparent'
                            : 'bg-[var(--stator-surface)] border-[var(--stator-border-control)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                        }`}
                      >
                        {res}
                      </button>
                    );
                  })}
                  {multiResBusy ? (
                    <button
                      type="button"
                      onClick={handleCancelMultiRes}
                      className="h-8 px-3 rounded-md bg-[var(--stator-danger-soft)] text-[var(--stator-danger)] border border-[var(--stator-danger)]/35 text-xs font-medium shrink-0 cursor-pointer"
                    >
                      Cancel
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={selectedResolutions.length === 0}
                      onClick={handleMultiResExport}
                      className="h-8 px-3 rounded-md bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      Download ({selectedResolutions.length}) ZIP
                    </button>
                  )}
                </div>
              </div>
              {multiResBusy && (
                <div className="space-y-1" role="status" aria-live="polite">
                  <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                    <span>{multiResBusy}</span>
                    <span>{multiResPct}%</span>
                  </div>
                  <ProgressBar percent={multiResPct} active heightClass="h-1.5" />
                </div>
              )}
            </div>
          )}

          {imageItems.length >= 1 && (
            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[var(--stator-border)]">
              <div className="text-xs text-[var(--stator-fg-muted)] flex items-center gap-2 min-w-0">
                <FileText className="w-3.5 h-3.5 text-[var(--stator-fg)] shrink-0" />
                <span>
                  Compile <strong className="text-[var(--stator-fg)]">{imageItems.length}</strong>{' '}
                  {imageItems.length === 1 ? 'image' : 'images'} into a local multi-page PDF document
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowPdfModal(true)}
                className="h-7 px-3 rounded-md bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] shrink-0 cursor-pointer"
              >
                Images → PDF
              </button>
            </div>
          )}
        </div>

        {/* Queue Status List */}
        <div className="flex-1 overflow-y-auto divide-y divide-[var(--stator-border)]">
          {queue.length === 0 ? (
            <div className="py-12 text-center text-xs text-[var(--stator-fg-muted)]">
              No files staged in this Studio workspace yet.
            </div>
          ) : (
            queue.map((item) => (
              <div key={item.id} className="px-5 py-3 space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {item.status === 'completed' ? (
                      <span className="w-4 h-4 rounded-full bg-[var(--stator-success)]/15 text-[var(--stator-success)] inline-flex items-center justify-center shrink-0">
                        <AnimatedCheckmark className="w-3 h-3" />
                      </span>
                    ) : item.status === 'converting' ? (
                      <Loader2 className="w-4 h-4 text-[var(--stator-fg)] animate-spin shrink-0" />
                    ) : item.status === 'error' ? (
                      <AlertCircle className="w-4 h-4 text-[var(--stator-danger)] shrink-0" />
                    ) : (
                      <Clock className="w-4 h-4 text-[var(--stator-fg-subtle)] shrink-0" />
                    )}

                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--stator-fg)] truncate">
                        {preserveFolders && item.relativePath
                          ? item.relativePath.replace(/[^/]+$/, item.outputName || item.name)
                          : item.outputName || item.name}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-subtle)] truncate">
                        {item.targetFormat}
                        {item.engineUsed ? ` · ${item.engineUsed}` : ''}
                        {item.status === 'completed' && item.outputSizeFormatted
                          ? ` · ${item.outputSizeFormatted} · ${item.reductionBadge || ''}`
                          : item.status === 'converting'
                          ? ` · ${item.progress}% ${item.eta || ''}`
                          : item.status === 'error'
                          ? ` · ${item.errorMessage || 'Error'}`
                          : item.needsReconnect
                          ? ' · Reconnect needed'
                          : ' · Queued'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.status === 'completed' && item.outputUrl ? (
                      <a
                        href={item.outputUrl}
                        download={item.outputName || item.name}
                        onClick={() => playUiSound('click')}
                        className="h-7 px-2.5 rounded-md bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-[11px] font-medium inline-flex items-center gap-1 transition-all duration-150 active:scale-[0.985]"
                      >
                        <Download className="w-3 h-3" />
                        <span>Save</span>
                      </a>
                    ) : item.status === 'error' || item.status === 'ready' ? (
                      <button
                        type="button"
                        disabled={item.needsReconnect}
                        onClick={() => {
                          playUiSound('click');
                          onRetryItem(item.id);
                        }}
                        className="h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
                      >
                        {item.status === 'error' ? <RotateCcw className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                        <span>{item.status === 'error' ? 'Retry' : 'Convert'}</span>
                      </button>
                    ) : null}
                  </div>
                </div>
                {item.status === 'converting' && (
                  <ProgressBar percent={item.progress} active heightClass="h-1" />
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 border-t border-[var(--stator-border)] bg-[var(--stator-surface)] flex flex-wrap items-center justify-between gap-2">
          {readyItems.length > 0 ? (
            <button
              type="button"
              onClick={onConvertAll}
              className="h-9 px-4 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Convert Pending ({readyItems.length})</span>
            </button>
          ) : (
            <span className="text-xs text-[var(--stator-fg-muted)]">All eligible files converted</span>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {hasNestedFolders && (
              <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--stator-fg-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preserveFolders}
                  onChange={(e) => setPreserveFolders(e.target.checked)}
                  className="rounded border-[var(--stator-border-control)]"
                />
                <span>Preserve folder structure</span>
              </label>
            )}
            <button
              type="button"
              disabled={completedItems.length === 0}
              onClick={() => onExportFolder(preserveFolders)}
              className="h-9 px-3 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <FolderOutput className="w-3.5 h-3.5" />
              <span>Save to Folder</span>
            </button>
            <button
              type="button"
              disabled={completedItems.length === 0}
              onClick={() => onExportZip(preserveFolders)}
              className="h-9 px-3.5 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Download ZIP</span>
            </button>
            </div>
          </div>
          </motion.div>
          <ImagesToPdfModal
            open={showPdfModal}
            imageItems={imageItems}
            onClose={() => setShowPdfModal(false)}
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
};
