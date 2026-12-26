import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Film,
  FolderOpen,
  Image as ImageIcon,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  formatBytesCompact,
  formatProgressSummary,
  type FfmpegProgressEvent,
} from '../lib/runtimeAdapter.ts';
import { computeByteDelta, formatElapsedShort } from './desktopPresets.ts';
import { mapFfmpegError, type FfmpegRecoveryActionId } from './ffmpegErrorMap.ts';
import { MOTION_CHECK_TRANSITION, MOTION_EASE_OUT } from './motionTokens.ts';
import { getOrCreateRowThumbnail } from './thumbnailCache.ts';

const VIDEO_EXTS = new Set(['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v']);
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'avif', 'heic', 'heif', 'gif', 'svg', 'bmp', 'tiff', 'tif']);

export interface DesktopQueueRowProps {
  jobId: string;
  index: number;
  totalCount: number;
  label: string;
  inputPath: string;
  outputPath: string;
  ext: string;
  encoder: string;
  status: 'running' | 'completed' | 'failed' | 'canceled';
  originalBytes: number;
  outputBytes: number | null;
  error?: string;
  previewSrc: string | null;
  fps: number;
  speed: string;
  outTimeMs: number;
  percent: number | null;
  elapsedMs: number;
  onMove: (fromIdx: number, toIdx: number) => void;
  onCancel: (jobId: string) => void;
  onRetry: (jobId: string) => void;
  onRecoveryAction: (jobId: string, action: FfmpegRecoveryActionId) => void;
  onPreview: (jobId: string) => void;
  onOpenOutput: (outputPath: string) => void;
  onReveal: (path: string) => void;
  onCopyFile?: (path: string) => void;
  onRemove: (jobId: string) => void;
  onCopyLog: (log: string) => void;
  onContextMenu: (e: React.MouseEvent, jobId: string) => void;
}

