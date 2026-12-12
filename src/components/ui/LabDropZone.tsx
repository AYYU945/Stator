import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertCircle, Upload } from 'lucide-react';
import { playUiSound } from '../../lib/uiSound.ts';

export type LabDropAcceptKind = 'image' | 'video' | 'audio' | 'pdf' | 'subtitle' | 'any';

export interface LabDropZoneProps {
  /** Expected media kinds; used to validate drag-over items and dropped files. */
  acceptKinds: ReadonlyArray<LabDropAcceptKind>;
  /** Human-readable expected formats label (e.g. "PNG, JPEG, WebP" or "MP4, MOV, WebM"). */
  expectedLabel: string;
  /** Called with validated dropped files. */
  onFilesDrop: (files: File[]) => void;
  /** Optional toast callback for invalid file drops. */
  onInvalidDrop?: (message: string) => void;
  /** Optional click handler if the entire wrapper should open a file picker when empty. */
  className?: string;
  children: React.ReactNode;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|avif|gif|heic|heif|bmp|ico|svg|tiff?)$/i;
const VIDEO_EXT_RE = /\.(mp4|mov|mkv|webm|avi|m4v|flv|ts|ogv)$/i;
const AUDIO_EXT_RE = /\.(mp3|wav|aac|ogg|flac|m4a|opus|wma|webm)$/i;
const PDF_EXT_RE = /\.pdf$/i;
const SUBTITLE_EXT_RE = /\.(srt|vtt|ass|ssa)$/i;

function matchesKind(file: { type?: string; name?: string }, kind: LabDropAcceptKind): boolean {
  if (kind === 'any') return true;
  const mime = (file.type || '').toLowerCase();
  const name = file.name || '';
  if (kind === 'image') return mime.startsWith('image/') || IMAGE_EXT_RE.test(name);
  if (kind === 'video') return mime.startsWith('video/') || VIDEO_EXT_RE.test(name);
  if (kind === 'audio') return mime.startsWith('audio/') || AUDIO_EXT_RE.test(name);
  if (kind === 'pdf') return mime === 'application/pdf' || PDF_EXT_RE.test(name);
  if (kind === 'subtitle') return SUBTITLE_EXT_RE.test(name) || mime.startsWith('text/');
  return false;
}

function matchesAnyKind(
  file: { type?: string; name?: string },
  kinds: ReadonlyArray<LabDropAcceptKind>
): boolean {
  return kinds.some((k) => matchesKind(file, k));
}

/**
 * Unified drag-and-drop wrapper for all Lab tabs with three clear visual feedback states:
 * Idle -> Valid drag-over highlight + badge -> Invalid file-type rejection ring + message.
 */
export const LabDropZone: React.FC<LabDropZoneProps> = ({
  acceptKinds,
  expectedLabel,
  onFilesDrop,
  onInvalidDrop,
  className = '',
  children,
}) => {
  const [dragState, setDragState] = useState<'idle' | 'valid' | 'invalid'>('idle');

  const evaluateDragItems = (dt: DataTransfer): 'valid' | 'invalid' => {
    if (acceptKinds.includes('any')) return 'valid';
    const items = Array.from(dt.items || []).filter((it) => it.kind === 'file');
    if (items.length === 0) return 'valid';
    // Some browsers omit MIME type during dragover for uncommon extensions (e.g. .srt/.mkv);
    // only flag invalid when MIME is populated and clearly mismatched.
    const typed = items.filter((it) => Boolean(it.type));
    if (typed.length === 0) return 'valid';
    const anyValid = typed.some((it) => matchesAnyKind({ type: it.type }, acceptKinds));
    return anyValid ? 'valid' : 'invalid';
  };

  return (
    <div
      onDragOver={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
        const next = evaluateDragItems(e.dataTransfer);
        e.dataTransfer.dropEffect = next === 'invalid' ? 'none' : 'copy';
        if (dragState !== next) setDragState(next);
      }}
      onDragLeave={(e) => {
        const rel = e.relatedTarget as Node | null;
        if (rel && e.currentTarget.contains(rel)) return;
        setDragState('idle');
      }}
      onDrop={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        e.stopPropagation();
        setDragState('idle');
        const dropped = Array.from(e.dataTransfer.files || []);
        if (dropped.length === 0) return;

        const valid = dropped.filter((f) => matchesAnyKind(f, acceptKinds));
        if (valid.length === 0) {
          playUiSound('subtleError');
          onInvalidDrop?.(`Unsupported format — expects ${expectedLabel}`);
          return;
        }
        playUiSound('click');
        onFilesDrop(valid);
      }}
      className={`relative rounded-xl transition-transform duration-150 ${
        dragState === 'valid' ? 'scale-[0.996]' : ''
      } ${className}`}
    >
      {children}

      <AnimatePresence>
        {dragState !== 'idle' && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className={`pointer-events-none absolute inset-0 z-30 rounded-xl border-2 border-dashed flex items-center justify-center backdrop-blur-[2px] ${
              dragState === 'valid'
                ? 'border-[var(--stator-cta-bg)] bg-[var(--stator-surface-2)]/85 stator-border-flow-active'
                : 'border-[var(--stator-danger)] bg-[var(--stator-danger-soft)]'
            }`}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 4 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 2 }}
              transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
              className={`px-4 py-2.5 rounded-lg border shadow-sm inline-flex items-center gap-2 text-xs font-medium ${
                dragState === 'valid'
                  ? 'bg-[var(--stator-surface)] border-[var(--stator-border-strong)] text-[var(--stator-fg)]'
                  : 'bg-[var(--stator-surface)] border-[var(--stator-danger)]/50 text-[var(--stator-danger)]'
              }`}
            >
              {dragState === 'valid' ? (
                <>
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>Drop {expectedLabel} to load</span>
                </>
              ) : (
                <>
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Unsupported format — expects {expectedLabel}</span>
                </>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
