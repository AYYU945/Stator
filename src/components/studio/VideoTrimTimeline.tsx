import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Scissors, RotateCcw } from 'lucide-react';
import { playUiSound } from '../../lib/uiSound.ts';

interface VideoTrimTimelineProps {
  sourceUrl: string;
  durationSec: number;
  currentTimeSec: number;
  isPlaying: boolean;
  trimStartSec: number;
  trimEndSec: number;
  playbackSpeed: number;
  onSeek: (timeSec: number) => void;
  onTogglePlay: () => void;
  onPreviewTrim: (startSec: number, endSec: number) => void;
  onCommitTrim: (startSec: number, endSec: number) => void;
  onSplitAtPlayhead?: () => void;
}

function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export const VideoTrimTimeline: React.FC<VideoTrimTimelineProps> = ({
  sourceUrl,
  durationSec,
  currentTimeSec,
  isPlaying,
  trimStartSec,
  trimEndSec,
  playbackSpeed,
  onSeek,
  onTogglePlay,
  onPreviewTrim,
  onCommitTrim,
  onSplitAtPlayhead,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [frames, setFrames] = useState<string[]>([]);
  const [dragMode, setDragMode] = useState<'none' | 'start' | 'end' | 'scrub'>('none');
  const latestTrimRef = useRef({ start: trimStartSec, end: trimEndSec });

  const safeDuration = Math.max(0.1, durationSec || 0.1);
  const effectiveEnd = trimEndSec > trimStartSec ? Math.min(safeDuration, trimEndSec) : safeDuration;
  const effectiveStart = Math.max(0, Math.min(effectiveEnd - 0.1, trimStartSec || 0));

  useEffect(() => {
    latestTrimRef.current = { start: effectiveStart, end: effectiveEnd };
  }, [effectiveStart, effectiveEnd]);

  // Extract 8 lightweight filmstrip frames in the background when source changes
  useEffect(() => {
    if (!sourceUrl || !durationSec || durationSec <= 0) {
      setFrames([]);
      return;
    }
    let cancelled = false;
    let startTimer: number | null = null;
    let stepTimer: number | null = null;
    let seekTimeout: number | null = null;
    let activeSeekHandler: (() => void) | null = null;

    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    if (!sourceUrl.startsWith('blob:') && !sourceUrl.startsWith('data:')) {
      video.crossOrigin = 'anonymous';
    }

    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 72;
    const ctx = canvas.getContext('2d');

    const frameCount = 8;
    const captured: string[] = [];

    const teardownVideo = () => {
      if (startTimer !== null) {
        window.clearTimeout(startTimer);
        startTimer = null;
      }
      if (stepTimer !== null) {
        window.clearTimeout(stepTimer);
        stepTimer = null;
      }
      if (seekTimeout !== null) {
        window.clearTimeout(seekTimeout);
        seekTimeout = null;
      }
      if (activeSeekHandler) {
        video.removeEventListener('seeked', activeSeekHandler);
        activeSeekHandler = null;
      }
      video.removeEventListener('loadeddata', onLoaded);
      video.removeEventListener('error', onError);
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {}
    };

    const scheduleNext = (nextIdx: number) => {
      if (cancelled) return;
      stepTimer = window.setTimeout(() => {
        stepTimer = null;
        captureAt(nextIdx);
      }, 32);
    };

    const captureAt = (idx: number) => {
      if (cancelled || idx >= frameCount) {
        if (!cancelled) setFrames([...captured]);
        teardownVideo();
        return;
      }
      const targetTime = Math.min(
        Math.max(0, durationSec - 0.05),
        ((idx + 0.5) / frameCount) * durationSec
      );
      const onSeeked = () => {
        if (seekTimeout !== null) {
          window.clearTimeout(seekTimeout);
          seekTimeout = null;
        }
        video.removeEventListener('seeked', onSeeked);
        activeSeekHandler = null;
        if (cancelled) return;
        try {
          if (ctx && video.videoWidth > 0 && video.videoHeight > 0) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            captured.push(canvas.toDataURL('image/jpeg', 0.65));
          }
        } catch {}
        scheduleNext(idx + 1);
      };
      activeSeekHandler = onSeeked;
      video.addEventListener('seeked', onSeeked);
      seekTimeout = window.setTimeout(() => {
        seekTimeout = null;
        if (activeSeekHandler === onSeeked) {
          video.removeEventListener('seeked', onSeeked);
          activeSeekHandler = null;
        }
        scheduleNext(idx + 1);
      }, 2500);
      try {
        video.currentTime = targetTime;
      } catch {
        if (seekTimeout !== null) {
          window.clearTimeout(seekTimeout);
          seekTimeout = null;
        }
        video.removeEventListener('seeked', onSeeked);
        activeSeekHandler = null;
        scheduleNext(idx + 1);
      }
    };

    const onLoaded = () => {
      video.removeEventListener('loadeddata', onLoaded);
      if (!cancelled) scheduleNext(0);
    };
    const onError = () => {
      if (!cancelled) setFrames([]);
      teardownVideo();
    };

    video.addEventListener('loadeddata', onLoaded);
    video.addEventListener('error', onError);

    startTimer = window.setTimeout(() => {
      startTimer = null;
      if (!cancelled) {
        video.src = sourceUrl;
      }
    }, 150);

    return () => {
      cancelled = true;
      teardownVideo();
    };
  }, [sourceUrl, durationSec]);

  const timeFromClientX = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return 0;
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return Number((ratio * safeDuration).toFixed(2));
  };

  useEffect(() => {
    if (dragMode === 'none') return;

    const handleMove = (e: PointerEvent) => {
      const t = timeFromClientX(e.clientX);
      if (dragMode === 'scrub') {
        onSeek(t);
      } else if (dragMode === 'start') {
        const nextStart = Math.max(0, Math.min(latestTrimRef.current.end - 0.2, t));
        latestTrimRef.current.start = nextStart;
        onPreviewTrim(nextStart, latestTrimRef.current.end);
        onSeek(nextStart);
      } else if (dragMode === 'end') {
        const nextEnd = Math.min(safeDuration, Math.max(latestTrimRef.current.start + 0.2, t));
        latestTrimRef.current.end = nextEnd;
        onPreviewTrim(latestTrimRef.current.start, nextEnd);
        onSeek(nextEnd);
      }
    };

    const handleUp = () => {
      if (dragMode === 'start' || dragMode === 'end') {
        playUiSound('tick');
        onCommitTrim(latestTrimRef.current.start, latestTrimRef.current.end);
      }
      setDragMode('none');
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragMode, safeDuration, onSeek, onPreviewTrim, onCommitTrim]);

  const startPct = (effectiveStart / safeDuration) * 100;
  const endPct = (effectiveEnd / safeDuration) * 100;
  const playheadPct = Math.max(0, Math.min(100, (currentTimeSec / safeDuration) * 100));
  const selectedSpan = Math.max(0, effectiveEnd - effectiveStart);
  const effectiveOutputSpan = selectedSpan / Math.max(0.25, playbackSpeed || 1);
  const isTrimmed = effectiveStart > 0.05 || effectiveEnd < safeDuration - 0.05;

  return (
    <div className="w-full bg-[var(--stator-surface)] border border-[var(--stator-border)] stator-surface-elevated rounded-xl px-3.5 py-2.5 space-y-2 select-none">
      {/* Transport & timecode header */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              playUiSound('tick');
              onTogglePlay();
            }}
            className="w-7 h-7 rounded-md bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] flex items-center justify-center hover:opacity-90 transition-all active:scale-[0.94] cursor-pointer"
            title="Play / Pause (Space)"
            aria-label={isPlaying ? 'Pause video' : 'Play video'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
          </button>
          <span className="font-mono tabular-nums text-[#292A2D] dark:text-[#F4F3F0] font-medium">
            {formatTimecode(currentTimeSec)}
            <span className="text-[#8E9196]"> / {formatTimecode(safeDuration)}</span>
          </span>
          {playbackSpeed !== 1 && (
            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F3F2EE] dark:bg-[#222428] text-[#292A2D] dark:text-[#F4F3F0]">
              {playbackSpeed.toFixed(2)}×
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono tabular-nums text-[#6B6D72] dark:text-[#989A9F]">
            In {formatTimecode(effectiveStart)} · Out {formatTimecode(effectiveEnd)} (
            {effectiveOutputSpan.toFixed(1)}s)
          </span>
          {onSplitAtPlayhead && (
            <button
              type="button"
              onClick={() => {
                playUiSound('click');
                onSplitAtPlayhead();
              }}
              title="Split clip into 2 segments at playhead (S)"
              className="px-2 py-1 rounded border border-[var(--stator-border-control)] text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] flex items-center gap-1 transition-all active:scale-[0.97] cursor-pointer"
            >
              <Scissors className="w-3 h-3" />
              Split
            </button>
          )}
          {isTrimmed && (
            <button
              type="button"
              onClick={() => onCommitTrim(0, Number(safeDuration.toFixed(2)))}
              title="Reset trim handles"
              className="p-1 rounded border border-[#DCDAD5] dark:border-[#2E3036] text-[#6B6D72] hover:text-[#292A2D] dark:hover:text-white"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Filmstrip + Dual-Handle Trim Track */}
      <div
        ref={trackRef}
        onPointerDown={(e) => {
          setDragMode('scrub');
          onSeek(timeFromClientX(e.clientX));
        }}
        className="relative h-12 rounded-md border border-[#DCDAD5] dark:border-[#2C2E34] bg-[#141518] cursor-pointer touch-none"
      >
        {/* Clipped filmstrip & excluded masks layer */}
        <div className="absolute inset-0 rounded-[5px] overflow-hidden pointer-events-none">
          <div className="absolute inset-0 grid grid-cols-8">
            {frames.length > 0
              ? frames.map((src, i) => (
                  <img
                    key={i}
                    src={src}
                    alt=""
                    draggable={false}
                    className="w-full h-full object-cover opacity-85"
                  />
                ))
              : Array.from({ length: 8 }).map((_, i) => (
                  <div
                    key={i}
                    className="border-r border-white/5 bg-gradient-to-b from-[#1E2025] to-[#15161A]"
                  />
                ))}
          </div>

          {/* Excluded left & right trim masks */}
          <div
            className="absolute inset-y-0 left-0 bg-black/65"
            style={{ width: `${startPct}%` }}
          />
          <div
            className="absolute inset-y-0 right-0 bg-black/65"
            style={{ width: `${Math.max(0, 100 - endPct)}%` }}
          />

          {/* Active selection frame */}
          <div
            className="absolute inset-y-0 border-y-2 border-[#F4F3F0]"
            style={{ left: `${startPct}%`, width: `${Math.max(0, endPct - startPct)}%` }}
          />
        </div>

        {/* Left (In) Handle */}
        <div
          role="slider"
          aria-label="Trim start handle"
          aria-valuemin={0}
          aria-valuemax={Number(effectiveEnd.toFixed(2))}
          aria-valuenow={Number(effectiveStart.toFixed(2))}
          tabIndex={0}
          onPointerDown={(e) => {
            e.stopPropagation();
            setDragMode('start');
          }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            e.stopPropagation();
            const step = e.shiftKey ? 1 : 0.1;
            const delta = e.key === 'ArrowRight' ? step : -step;
            const nextStart = Number(
              Math.max(0, Math.min(effectiveEnd - 0.2, effectiveStart + delta)).toFixed(2)
            );
            onCommitTrim(nextStart, effectiveEnd);
            onSeek(nextStart);
          }}
          className={`absolute inset-y-0 w-3.5 -ml-1.5 bg-[#F4F3F0] hover:bg-white border border-[#292A2D] rounded flex items-center justify-center cursor-ew-resize z-10 shadow transition-transform duration-150 ${
            dragMode === 'start' ? 'scale-110 ring-2 ring-white/50' : ''
          }`}
          style={{ left: `${startPct}%` }}
        >
          <span className="w-0.5 h-4 bg-[#292A2D] rounded-full" />
        </div>

        {/* Right (Out) Handle */}
        <div
          role="slider"
          aria-label="Trim end handle"
          aria-valuemin={Number(effectiveStart.toFixed(2))}
          aria-valuemax={Number(safeDuration.toFixed(2))}
          aria-valuenow={Number(effectiveEnd.toFixed(2))}
          tabIndex={0}
          onPointerDown={(e) => {
            e.stopPropagation();
            setDragMode('end');
          }}
          onKeyDown={(e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
            e.preventDefault();
            e.stopPropagation();
            const step = e.shiftKey ? 1 : 0.1;
            const delta = e.key === 'ArrowRight' ? step : -step;
            const nextEnd = Number(
              Math.min(safeDuration, Math.max(effectiveStart + 0.2, effectiveEnd + delta)).toFixed(2)
            );
            onCommitTrim(effectiveStart, nextEnd);
            onSeek(nextEnd);
          }}
          className={`absolute inset-y-0 w-3.5 -ml-2 bg-[#F4F3F0] hover:bg-white border border-[#292A2D] rounded flex items-center justify-center cursor-ew-resize z-10 shadow transition-transform duration-150 ${
            dragMode === 'end' ? 'scale-110 ring-2 ring-white/50' : ''
          }`}
          style={{ left: `${endPct}%` }}
        >
          <span className="w-0.5 h-4 bg-[#292A2D] rounded-full" />
        </div>

        {/* Playhead Needle */}
        <div
          className="absolute inset-y-0 w-0.5 bg-[#F43F5E] pointer-events-none z-20"
          style={{ left: `${playheadPct}%` }}
        >
          <div className="w-2.5 h-2.5 -ml-[4px] -mt-0.5 bg-[#F43F5E] rounded-sm" />
        </div>
      </div>

      {/* Subtle shortcut legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#8E9196] font-mono">
        <span>Space Play/Pause · J/K/L Shuttle · I Set In · O Set Out · S Split</span>
        <span>Trimmed range exports with exact frame precision</span>
      </div>
    </div>
  );
};
