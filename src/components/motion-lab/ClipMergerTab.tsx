import React, { useEffect, useRef, useState } from 'react';
import { Reorder } from 'motion/react';
import {
  Upload,
  Download,
  Film,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Trash2,
  Volume2,
  VolumeX,
  Loader2,
  Send,
  Scissors,
} from 'lucide-react';
import {
  mergeTrimmedVideoClips,
  VideoMergeClipItem,
  VideoMergeOptions,
} from '../../utils/videoMergerSrtEngine.ts';
import { STATOR_SPRING, useStatorReducedMotion } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useSharedMedia } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl } from '../ui/Primitives.tsx';
import { LabDropZone } from '../ui/LabDropZone.tsx';

export interface ClipMergerTabProps {
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

async function probeVideoClip(file: File): Promise<{ durationSec: number; thumbnailUrl?: string }> {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.src = url;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => resolve(), 3500);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Could not read video metadata'));
      };
    });
    const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? Number(video.duration.toFixed(2)) : 5;
    let thumbnailUrl: string | undefined;
    try {
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 1200);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
        video.currentTime = Math.min(0.4, durationSec * 0.2);
      });
      const vw = video.videoWidth || 320;
      const vh = video.videoHeight || 180;
      const canvas = document.createElement('canvas');
      canvas.width = 160;
      canvas.height = Math.max(60, Math.round((vh / vw) * 160));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.78));
        if (blob) thumbnailUrl = URL.createObjectURL(blob);
      }
    } catch {}
    return { durationSec, thumbnailUrl };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const ClipMergerTab: React.FC<ClipMergerTabProps> = ({
  onOpenFileInStudio,
  onToast,
}) => {
  const reducedMotion = useStatorReducedMotion();
  const [clips, setClips] = useState<VideoMergeClipItem[]>([]);
  const [targetHeight, setTargetHeight] = useState<0 | 720 | 1080>(720);
  const [transition, setTransition] = useState<'cut' | 'crossfade'>('cut');
  const [transitionSec, setTransitionSec] = useState(0.5);
  const [outputFormat, setOutputFormat] = useState<'MP4' | 'WEBM'>('MP4');
  const [merging, setMerging] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [result, setResult] = useState<{ blob: Blob; url: string; outputName: string; sizeBytes: number } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const sharedMedia = useSharedMedia();
  const syncedTrayRef = useRef(false);

  const addVideoFiles = async (files: File[], fromTray = false) => {
    const valid = files.filter(
      (f) => f.type.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi|m4v)$/i.test(f.name)
    );
    if (valid.length === 0) return;
    if (!fromTray) {
      sharedMedia?.registerFiles(valid, true);
    }
    const created: VideoMergeClipItem[] = [];
    for (const file of valid) {
      let durationSec = 5;
      let thumbnailUrl: string | undefined;
      try {
        const probed = await probeVideoClip(file);
        durationSec = probed.durationSec;
        thumbnailUrl = probed.thumbnailUrl;
      } catch {}
      created.push({
        id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        file,
        name: file.name,
        durationSec,
        trimStartSec: 0,
        trimEndSec: durationSec,
        muted: false,
        thumbnailUrl,
      });
    }
    setClips((prev) => [...prev, ...created]);
    if (!fromTray) playUiSound('click');
  };

  useEffect(() => {
    if (!sharedMedia || syncedTrayRef.current || clips.length > 0) return;
    const trayVideos = sharedMedia.findCompatibleAssets({ categories: ['video'] });
    if (trayVideos.length > 0) {
      syncedTrayRef.current = true;
      void addVideoFiles(trayVideos.map((a) => a.file), true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sharedMedia]);

  useEffect(() => {
    return () => {
      clips.forEach((c) => {
        if (c.thumbnailUrl) URL.revokeObjectURL(c.thumbnailUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      if (result?.url) URL.revokeObjectURL(result.url);
    };
  }, [result]);

  const totalOutDuration = clips.reduce((acc, c) => acc + Math.max(0.15, c.trimEndSec - c.trimStartSec), 0);

  const handleMerge = async () => {
    if (clips.length === 0) return;
    setMerging(true);
    setProgressPct(5);
    setStatusLabel('Preparing timeline…');
    try {
      const opts: VideoMergeOptions = {
        targetHeight,
        transition,
        transitionSec,
        outputFormat,
      };
      const out = await mergeTrimmedVideoClips(clips, opts, (pct, status) => {
        setProgressPct(pct);
        if (status) setStatusLabel(status);
      });
      if (result?.url) URL.revokeObjectURL(result.url);
      setResult(out);
      playUiSound('success');
      onToast(`Merged ${clips.length} clip${clips.length === 1 ? '' : 's'} into ${out.outputName}`);
    } catch (err: any) {
      onToast(err?.message || 'Multi-clip video merge failed.');
    } finally {
      setMerging(false);
    }
  };

  return (
    <LabDropZone
      acceptKinds={['video']}
      expectedLabel="MP4, MOV, WebM, or MKV video"
      onFilesDrop={(files) => {
        if (files.length > 0) void addVideoFiles(files);
      }}
      onInvalidDrop={onToast}
      className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5"
    >
      <input
        ref={inputRef}
        type="file"
        accept="video/*,.mp4,.webm,.mov,.mkv"
        multiple
        className="hidden"
        onChange={(e) => {
          const list = Array.from(e.target.files || []);
          if (list.length > 0) void addVideoFiles(list);
          e.target.value = '';
        }}
      />

      {/* Left: Ordered Clip Timeline & Output Preview */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>
              <Upload className="w-3.5 h-3.5" />
              <span>Add Video Clips</span>
            </Button>
            {clips.length > 0 && (
              <span className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
                {clips.length} clip{clips.length === 1 ? '' : 's'} · ~{totalOutDuration.toFixed(1)}s total
              </span>
            )}
          </div>
          {clips.length > 0 && (
            <button
              type="button"
              onClick={() => setClips([])}
              className="text-xs text-[var(--stator-fg-muted)] hover:text-red-500 cursor-pointer"
            >
              Clear Timeline
            </button>
          )}
        </div>

        {clips.length === 0 ? (
          <div
            onClick={() => inputRef.current?.click()}
            className="rounded-xl border border-dashed border-[var(--stator-border-control)] py-16 text-center space-y-2 cursor-pointer"
          >
            <Film className="w-7 h-7 mx-auto text-[var(--stator-fg-muted)]" />
            <p className="text-sm font-medium text-[var(--stator-fg)]">
              Add video clips to trim, reorder, and stitch locally
            </p>
            <p className="text-xs text-[var(--stator-fg-muted)]">
              Supports per-clip In/Out cut ranges, resolution normalization, hard cuts, and crossfade transitions.
            </p>
          </div>
        ) : (
          <Reorder.Group
            axis="y"
            values={clips}
            onReorder={setClips}
            className="space-y-2.5"
          >
            {clips.map((clip, idx) => (
              <Reorder.Item
                key={clip.id}
                value={clip}
                dragListener={clips.length > 1 && !reducedMotion}
                layout={reducedMotion ? undefined : 'position'}
                transition={STATOR_SPRING.reorder}
                className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {clips.length > 1 && (
                      <span
                        aria-hidden="true"
                        title="Drag to reorder clip"
                        className="text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] cursor-grab active:cursor-grabbing shrink-0"
                      >
                        <GripVertical className="w-3.5 h-3.5" />
                      </span>
                    )}
                    <span className="text-[11px] font-mono text-[var(--stator-fg-muted)] w-5">
                      #{idx + 1}
                    </span>
                    {clip.thumbnailUrl ? (
                      <img
                        src={clip.thumbnailUrl}
                        alt={clip.name}
                        className="w-16 h-10 object-cover rounded border border-[var(--stator-border)] bg-black shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-10 rounded bg-black/70 border border-[var(--stator-border)] flex items-center justify-center shrink-0">
                        <Film className="w-4 h-4 text-neutral-400" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--stator-fg)] truncate">{clip.name}</p>
                      <p className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                        Keep {clip.trimStartSec.toFixed(1)}s → {clip.trimEndSec.toFixed(1)}s (
                        {(clip.trimEndSec - clip.trimStartSec).toFixed(1)}s / {clip.durationSec.toFixed(1)}s)
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      title={clip.muted ? 'Unmute clip' : 'Mute clip'}
                      onClick={() =>
                        setClips((prev) =>
                          prev.map((c) => (c.id === clip.id ? { ...c, muted: !c.muted } : c))
                        )
                      }
                      className="p-1.5 rounded hover:bg-[var(--stator-surface)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
                    >
                      {clip.muted ? <VolumeX className="w-3.5 h-3.5 text-amber-500" /> : <Volume2 className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      disabled={idx === 0}
                      title="Move up"
                      onClick={() =>
                        setClips((prev) => {
                          const next = [...prev];
                          [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                          return next;
                        })
                      }
                      className="p-1.5 rounded hover:bg-[var(--stator-surface)] text-[var(--stator-fg-muted)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === clips.length - 1}
                      title="Move down"
                      onClick={() =>
                        setClips((prev) => {
                          const next = [...prev];
                          [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                          return next;
                        })
                      }
                      className="p-1.5 rounded hover:bg-[var(--stator-surface)] text-[var(--stator-fg-muted)] disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Remove clip"
                      onClick={() => setClips((prev) => prev.filter((c) => c.id !== clip.id))}
                      className="p-1.5 rounded hover:bg-[var(--stator-surface)] text-[var(--stator-fg-muted)] hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Per-clip Trim In / Out */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="flex items-center gap-2 text-[11px]">
                    <Scissors className="w-3 h-3 text-[var(--stator-fg-muted)] shrink-0" />
                    <span className="text-[var(--stator-fg-muted)] w-8">In</span>
                    <div className="flex-1">
                      <PrecisionSlider
                        aria-label={`Trim in for ${clip.name}`}
                        min={0}
                        max={Math.max(0.2, clip.trimEndSec - 0.2)}
                        step={0.1}
                        unit="s"
                        value={clip.trimStartSec}
                        defaultValueForReset={0}
                        onChange={(val) => {
                          setClips((prev) =>
                            prev.map((c) => (c.id === clip.id ? { ...c, trimStartSec: val } : c))
                          );
                        }}
                        className="w-full"
                      />
                    </div>
                    <span className="font-mono tabular-nums w-10 text-right text-[var(--stator-fg)]">
                      {clip.trimStartSec.toFixed(1)}s
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-[var(--stator-fg-muted)] w-8">Out</span>
                    <div className="flex-1">
                      <PrecisionSlider
                        aria-label={`Trim out for ${clip.name}`}
                        min={Math.min(clip.durationSec, clip.trimStartSec + 0.2)}
                        max={Math.max(0.3, clip.durationSec)}
                        step={0.1}
                        unit="s"
                        value={clip.trimEndSec}
                        defaultValueForReset={clip.durationSec}
                        onChange={(val) => {
                          setClips((prev) =>
                            prev.map((c) => (c.id === clip.id ? { ...c, trimEndSec: val } : c))
                          );
                        }}
                        className="w-full"
                      />
                    </div>
                    <span className="font-mono tabular-nums w-10 text-right text-[var(--stator-fg)]">
                      {clip.trimEndSec.toFixed(1)}s
                    </span>
                  </div>
                </div>
              </Reorder.Item>
            ))}
          </Reorder.Group>
        )}

        {result && (
          <div className="rounded-xl bg-[#101112] border border-[var(--stator-border)] p-3 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-neutral-300">
              <span className="font-mono">{result.outputName}</span>
              <span className="font-mono tabular-nums text-neutral-400">
                {(result.sizeBytes / (1024 * 1024)).toFixed(2)} MB
              </span>
            </div>
            <video src={result.url} controls className="w-full max-h-[300px] rounded bg-black" />
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={result.url}
                download={result.outputName}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white text-black text-xs font-medium hover:opacity-90"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Merged Video</span>
              </a>
              {onOpenFileInStudio && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const outFile = new File([result.blob], result.outputName, {
                      type: result.blob.type,
                    });
                    sharedMedia?.registerFiles([outFile], true);
                    onOpenFileInStudio(outFile);
                  }}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Open in Core Studio</span>
                </Button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Right: Merge & Transition Settings */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Output Resolution
            </label>
            <SegmentedControl
              layoutId="stator-merge-res"
              ariaLabel="Merged video resolution"
              size="xs"
              fullWidth
              value={String(targetHeight)}
              onChange={(v) => setTargetHeight(Number(v) as 0 | 720 | 1080)}
              options={[
                { value: '720', label: '720p HD' },
                { value: '1080', label: '1080p FHD' },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Clip Transition
            </label>
            <SegmentedControl
              layoutId="stator-merge-trans"
              ariaLabel="Video clip transition"
              size="xs"
              fullWidth
              value={transition}
              onChange={setTransition}
              options={[
                { value: 'cut', label: 'Hard Cut' },
                { value: 'crossfade', label: 'Crossfade' },
              ]}
            />
          </div>

          {transition === 'crossfade' && (
            <PrecisionSlider
              label="Crossfade Duration"
              value={transitionSec}
              min={0.2}
              max={1.5}
              step={0.1}
              unit="s"
              onChange={setTransitionSec}
            />
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Container Format
            </label>
            <SegmentedControl
              layoutId="stator-merge-fmt"
              ariaLabel="Merged video format"
              size="xs"
              fullWidth
              value={outputFormat}
              onChange={setOutputFormat}
              options={[
                { value: 'MP4', label: 'MP4 (H.264)' },
                { value: 'WEBM', label: 'WebM (VP8)' },
              ]}
            />
          </div>

          {merging && (
            <div className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] p-3 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-mono">
                <span className="text-[var(--stator-fg-muted)] truncate">{statusLabel}</span>
                <span className="text-[var(--stator-fg)]">{progressPct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-[var(--stator-border)] overflow-hidden">
                <div
                  className="h-full bg-[var(--stator-fg)] transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}
        </div>

        <Button
          variant="primary"
          disabled={clips.length === 0 || merging}
          onClick={() => void handleMerge()}
          className="w-full"
        >
          {merging ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Merging ({progressPct}%)…</span>
            </>
          ) : (
            <>
              <Film className="w-3.5 h-3.5" />
              <span>{clips.length > 1 ? `Merge ${clips.length} Clips` : 'Export Trimmed Clip'}</span>
            </>
          )}
        </Button>
      </div>
    </LabDropZone>
  );
};
