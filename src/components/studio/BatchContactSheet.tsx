import React, { useMemo } from 'react';
import { motion } from 'motion/react';
import {
  CheckSquare,
  Square,
  Image as ImageIcon,
  Video as VideoIcon,
  Music,
  Play,
  Download,
  Trash2,
  SlidersHorizontal,
  Loader2,
  AlertCircle,
  Check,
} from 'lucide-react';
import {
  DEFAULT_PRESET_SETTINGS,
  QueueItem,
  TARGET_FORMAT_OPTIONS,
} from '../../types/queue.ts';
import { estimateOutputSize } from '../../lib/studioFeedback.ts';
import { STATOR_SPRING, useStatorReducedMotion } from '../../lib/motion.ts';
import { AnimatedCheckmark, ProgressBar } from '../ui/Primitives.tsx';

export interface BatchContactSheetProps {
  queue: QueueItem[];
  activeItemId: string | null;
  selectedIds: string[];
  onToggleSelect: (id: string) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onSelectActiveItem: (id: string) => void;
  onUpdateTargetFormat: (id: string, fmt: string) => void;
  onBulkSetFormat: (ids: string[], fmt: string) => void;
  onApplyActivePresetToSelected?: (ids: string[]) => void;
  onConvertSelected: (ids: string[]) => void;
  onRemoveSelected: (ids: string[]) => void;
  onStartConversion: (id: string) => void;
  onRemoveItem: (id: string) => void;
}

