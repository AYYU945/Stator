import React, { useEffect, useRef, useState } from 'react';
import {
  Video,
  Upload,
  Download,
  Loader2,
  Sliders,
  ArrowRight,
  Scissors,
  Film,
} from 'lucide-react';
import { ffmpegManager } from '../../utils/ffmpegManager.ts';
import { DEFAULT_PRESET_SETTINGS, formatFileSize } from '../../types/queue.ts';
import { AnimatedCheckmark, PrecisionSlider, ProgressBar, SegmentedControl } from '../ui/Primitives.tsx';
import { playUiSound } from '../../lib/uiSound.ts';
import { GifStudioHandoff } from './types.ts';

interface VideoToAnimTabProps {
  initialFile?: File | null;
  onClearInitialFile?: () => void;
  handoff: GifStudioHandoff;
  onToast: (msg: string) => void;
}

export const VideoToAnimTab: React.FC<VideoToAnimTabProps> = ({
  initialFile,
  onClearInitialFile,
  handoff,
  onToast,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [durationSec, setDurationSec] = useState<number>(10);
  const [trimStart, setTrimStart] = useState<number>(0);
  const [trimEnd, setTrimEnd] = useState<number>(5);
  const [targetFormat, setTargetFormat] = useState<'GIF' | 'WEBP' | 'APNG' | 'AVIF'>('GIF');
  const [fps, setFps] = useState<'5' | '10' | '12' | '15' | '20' | '24' | '30'>('15');
  const [resolution, setResolution] = useState<'480p' | '720p' | '1080p' | 'original'>('480p');
  const [maxColors, setMaxColors] = useState<number>(128);
  const [dither, setDither] = useState<'sierra2_4a' | 'floyd_steinberg' | 'bayer' | 'none'>('sierra2_4a');
  const [loopMode, setLoopMode] = useState<'loop' | 'boomerang' | 'reverse'>('loop');
  const [loopCount, setLoopCount] = useState<number>(0);
  const [speed, setSpeed] = useState<number>(1);

  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{
    blob: Blob;
    url: string;
    outputName: string;
    sizeBytes: number;
    reductionBadge: string;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const resultUrlRef = useRef<string | null>(null);
  resultUrlRef.current = result?.url || null;

  const loadVideoFile = (file: File) => {
    setSourceFile(file);
    setResult((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  };

  useEffect(() => {
    if (initialFile) {
      loadVideoFile(initialFile);
      onClearInitialFile?.();
    }
  }, [initialFile]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, [previewUrl]);

  const handleConvert = async () => {
    if (!sourceFile) return;
    try {
      playUiSound('click');
      setIsRunning(true);
      setProgress(5);
      const out = await ffmpegManager.transcodeMedia(
        sourceFile,
        targetFormat,
        (pct) => setProgress(pct),
        {
          ...DEFAULT_PRESET_SETTINGS,
          videoResolution: resolution,
          gifFps: fps,
          gifMaxColors: maxColors,
          gifDither: dither,
          gifLoopMode: loopMode,
          gifLoopCount: loopCount,
          gifTransparencyOpt: true,
          trimStart,
          trimEnd: trimEnd > trimStart ? trimEnd : undefined,
          playbackSpeed: speed,
          imageQuality: 80,
        },
        undefined,
        durationSec
      );
      if (result?.url) URL.revokeObjectURL(result.url);
      setResult({
        blob: out.blob,
        url: out.url,
        outputName: out.outputName,
        sizeBytes: out.sizeBytes,
        reductionBadge: out.reductionBadge,
      });
      playUiSound('success');
      onToast(`Converted video to ${targetFormat} (${formatFileSize(out.sizeBytes)})`);
    } catch (err: any) {
      playUiSound('subtleError');
      onToast(err?.message || `Video to ${targetFormat} conversion failed`);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <section className="rounded-xl overflow-hidden border border-[var(--stator-border)] bg-[var(--stator-surface)] text-[var(--stator-fg)] stator-surface-elevated">
      <input
        ref={inputRef}
        type="file"
        accept="video/*,.mp4,.webm,.mov,.mkv,.avi,.ogv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadVideoFile(f);
          e.target.value = '';
        }}
      />

      <div className="px-4 sm:px-5 py-3 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
          <Video className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
          <span className="text-[var(--stator-fg)] font-medium">
            {sourceFile ? sourceFile.name : 'Video to GIF / WebP / APNG / AVIF'}
          </span>
          {sourceFile && (
            <>
              <span>·</span>
              <span>{formatFileSize(sourceFile.size)}</span>
              <span>·</span>
              <span>
                {trimStart.toFixed(1)}s – {trimEnd.toFixed(1)}s
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3 h-3" />
          <span>{sourceFile ? 'Change Video' : 'Select Video'}</span>
        </button>
      </div>

      <div className="p-5 space-y-5">
        {!sourceFile ? (
          <div
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) loadVideoFile(f);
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
            <Video className="w-6 h-6 mx-auto text-[var(--stator-fg-muted)] mb-2" />
            <p className="text-base font-semibold text-[var(--stator-fg)]">
              Drop or select a video clip to convert into an animation
            </p>
            <p className="text-xs text-[var(--stator-fg-muted)] mt-1.5 max-w-md mx-auto">
              MP4, WebM, MOV, MKV, or AVI converted locally to adaptive-palette GIF, Animated WebP, APNG, or Animated AVIF.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] p-3 space-y-3">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--stator-fg-muted)]">
                <span>SOURCE VIDEO</span>
                <span>{durationSec.toFixed(1)}s total</span>
              </div>
              {previewUrl && (
                <video
                  src={previewUrl}
                  controls
                  onLoadedMetadata={(e) => {
                    const dur = e.currentTarget.duration || 10;
                    setDurationSec(dur);
                    setTrimStart(0);
                    setTrimEnd(Number(Math.min(dur, 8).toFixed(1)));
                  }}
                  className="w-full max-h-[260px] rounded bg-black object-contain"
                />
              )}
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <div className="flex justify-between text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                    <span>START (s)</span>
                    <span className="tabular-nums text-[var(--stator-fg)]">{trimStart.toFixed(1)}s</span>
                  </div>
                  <PrecisionSlider
                    min={0}
                    max={Math.max(0.5, Number((durationSec - 0.2).toFixed(1)))}
                    step={0.1}
                    value={trimStart}
                    onChange={(v) => {
                      setTrimStart(v);
                      if (v >= trimEnd) setTrimEnd(Number(Math.min(durationSec, v + 0.5).toFixed(1)));
                    }}
                    aria-label="Trim start seconds"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                    <span>END (s)</span>
                    <span className="tabular-nums text-[var(--stator-fg)]">{trimEnd.toFixed(1)}s</span>
                  </div>
                  <PrecisionSlider
                    min={Math.min(durationSec, Number((trimStart + 0.2).toFixed(1)))}
                    max={Number(Math.max(0.5, durationSec).toFixed(1))}
                    step={0.1}
                    value={trimEnd}
                    onChange={setTrimEnd}
                    aria-label="Trim end seconds"
                  />
                </div>
              </div>
            </div>

            <div className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] p-3 flex flex-col justify-between gap-3">
              <div className="flex items-center justify-between text-[11px] font-mono text-[var(--stator-fg-muted)]">
                <span>ANIMATION OUTPUT</span>
                {result && <span className="text-[var(--stator-success)]">{formatFileSize(result.sizeBytes)}</span>}
              </div>

              {isRunning ? (
                <div className="flex-1 flex flex-col items-center justify-center py-10 space-y-3">
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--stator-fg)]" />
                  <p className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
                    Encoding {targetFormat}… {progress}%
                  </p>
                  <div className="w-full max-w-xs">
                    <ProgressBar percent={progress} active heightClass="h-1.5" className="!bg-[var(--stator-surface-2)] !border-[var(--stator-border)]" />
                  </div>
                </div>
              ) : result ? (
                <div className="flex-1 flex flex-col items-center justify-center space-y-3">
                  <div className="w-full max-h-[220px] rounded stator-checkerboard border border-[var(--stator-border)] flex items-center justify-center overflow-hidden p-2">
                    <img src={result.url} alt="Converted animation" className="max-h-[200px] max-w-full object-contain" />
                  </div>
                  <div className="w-full flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-[var(--stator-success)] inline-flex items-center gap-1.5">
                      <AnimatedCheckmark className="w-3.5 h-3.5" />
                      {result.outputName}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handoff.sendFileToOptimizer(new File([result.blob], result.outputName, { type: result.blob.type }))
                        }
                        className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Sliders className="w-3 h-3" />
                        <span>Optimize</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handoff.sendFileToSplitter(new File([result.blob], result.outputName, { type: result.blob.type }))
                        }
                        className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Scissors className="w-3 h-3" />
                        <span>Split</span>
                      </button>
                      <a
                        href={result.url}
                        download={result.outputName}
                        className="h-7 px-3 rounded bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-[11px] font-medium inline-flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                        <span>Download</span>
                      </a>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center py-10 text-center text-xs text-[var(--stator-fg-muted)] space-y-1">
                  <Film className="w-5 h-5 text-[var(--stator-fg-muted)] mb-1" />
                  <p>Adjust trim range, FPS, and color count below, then convert.</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Control HUD */}
      <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--stator-border)] bg-[var(--stator-surface-2)] space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
              Output Format
            </label>
            <SegmentedControl<'GIF' | 'WEBP' | 'APNG' | 'AVIF'>
              layoutId="v2a-output-format"
              tone="darkStage"
              size="sm"
              fullWidth
              ariaLabel="Video to animation format"
              value={targetFormat}
              onChange={setTargetFormat}
              options={[
                { value: 'GIF', label: 'GIF' },
                { value: 'WEBP', label: 'WebP' },
                { value: 'APNG', label: 'APNG' },
                { value: 'AVIF', label: 'AVIF' },
              ]}
            />
          </div>

          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
              FPS
            </label>
            <select
              value={fps}
              onChange={(e) => setFps(e.target.value as any)}
              className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] cursor-pointer"
            >
              {['5', '10', '12', '15', '20', '24', '30'].map((v) => (
                <option key={v} value={v}>
                  {v} FPS
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
              Resolution
            </label>
            <select
              value={resolution}
              onChange={(e) => setResolution(e.target.value as any)}
              className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] cursor-pointer"
            >
              <option value="480p">480p (Compact)</option>
              <option value="720p">720p HD</option>
              <option value="1080p">1080p FHD</option>
              <option value="original">Original</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
              Playback
            </label>
            <select
              value={loopMode}
              onChange={(e) => setLoopMode(e.target.value as any)}
              className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
            >
              <option value="loop">Loop Forward</option>
              <option value="boomerang">Boomerang</option>
              <option value="reverse">Reverse</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
              Speed ({speed}×)
            </label>
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] cursor-pointer"
            >
              {[0.5, 0.75, 1, 1.5, 2, 3, 4].map((s) => (
                <option key={s} value={s}>
                  {s}×
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
              Loops (0 = ∞)
            </label>
            <input
              type="number"
              min={0}
              max={99}
              value={loopCount}
              onChange={(e) => setLoopCount(Math.max(0, Math.min(99, Number(e.target.value) || 0)))}
              className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          {targetFormat === 'GIF' ? (
            <div className="flex flex-wrap items-center gap-4 flex-1">
              <div className="w-44">
                <div className="flex justify-between text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
                  <span>PALETTE COLORS</span>
                  <span className="tabular-nums text-[var(--stator-fg)]">{maxColors}</span>
                </div>
                <PrecisionSlider
                  min={2}
                  max={256}
                  step={2}
                  value={maxColors}
                  onChange={setMaxColors}
                  aria-label="GIF palette colors"
                />
              </div>
              <div className="w-40">
                <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Dither</label>
                <select
                  value={dither}
                  onChange={(e) => setDither(e.target.value as any)}
                  className="w-full h-7 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                >
                  <option value="sierra2_4a">Sierra2 (Smooth)</option>
                  <option value="floyd_steinberg">Floyd-Steinberg</option>
                  <option value="bayer">Bayer (Crisp UI)</option>
                  <option value="none">None (Smallest)</option>
                </select>
              </div>
            </div>
          ) : (
            <p className="text-[11px] text-[var(--stator-fg-muted)]">
              {targetFormat === 'AVIF'
                ? 'Animated AVIF encodes multi-frame AV1 in software WASM (slower than WebP/APNG; best for short clips).'
                : targetFormat === 'APNG'
                ? 'APNG preserves full 24-bit color + smooth alpha transparency.'
                : 'Animated WebP delivers smaller files than GIF with 24-bit color.'}
            </p>
          )}

          <button
            type="button"
            disabled={!sourceFile || isRunning}
            onClick={handleConvert}
            className="h-9 px-4 rounded-lg bg-[#EEEDE9] hover:bg-white disabled:opacity-40 text-[#191A1D] text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0"
          >
            {isRunning ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="font-mono tabular-nums">Converting ({progress}%)</span>
              </>
            ) : (
              <>
                <span>Convert to {targetFormat}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
};
