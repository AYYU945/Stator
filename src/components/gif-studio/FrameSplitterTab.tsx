import React, { useEffect, useRef, useState } from 'react';
import {
  Scissors,
  Upload,
  Download,
  Loader2,
  Archive,
  Film,
  CheckSquare,
  Square,
  Trash2,
} from 'lucide-react';
import { ffmpegManager } from '../../utils/ffmpegManager.ts';
import { DecodedAnimationFrame, packageFramesToZip } from '../../utils/spriteAndFrameTools.ts';
import { formatFileSize } from '../../types/queue.ts';
import { ProgressBar, SegmentedControl } from '../ui/Primitives.tsx';
import { playUiSound } from '../../lib/uiSound.ts';
import { GifStudioHandoff } from './types.ts';

interface FrameSplitterTabProps {
  initialFile?: File | null;
  onClearInitialFile?: () => void;
  handoff: GifStudioHandoff;
  onToast: (msg: string) => void;
}

export const FrameSplitterTab: React.FC<FrameSplitterTabProps> = ({
  initialFile,
  onClearInitialFile,
  handoff,
  onToast,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [outputFormat, setOutputFormat] = useState<'PNG' | 'WEBP' | 'JPEG'>('PNG');
  const [maxFrames, setMaxFrames] = useState<number>(120);
  const [isExtracting, setIsExtracting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [frames, setFrames] = useState<Array<DecodedAnimationFrame & { selected: boolean }>>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const framesRef = useRef(frames);
  framesRef.current = frames;

  useEffect(() => {
    return () => {
      framesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    };
  }, []);

  const clearExtracted = () => {
    framesRef.current.forEach((f) => URL.revokeObjectURL(f.previewUrl));
    setFrames([]);
  };

  const handleExtract = async (fileToSplit: File) => {
    try {
      playUiSound('click');
      setSourceFile(fileToSplit);
      clearExtracted();
      setIsExtracting(true);
      setProgress(5);
      const extracted = await ffmpegManager.extractFramesFromMedia(
        fileToSplit,
        outputFormat,
        maxFrames,
        (pct) => setProgress(pct)
      );
      setFrames(extracted.map((f) => ({ ...f, selected: true })));
      playUiSound('success');
      onToast(`Split into ${extracted.length} ${outputFormat} frames`);
    } catch (err: any) {
      playUiSound('subtleError');
      onToast(err?.message || 'Failed to split animation frames');
    } finally {
      setIsExtracting(false);
    }
  };

  useEffect(() => {
    if (initialFile) {
      void handleExtract(initialFile);
      onClearInitialFile?.();
    }
  }, [initialFile]);

  const selectedFrames = frames.filter((f) => f.selected);

  const handleDownloadZip = async () => {
    if (selectedFrames.length === 0) return;
    try {
      playUiSound('click');
      const stem = sourceFile?.name.replace(/\.[^/.]+$/, '') || 'frames';
      const zip = await packageFramesToZip(
        selectedFrames.map((f) => f.file),
        `${stem}_${selectedFrames.length}frames.zip`
      );
      const a = document.createElement('a');
      a.href = zip.url;
      a.download = zip.filename;
      a.click();
      URL.revokeObjectURL(zip.url);
      onToast(`Downloaded ${zip.filename}`);
    } catch (err: any) {
      onToast(err?.message || 'ZIP packaging failed');
    }
  };

  const handleSendToMaker = () => {
    if (selectedFrames.length < 2) {
      onToast('Select at least 2 frames to send to Maker.');
      return;
    }
    playUiSound('click');
    handoff.sendFramesToMaker(
      selectedFrames.map((f) => ({ file: f.file, durationMs: f.durationMs }))
    );
  };

  return (
    <section className="rounded-xl overflow-hidden border border-[var(--stator-border)] bg-[var(--stator-surface)] text-[var(--stator-fg)] stator-surface-elevated">
      <input
        ref={inputRef}
        type="file"
        accept="image/gif,image/webp,image/png,image/apng,image/avif,video/*,.gif,.webp,.apng,.png,.mp4,.webm,.mov"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleExtract(f);
          e.target.value = '';
        }}
      />

      <div className="px-4 sm:px-5 py-3 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
          <Scissors className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
          <span className="text-[var(--stator-fg)] font-medium">
            {sourceFile ? sourceFile.name : 'Frame Splitter & Inspector'}
          </span>
          {frames.length > 0 && (
            <>
              <span>·</span>
              <span>
                {selectedFrames.length}/{frames.length} selected
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {frames.length > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setFrames((prev) => {
                    const allSelected = prev.every((f) => f.selected);
                    return prev.map((f) => ({ ...f, selected: !allSelected }));
                  })
                }
                className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)] cursor-pointer"
              >
                {selectedFrames.length === frames.length ? 'Deselect All' : 'Select All'}
              </button>
              <button
                type="button"
                onClick={handleSendToMaker}
                className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer"
              >
                <Film className="w-3 h-3" />
                <span>Edit in Maker</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadZip}
                className="h-7 px-3 rounded bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Archive className="w-3 h-3" />
                <span>Download ZIP ({selectedFrames.length})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  clearExtracted();
                  setSourceFile(null);
                }}
                className="text-[11px] font-mono text-[var(--stator-fg-muted)] hover:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3 h-3" />
            <span>Open Animation</span>
          </button>
        </div>
      </div>

      <div className="p-5 space-y-4">
        {isExtracting ? (
          <div className="py-14 flex flex-col items-center justify-center space-y-3">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--stator-fg)]" />
            <p className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
              Extracting frames locally… {progress}%
            </p>
            <div className="w-full max-w-sm">
              <ProgressBar percent={progress} active heightClass="h-1.5" className="!bg-[var(--stator-surface-2)] !border-[var(--stator-border)]" />
            </div>
          </div>
        ) : frames.length === 0 ? (
          <div
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) void handleExtract(f);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            className="border border-dashed border-[var(--stator-border-control)] hover:border-[var(--stator-fg-muted)] rounded-xl py-14 px-4 text-center cursor-pointer transition-colors bg-[var(--stator-surface-2)]/60"
          >
            <Scissors className="w-6 h-6 mx-auto text-[var(--stator-fg-muted)] mb-2" />
            <p className="text-base font-semibold text-[var(--stator-fg)]">
              Drop a GIF, APNG, Animated WebP, or video to split into frames
            </p>
            <p className="text-xs text-[var(--stator-fg-muted)] mt-1.5 max-w-md mx-auto">
              Inspect every frame's delay, toggle frames on/off, download as a ZIP archive, or load directly into Maker.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3 max-h-[520px] overflow-y-auto pr-1">
            {frames.map((frame, idx) => (
              <div
                key={`${frame.file.name}-${idx}`}
                className={`rounded-lg border overflow-hidden bg-[var(--stator-surface-2)] flex flex-col transition-opacity ${
                  frame.selected ? 'border-[var(--stator-border)]' : 'border-[var(--stator-border)] opacity-45'
                }`}
              >
                <div className="aspect-square stator-checkerboard flex items-center justify-center p-1.5 relative">
                  <img
                    src={frame.previewUrl}
                    alt={`Frame ${idx + 1}`}
                    className="w-full h-full object-contain"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setFrames((prev) =>
                        prev.map((f, i) => (i === idx ? { ...f, selected: !f.selected } : f))
                      )
                    }
                    aria-label={`Toggle frame ${idx + 1}`}
                    className="absolute top-1.5 left-1.5 p-0.5 rounded bg-black/75 text-white cursor-pointer"
                  >
                    {frame.selected ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <div className="px-2 py-1.5 border-t border-[var(--stator-border)] flex items-center justify-between text-[10px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>
                    #{idx + 1} · {frame.durationMs}ms
                  </span>
                  <a
                    href={frame.previewUrl}
                    download={frame.file.name}
                    title={`Download ${frame.file.name} (${formatFileSize(frame.file.size)})`}
                    className="p-0.5 hover:text-[var(--stator-fg)]"
                  >
                    <Download className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom HUD */}
      <div className="px-4 sm:px-5 py-3 border-t border-[var(--stator-border)] bg-[var(--stator-surface-2)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4">
          <div className="w-44">
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
              Extracted Format
            </label>
            <SegmentedControl<'PNG' | 'WEBP' | 'JPEG'>
              layoutId="splitter-out-fmt"
              tone="darkStage"
              size="sm"
              fullWidth
              ariaLabel="Split frame image format"
              value={outputFormat}
              onChange={setOutputFormat}
              options={[
                { value: 'PNG', label: 'PNG' },
                { value: 'WEBP', label: 'WebP' },
                { value: 'JPEG', label: 'JPG' },
              ]}
            />
          </div>

          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
              Max Frames Cap
            </label>
            <select
              value={maxFrames}
              onChange={(e) => setMaxFrames(Number(e.target.value))}
              className="h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] cursor-pointer"
            >
              <option value={60}>60 frames</option>
              <option value={120}>120 frames</option>
              <option value={240}>240 frames</option>
            </select>
          </div>
        </div>

        {sourceFile && (
          <button
            type="button"
            disabled={isExtracting}
            onClick={() => void handleExtract(sourceFile)}
            className="h-8 px-3.5 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] cursor-pointer"
          >
            Re-Extract as {outputFormat}
          </button>
        )}
      </div>
    </section>
  );
};