export const BatchContactSheet: React.FC<BatchContactSheetProps> = ({
  queue,
  activeItemId,
  selectedIds,
  onToggleSelect,
  onSelectAll,
  onClearSelection,
  onSelectActiveItem,
  onUpdateTargetFormat,
  onBulkSetFormat,
  onApplyActivePresetToSelected,
  onConvertSelected,
  onRemoveSelected,
  onStartConversion,
  onRemoveItem,
}) => {
  const reducedMotion = useStatorReducedMotion();
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedItems = useMemo(
    () => queue.filter((item) => selectedSet.has(item.id)),
    [queue, selectedSet]
  );

  const allSelected = queue.length > 0 && selectedItems.length === queue.length;

  const commonFormats = useMemo(() => {
    if (selectedItems.length === 0) return [];
    const categories = new Set(selectedItems.map((i) => i.typeCategory));
    if (categories.size === 1) {
      const cat = Array.from(categories)[0];
      return TARGET_FORMAT_OPTIONS[cat] || [];
    }
    return [];
  }, [selectedItems]);

  const readySelectedCount = selectedItems.filter(
    (i) => (i.status === 'ready' || i.status === 'error') && !i.needsReconnect
  ).length;

  return (
    <div className="space-y-3 p-4" data-batch-contact-sheet="true">
      {/* Contextual Bulk Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={allSelected ? onClearSelection : onSelectAll}
            className="h-8 px-2.5 rounded-md bg-[var(--stator-surface)] hover:bg-[var(--stator-border)]/50 border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {allSelected ? (
              <CheckSquare className="w-3.5 h-3.5" />
            ) : (
              <Square className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
            )}
            <span>{allSelected ? 'Clear selection' : 'Select all'}</span>
          </button>

          <span className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
            {selectedItems.length > 0
              ? `${selectedItems.length} of ${queue.length} selected`
              : `${queue.length} ${queue.length === 1 ? 'file' : 'files'} in sheet`}
          </span>
        </div>

        {selectedItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5" data-bulk-actions="active">
            {commonFormats.length > 0 && (
              <select
                defaultValue=""
                aria-label="Set format for selected files"
                onChange={(e) => {
                  if (e.target.value) {
                    onBulkSetFormat(
                      selectedItems.map((i) => i.id),
                      e.target.value
                    );
                  }
                  e.target.value = '';
                }}
                className="h-8 px-2 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] cursor-pointer"
              >
                <option value="">Format → …</option>
                {commonFormats.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    Set {fmt}
                  </option>
                ))}
              </select>
            )}

            {onApplyActivePresetToSelected && activeItemId && (
              <button
                type="button"
                onClick={() => onApplyActivePresetToSelected(selectedItems.map((i) => i.id))}
                className="h-8 px-2.5 rounded-md bg-[var(--stator-surface)] hover:bg-[var(--stator-border)]/50 border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Apply active preset</span>
              </button>
            )}

            {readySelectedCount > 0 && (
              <button
                type="button"
                onClick={() => onConvertSelected(selectedItems.map((i) => i.id))}
                className="h-8 px-2.5 rounded-md bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>Convert ({readySelectedCount})</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onRemoveSelected(selectedItems.map((i) => i.id))}
              className="h-8 px-2.5 rounded-md bg-[var(--stator-surface)] hover:bg-[var(--stator-danger-soft)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-danger)] inline-flex items-center gap-1 cursor-pointer transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              <span>Remove</span>
            </button>
          </div>
        )}
      </div>

      {/* Contact Sheet Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
        {queue.map((item) => {
          const isSelected = selectedSet.has(item.id);
          const isActive = activeItemId === item.id;
          const formats = TARGET_FORMAT_OPTIONS[item.typeCategory] || [];
          const preset = item.presetSettings || DEFAULT_PRESET_SETTINGS;
          const estimate =
            item.status !== 'completed' ? estimateOutputSize(item, preset) : null;
          const thumbSrc =
            item.typeCategory === 'image' ? item.outputUrl || item.previewUrl : undefined;

          return (
            <motion.div
              key={item.id}
              layout={reducedMotion ? false : 'position'}
              transition={STATOR_SPRING.reorder}
              data-contact-card={item.id}
              className={`group rounded-xl border bg-[var(--stator-surface)] overflow-hidden transition-colors flex flex-col ${
                isActive
                  ? 'border-[var(--stator-fg)] ring-1 ring-[var(--stator-fg)]/20'
                  : isSelected
                  ? 'border-[var(--stator-border-strong)] bg-[var(--stator-surface-2)]/50'
                  : 'border-[var(--stator-border)] hover:border-[var(--stator-border-strong)]'
              }`}
            >
              {/* Thumbnail Stage */}
              <div className="relative aspect-[16/10] bg-[var(--stator-surface-2)] border-b border-[var(--stator-border)] flex items-center justify-center overflow-hidden">
                <button
                  type="button"
                  onClick={() => onSelectActiveItem(item.id)}
                  aria-label={`Open ${item.name} in Studio canvas`}
                  aria-pressed={isActive}
                  className="w-full h-full flex items-center justify-center cursor-pointer"
                >
                  {thumbSrc ? (
                    <img
                      src={thumbSrc}
                      alt={item.name}
                      className="w-full h-full object-contain bg-[var(--stator-stage)]"
                      loading="lazy"
                    />
                  ) : item.typeCategory === 'video' ? (
                    <div className="flex flex-col items-center gap-1.5 text-[var(--stator-fg-subtle)]">
                      <VideoIcon className="w-7 h-7" />
                      <span className="text-[11px] font-mono">{item.duration || 'Video'}</span>
                    </div>
                  ) : item.typeCategory === 'audio' ? (
                    <div className="flex flex-col items-center gap-1.5 text-[var(--stator-fg-subtle)]">
                      <Music className="w-7 h-7" />
                      <span className="text-[11px] font-mono">{item.duration || 'Audio'}</span>
                    </div>
                  ) : (
                    <ImageIcon className="w-7 h-7 text-[var(--stator-fg-subtle)]" />
                  )}
                </button>

                {/* Multi-Select Checkbox */}
                <button
                  type="button"
                  aria-label={`${isSelected ? 'Deselect' : 'Select'} ${item.name}`}
                  aria-pressed={isSelected}
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleSelect(item.id);
                  }}
                  className={`absolute top-2 left-2 w-8 h-8 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-transparent'
                      : 'bg-[var(--stator-surface)]/92 text-[var(--stator-fg-muted)] border-[var(--stator-border-control)] hover:text-[var(--stator-fg)]'
                  }`}
                >
                  {isSelected && <Check className="w-4 h-4" />}
                </button>

                {/* Status Badge */}
                <div className="absolute top-2 right-2 flex items-center gap-1 pointer-events-none">
                  {item.status === 'completed' ? (
                    <span className="px-2 py-0.5 rounded-md bg-[var(--stator-surface)]/92 border border-[var(--stator-border)] text-[11px] font-mono text-[var(--stator-success)] inline-flex items-center gap-1">
                      <AnimatedCheckmark className="w-3 h-3" />
                      <span>{item.reductionBadge || 'Done'}</span>
                    </span>
                  ) : item.status === 'converting' ? (
                    <span className="px-2 py-0.5 rounded-md bg-[var(--stator-surface)]/92 border border-[var(--stator-border)] text-[11px] font-mono tabular-nums text-[var(--stator-fg)] inline-flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>{item.progress}%</span>
                    </span>
                  ) : item.status === 'error' ? (
                    <span className="px-2 py-0.5 rounded-md bg-[var(--stator-surface)]/92 border border-[var(--stator-danger)]/40 text-[11px] font-mono text-[var(--stator-danger)] inline-flex items-center gap-1">
                      <AlertCircle className="w-3 h-3" />
                      <span>Error</span>
                    </span>
                  ) : (
                    <span className="px-1.5 py-0.5 rounded-md bg-[var(--stator-surface)]/90 border border-[var(--stator-border)] text-[11px] font-mono text-[var(--stator-fg-muted)]">
                      {item.formatBadge}
                    </span>
                  )}
                </div>

                {item.dimensions && (
                  <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/75 text-white text-[11px] font-mono tabular-nums pointer-events-none">
                    {item.dimensions}
                  </span>
                )}
              </div>

              {/* Card Body */}
              <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                <div className="space-y-1 min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectActiveItem(item.id)}
                    className="block w-full text-left text-xs font-semibold text-[var(--stator-fg)] truncate hover:underline cursor-pointer"
                    title={item.name}
                  >
                    {item.name}
                  </button>
                  {item.outputName && item.outputName !== item.name && (
                    <p
                      className="text-[11px] font-mono text-[var(--stator-fg-muted)] truncate"
                      title={item.outputName}
                    >
                      → {item.outputName}
                    </p>
                  )}
                  <p className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-subtle)] truncate">
                    {item.sizeFormatted}
                    {item.status === 'completed' && item.outputSizeFormatted
                      ? ` → ${item.outputSizeFormatted}`
                      : estimate
                      ? ` → ${estimate.estimatedFormatted}`
                      : ''}
                  </p>
                </div>

                {item.status === 'converting' && (
                  <ProgressBar percent={item.progress} active heightClass="h-1" />
                )}

                <div className="flex items-center justify-between gap-1.5 pt-1.5 border-t border-[var(--stator-border)]">
                  <select
                    value={item.targetFormat}
                    onChange={(e) => onUpdateTargetFormat(item.id, e.target.value)}
                    aria-label={`Target format for ${item.name}`}
                    className="h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] cursor-pointer"
                  >
                    {formats.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1">
                    {item.status === 'completed' && item.outputUrl ? (
                      <a
                        href={item.outputUrl}
                        download={item.outputName || item.name}
                        aria-label={`Download ${item.outputName || item.name}`}
                        className="h-8 px-2.5 rounded-md bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1 transition-colors"
                      >
                        <Download className="w-3 h-3" />
                        <span>Save</span>
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={item.status === 'converting' || item.needsReconnect}
                        onClick={() => onStartConversion(item.id)}
                        aria-label={`Convert ${item.name}`}
                        className="h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
                      >
                        <Play className="w-3 h-3" />
                        <span>Convert</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Remove ${item.name}`}
                      className="h-8 w-8 rounded-md inline-flex items-center justify-center text-[var(--stator-fg-subtle)] hover:text-[var(--stator-danger)] hover:bg-[var(--stator-surface-2)] cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
};
