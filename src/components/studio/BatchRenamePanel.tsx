import React, { useMemo } from 'react';
import { ArrowRight, RotateCcw, Check } from 'lucide-react';
import { QueueItem } from '../../types/queue.ts';
import {
  BatchRenameCaseMode,
  BatchRenameRule,
  DEFAULT_BATCH_RENAME_RULE,
  RENAME_TOKENS,
  resolveBatchOutputFilename,
} from '../../utils/batchRename.ts';

export interface BatchRenamePanelProps {
  queue: QueueItem[];
  rule: BatchRenameRule;
  onChangeRule: (next: BatchRenameRule) => void;
  onApplyRename: (rule: BatchRenameRule) => void;
  compact?: boolean;
}

const CASE_OPTIONS: Array<{ id: BatchRenameCaseMode; label: string }> = [
  { id: 'original', label: 'Original' },
  { id: 'lowercase', label: 'lowercase' },
  { id: 'kebab', label: 'kebab-case' },
  { id: 'snake', label: 'snake_case' },
];

export const BatchRenamePanel: React.FC<BatchRenamePanelProps> = ({
  queue,
  rule,
  onChangeRule,
  onApplyRename,
  compact = false,
}) => {
  const previewRows = useMemo(() => {
    return queue.slice(0, compact ? 4 : 6).map((item, idx) => ({
      id: item.id,
      original: item.name,
      resolved: resolveBatchOutputFilename(item, idx, rule, queue.length),
    }));
  }, [queue, rule, compact]);

  const insertToken = (token: string) => {
    const current = rule.pattern || '';
    const separator =
      current.length > 0 && !current.endsWith('_') && !current.endsWith('-') ? '_' : '';
    onChangeRule({ ...rule, pattern: `${current}${separator}${token}` });
  };

  return (
    <div
      data-batch-rename-panel="true"
      className={`${compact ? 'space-y-3' : 'p-4 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)]/40 space-y-3'}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-[var(--stator-fg)]">
            Batch Filename Rename Rules
          </h4>
          <p className="text-[11px] text-[var(--stator-fg-subtle)]">
            Insert tokens, prefix/suffix, find &amp; replace, or normalize casing before export.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChangeRule({ ...DEFAULT_BATCH_RENAME_RULE })}
            className="h-7 px-2.5 rounded-md bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            disabled={queue.length === 0}
            onClick={() => onApplyRename(rule)}
            className="h-7 px-3 rounded-md bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 transition-colors"
          >
            <Check className="w-3 h-3" />
            <span>Apply to {queue.length} {queue.length === 1 ? 'file' : 'files'}</span>
          </button>
        </div>
      </div>

      {/* Pattern + Clickable Token Chips */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            aria-label="Filename pattern"
            value={rule.pattern}
            onChange={(e) => onChangeRule({ ...rule, pattern: e.target.value })}
            placeholder="{name}_{width}x{height}"
            className="h-8 px-2.5 flex-1 min-w-[200px] rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
          />
          <div className="flex flex-wrap items-center gap-1">
            {RENAME_TOKENS.map((t) => (
              <button
                key={t.token}
                type="button"
                onClick={() => insertToken(t.token)}
                title={`Insert ${t.label} (${t.example})`}
                className="h-7 px-2 rounded-md bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] font-mono text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer transition-colors"
              >
                +{t.token}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Prefix / Suffix / Find / Replace / Start Index */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <label className="space-y-1">
          <span className="block text-[11px] text-[var(--stator-fg-subtle)]">Prefix</span>
          <input
            type="text"
            value={rule.prefix}
            onChange={(e) => onChangeRule({ ...rule, prefix: e.target.value })}
            placeholder="web_"
            className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
          />
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] text-[var(--stator-fg-subtle)]">Suffix</span>
          <input
            type="text"
            value={rule.suffix}
            onChange={(e) => onChangeRule({ ...rule, suffix: e.target.value })}
            placeholder="_final"
            className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
          />
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] text-[var(--stator-fg-subtle)]">Find</span>
          <input
            type="text"
            value={rule.findText}
            onChange={(e) => onChangeRule({ ...rule, findText: e.target.value })}
            placeholder="IMG_"
            className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
          />
        </label>
        <label className="space-y-1">
          <span className="block text-[11px] text-[var(--stator-fg-subtle)]">Replace</span>
          <input
            type="text"
            value={rule.replaceText}
            onChange={(e) => onChangeRule({ ...rule, replaceText: e.target.value })}
            placeholder="photo_"
            className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
          />
        </label>
        <label className="space-y-1 col-span-2 sm:col-span-1">
          <span
            className="block text-[11px] text-[var(--stator-fg-subtle)]"
            title="Starting number used when {index} is present in the pattern"
          >
            Index start
          </span>
          <input
            type="number"
            min={0}
            value={rule.startIndex}
            onChange={(e) =>
              onChangeRule({ ...rule, startIndex: Math.max(0, Number(e.target.value) || 0) })
            }
            className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono tabular-nums text-[var(--stator-fg)]"
          />
        </label>
      </div>

      {/* Case Mode */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filename casing">
        <span className="text-[11px] text-[var(--stator-fg-subtle)] mr-1">Casing</span>
        {CASE_OPTIONS.map((opt) => {
          const active = rule.caseMode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => onChangeRule({ ...rule, caseMode: opt.id })}
              className={`h-8 px-2.5 rounded-md border text-[11px] font-mono cursor-pointer transition-colors ${
                active
                  ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-transparent'
                  : 'bg-[var(--stator-surface)] border-[var(--stator-border-control)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Live Preview Table */}
      {previewRows.length > 0 && (
        <div
          data-batch-rename-preview="true"
          className="rounded-lg border border-[var(--stator-border)] bg-[var(--stator-surface)] divide-y divide-[var(--stator-border)] overflow-hidden"
        >
          {previewRows.map((row) => (
            <div
              key={row.id}
              className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono"
            >
              <span className="text-[var(--stator-fg-subtle)] truncate max-w-[44%]">
                {row.original}
              </span>
              <ArrowRight className="w-3 h-3 text-[var(--stator-fg-subtle)] shrink-0" />
              <span className="text-[var(--stator-fg)] font-medium truncate max-w-[48%] text-right">
                {row.resolved}
              </span>
            </div>
          ))}
          {queue.length > previewRows.length && (
            <div className="px-3 py-1.5 text-[11px] font-mono text-[var(--stator-fg-subtle)] bg-[var(--stator-surface-2)]/50">
              +{queue.length - previewRows.length} more queued files will match this pattern
            </div>
          )}
        </div>
      )}
    </div>
  );
};