const DesktopQueueRowImpl: React.FC<DesktopQueueRowProps> = ({
  jobId,
  index,
  totalCount,
  label,
  inputPath,
  outputPath,
  ext,
  encoder,
  status,
  originalBytes,
  outputBytes,
  error,
  previewSrc,
  fps,
  speed,
  outTimeMs,
  percent,
  elapsedMs,
  onMove,
  onCancel,
  onRetry,
  onRecoveryAction,
  onPreview,
  onOpenOutput,
  onReveal,
  onCopyFile,
  onRemove,
  onCopyLog,
  onContextMenu,
}) => {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);
  const [showRawLog, setShowRawLog] = useState(false);

  useEffect(() => {
    let active = true;
    if (!previewSrc || !IMAGE_EXTS.has(ext)) {
      setThumbUrl(null);
      return;
    }
    void getOrCreateRowThumbnail(previewSrc).then((res) => {
      if (active) setThumbUrl(res);
    });
    return () => {
      active = false;
    };
  }, [ext, previewSrc]);

  const progressEvt: FfmpegProgressEvent = { jobId, fps, speed, outTimeMs, percent };
  const pct = Math.max(status === 'running' ? 4 : 0, Math.min(100, percent ?? 0));
  const delta = outputBytes !== null ? computeByteDelta(originalBytes, outputBytes) : null;
  const errorInfo = status === 'failed' && error ? mapFfmpegError(error, encoder) : null;

  return (
    <motion.div
      initial={{ opacity: 0, transform: 'translateY(4px)' }}
      animate={{ opacity: 1, transform: 'translateY(0px)' }}
      exit={{ opacity: 0, transform: 'translateY(-4px)' }}
      transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
      onContextMenu={(e) => onContextMenu(e, jobId)}
      data-testid={`queue-row-${status}`}
      className={`stator-list-virtual border border-[var(--stator-border)] bg-[var(--stator-surface)] shadow-[var(--stator-inner-highlight)] px-2.5 py-1.5 space-y-1.5 ${
        status === 'completed' ? 'stator-complete-flash' : ''
      }`}
    >
      <div className="flex items-center gap-2.5">
        {/* Reorder Arrows */}
        <div className="flex flex-col shrink-0">
          <button
            type="button"
            aria-label="Move job up"
            disabled={index === 0}
            onClick={() => onMove(index, index - 1)}
            className="text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] disabled:opacity-25 cursor-pointer"
          >
            <ArrowUp className="w-2.5 h-2.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Move job down"
            disabled={index >= totalCount - 1}
            onClick={() => onMove(index, index + 1)}
            className="text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] disabled:opacity-25 cursor-pointer"
          >
            <ArrowDown className="w-2.5 h-2.5" aria-hidden="true" />
          </button>
        </div>

        {/* Lightweight Cached Thumbnail */}
        <div className="w-9 h-7 shrink-0 border border-[var(--stator-border)] bg-[var(--stator-canvas)] flex items-center justify-center overflow-hidden">
          {thumbUrl ? (
            <img src={thumbUrl} alt="" width={36} height={28} className="w-full h-full object-cover" />
          ) : VIDEO_EXTS.has(ext) ? (
            <Film className="w-3 h-3 text-[var(--stator-fg-subtle)]" aria-hidden="true" />
          ) : (
            <ImageIcon className="w-3 h-3 text-[var(--stator-fg-subtle)]" aria-hidden="true" />
          )}
        </div>

        <div className="min-w-0 w-36 shrink-0">
          <div className="text-[11px] font-medium truncate text-[var(--stator-fg)]">{label}</div>
          <div
            className={`font-mono text-[9px] uppercase flex items-center gap-1 ${
              status === 'completed'
                ? 'text-[var(--stator-success)]'
                : status === 'failed'
                ? 'text-[var(--stator-danger)]'
                : 'text-[var(--stator-fg-subtle)]'
            }`}
          >
            {status === 'completed' && (
              <svg viewBox="0 0 12 12" className="w-3 h-3 shrink-0" aria-hidden="true">
                <motion.path
                  d="M2.2 6.3L4.8 8.9L9.8 3.3"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="square"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={MOTION_CHECK_TRANSITION}
                />
              </svg>
            )}
            <span>{status}</span>
            {status === 'running' && (
              <span className="tabular-nums">{formatElapsedShort(elapsedMs)}</span>
            )}
          </div>
        </div>

        <div className="flex-1 min-w-0">
          {/* GPU-only scaleX progress bar */}
          <div className="relative h-1.5 bg-[var(--stator-surface-2)] overflow-hidden">
            <div
              className={`h-full w-full origin-left transition-transform duration-150 ease-out ${
                status === 'completed'
                  ? 'bg-[var(--stator-success)]'
                  : status === 'failed'
                  ? 'bg-[var(--stator-danger)]'
                  : 'bg-[var(--stator-fg)]'
              } ${status === 'running' ? 'relative stator-progress-shimmer' : ''}`}
              style={{ transform: `scaleX(${pct / 100})` }}
            />
          </div>
          <div className="mt-0.5 font-mono text-[10px] tabular-nums text-[var(--stator-fg-muted)] truncate flex items-center gap-1.5">
            {status === 'completed' && outputBytes !== null ? (
              <>
                <span>
                  {formatBytesCompact(originalBytes)} &rarr; {formatBytesCompact(outputBytes)}
                </span>
                {delta && (
                  <motion.span
                    initial={{ opacity: 0, transform: 'translateY(2px)' }}
                    animate={{ opacity: 1, transform: 'translateY(0px)' }}
                    transition={{ duration: 0.2, ease: MOTION_EASE_OUT }}
                    className={`px-1 border text-[9px] font-medium ${
                      delta.improved
                        ? 'border-[var(--stator-success)]/45 bg-[var(--stator-success-soft)] text-[var(--stator-success)]'
                        : 'border-[var(--stator-border)] text-[var(--stator-fg-subtle)]'
                    }`}
                  >
                    {delta.pctLabel}
                  </motion.span>
                )}
              </>
            ) : status === 'failed' && errorInfo ? (
              <span className="text-[var(--stator-danger)] font-sans text-[10px] font-medium truncate">
                {errorInfo.title}
              </span>
            ) : (
              <span>{formatProgressSummary(progressEvt, elapsedMs)}</span>
            )}
          </div>
        </div>

        {/* Row Actions */}
        <div className="flex items-center gap-1 shrink-0">
          {status === 'running' && (
            <button
              type="button"
              onClick={() => onCancel(jobId)}
              className="border border-[var(--stator-danger)]/40 text-[var(--stator-danger)] px-2 py-0.5 text-[10px] cursor-pointer hover:bg-[var(--stator-danger-soft)]"
            >
              Cancel
            </button>
          )}
          {(status === 'failed' || status === 'canceled') && (
            <button
              type="button"
              title="Retry job"
              aria-label={`Retry ${label}`}
              onClick={() => onRetry(jobId)}
              className="p-1 border border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            title="Preview"
            aria-label={`Preview ${label}`}
            onClick={() => onPreview(jobId)}
            className="p-1 border border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
          >
            <ImageIcon className="w-3 h-3" aria-hidden="true" />
          </button>
          {status === 'completed' && (
            <button
              type="button"
              title="Open output"
              aria-label={`Open output for ${label}`}
              onClick={() => onOpenOutput(outputPath)}
              className="p-1 border border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
            >
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
          {status === 'completed' && onCopyFile && (
            <button
              type="button"
              title="Copy output file (Ctrl+Shift+C)"
              aria-label={`Copy output file for ${label}`}
              onClick={() => onCopyFile(outputPath)}
              className="p-1 border border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
            >
              <Copy className="w-3 h-3" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            title="Reveal in folder"
            aria-label={`Reveal ${label} in folder`}
            onClick={() => onReveal(status === 'completed' ? outputPath : inputPath)}
            className="p-1 border border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
          >
            <FolderOpen className="w-3 h-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Remove"
            aria-label={`Remove ${label} from queue`}
            onClick={() => onRemove(jobId)}
            className="p-1 border border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-danger)] cursor-pointer"
          >
            <Trash2 className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Human-Readable FFmpeg Error Banner */}
      {errorInfo && (
        <div
          role="alert"
          data-testid="ffmpeg-error-banner"
          className="border border-[var(--stator-danger)]/45 bg-[var(--stator-danger-soft)] p-2 space-y-1.5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 text-[var(--stator-danger)] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[var(--stator-danger)]">
                  {errorInfo.title}
                </div>
                <p className="text-[10px] text-[var(--stator-fg)] leading-snug mt-0.5">
                  {errorInfo.explanation}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {errorInfo.recovery && (
                <button
                  type="button"
                  onClick={() => onRecoveryAction(jobId, errorInfo.recovery!.id)}
                  className="border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-2 py-0.5 text-[10px] font-medium cursor-pointer hover:opacity-90 whitespace-nowrap"
                >
                  {errorInfo.recovery.label}
                </button>
              )}
              <button
                type="button"
                aria-expanded={showRawLog}
                onClick={() => setShowRawLog((v) => !v)}
                className="inline-flex items-center gap-1 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-1.5 py-0.5 text-[10px] text-[var(--stator-fg)] cursor-pointer hover:bg-[var(--stator-surface-2)] whitespace-nowrap"
              >
                {showRawLog ? 'Hide Log' : 'View Raw FFmpeg Log'}
                {showRawLog ? (
                  <ChevronUp className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3 h-3" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div className="stator-collapsible" data-open={showRawLog ? 'true' : 'false'}>
            <div className="stator-collapsible-inner">
              <div className="pt-1.5 space-y-1">
                <pre className="max-h-24 overflow-auto bg-[var(--stator-canvas)] border border-[var(--stator-border)] p-1.5 font-mono text-[9px] text-[var(--stator-fg-muted)] whitespace-pre-wrap select-text">
                  {errorInfo.rawLog}
                </pre>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => onCopyLog(errorInfo.rawLog)}
                    className="inline-flex items-center gap-1 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-1.5 py-0.5 text-[9px] text-[var(--stator-fg)] cursor-pointer hover:bg-[var(--stator-surface-2)]"
                  >
                    <Copy className="w-2.5 h-2.5" aria-hidden="true" />
                    Copy Log
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
};

export const DesktopQueueRow = React.memo(DesktopQueueRowImpl);
