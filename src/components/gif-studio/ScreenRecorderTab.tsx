import React, { useEffect, useRef, useState } from 'react';
import {
  Circle,
  Square,
  Pause,
  Play,
  Download,
  Film,
  Monitor,
  Mic,
  MicOff,
  SlidersHorizontal,
} from 'lucide-react';
import { formatFileSize } from '../../types/queue.ts';
import { ToggleSwitch } from '../ui/Primitives.tsx';
import { playUiSound } from '../../lib/uiSound.ts';
import { GifStudioHandoff } from './types.ts';

interface ScreenRecorderTabProps {
  handoff: GifStudioHandoff;
  onToast: (msg: string) => void;
}

export const ScreenRecorderTab: React.FC<ScreenRecorderTabProps> = ({ handoff, onToast }) => {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [includeSystemAudio, setIncludeSystemAudio] = useState(true);
  const [includeMic, setIncludeMic] = useState(false);
  const [captureFps, setCaptureFps] = useState<number>(30);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recorded, setRecorded] = useState<{
    file: File;
    url: string;
    sizeBytes: number;
  } | null>(null);

  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const recordedUrlRef = useRef<string | null>(null);
  recordedUrlRef.current = recorded?.url || null;

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    micStreamRef.current = null;
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = null;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      stopTracks();
      if (recordedUrlRef.current) URL.revokeObjectURL(recordedUrlRef.current);
    };
  }, []);

  const pickBestMime = (): { mimeType: string; ext: string } => {
    if (typeof MediaRecorder === 'undefined') return { mimeType: 'video/webm', ext: 'webm' };
    const candidates = [
      { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
      { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
      { mimeType: 'video/mp4', ext: 'mp4' },
      { mimeType: 'video/webm', ext: 'webm' },
    ];
    for (const c of candidates) {
      if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
    }
    return { mimeType: '', ext: 'webm' };
  };

  const handleStartRecording = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setErrorMsg('Screen recording (getDisplayMedia) is not supported in this browser or context.');
      return;
    }
    try {
      playUiSound('click');
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: captureFps },
        audio: includeSystemAudio,
      });
      streamRef.current = displayStream;

      const tracks: MediaStreamTrack[] = [...displayStream.getVideoTracks()];
      const audioTracks: MediaStreamTrack[] = [...displayStream.getAudioTracks()];

      if (includeMic) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
          micStreamRef.current = micStream;
          audioTracks.push(...micStream.getAudioTracks());
        } catch {
          onToast('Microphone permission denied; continuing with screen capture only.');
        }
      }

      const combinedStream = new MediaStream([...tracks, ...audioTracks]);
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = displayStream;
        void liveVideoRef.current.play();
      }

      const { mimeType, ext } = pickBestMime();
      const recorder = mimeType
        ? new MediaRecorder(combinedStream, { mimeType })
        : new MediaRecorder(combinedStream);

      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mimeType || 'video/webm' });
        const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const file = new File([blob], `stator_recording_${ts}.${ext}`, { type: blob.type });
        setRecorded((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return { file, url: URL.createObjectURL(blob), sizeBytes: blob.size };
        });
        setIsRecording(false);
        setIsPaused(false);
        stopTracks();
        playUiSound('success');
        onToast(`Captured ${formatFileSize(blob.size)} screen recording locally`);
      };

      displayStream.getVideoTracks()[0]?.addEventListener('ended', () => {
        if (recorder.state !== 'inactive') recorder.stop();
      });

      recorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setIsPaused(false);
      setElapsedSec(0);
      setRecorded((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return null;
      });

      timerRef.current = window.setInterval(() => {
        setElapsedSec((s) => s + 0.2);
      }, 200);
    } catch (err: any) {
      stopTracks();
      setIsRecording(false);
      setErrorMsg(
        err?.name === 'NotAllowedError'
          ? 'Screen capture permission was cancelled or denied.'
          : err?.message || 'Unable to start screen recording.'
      );
    }
  };

  const handleStopRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
  };

  const handleTogglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      setIsPaused(true);
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    } else if (rec.state === 'paused') {
      rec.resume();
      setIsPaused(false);
      timerRef.current = window.setInterval(() => setElapsedSec((s) => s + 0.2), 200);
    }
  };

  const formattedClock = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(
    Math.floor(elapsedSec % 60)
  ).padStart(2, '0')}.${Math.floor((elapsedSec % 1) * 10)}`;

  return (
    <section className="rounded-xl overflow-hidden border border-[var(--stator-border)] bg-[var(--stator-surface)] text-[var(--stator-fg)] stator-surface-elevated">
      <div className="px-4 sm:px-5 py-3 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
          {isRecording ? (
            <span className="inline-flex items-center gap-1.5 text-rose-400 font-semibold">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              <span>{isPaused ? 'PAUSED' : 'REC'}</span>
            </span>
          ) : (
            <Monitor className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
          )}
          <span className="text-[var(--stator-fg)] font-medium">Local Browser Screen Recorder</span>
          <span>·</span>
          <span className="text-[var(--stator-fg)]">{formattedClock}</span>
        </div>

        <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
          100% local MediaRecorder · Zero uploads
        </span>
      </div>

      <div className="p-5 space-y-4">
        {errorMsg && (
          <div className="px-3.5 py-2.5 rounded-lg bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        <div className="rounded-xl bg-[#151618] border border-[var(--stator-border)] min-h-[260px] flex items-center justify-center overflow-hidden relative">
          {isRecording ? (
            <video
              ref={liveVideoRef}
              muted
              autoPlay
              playsInline
              className="w-full max-h-[340px] object-contain"
            />
          ) : recorded ? (
            <video
              src={recorded.url}
              controls
              className="w-full max-h-[340px] object-contain bg-black"
            />
          ) : (
            <div className="py-14 px-6 text-center space-y-2">
              <Monitor className="w-7 h-7 mx-auto text-[var(--stator-fg-muted)]" />
              <p className="text-base font-semibold text-[var(--stator-fg)]">
                Record any screen, app window, or browser tab
              </p>
              <p className="text-xs text-[var(--stator-fg-muted)] max-w-md mx-auto">
                Capture directly in-browser and convert instantly to an optimized GIF, Animated WebP, APNG, or trimmed MP4 without leaving Stator.
              </p>
            </div>
          )}
        </div>

        {recorded && !isRecording && (
          <div className="p-4 rounded-xl bg-[var(--stator-surface-2)] border border-[var(--stator-border)] flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[var(--stator-fg)] truncate">{recorded.file.name}</p>
              <p className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
                {formatFileSize(recorded.sizeBytes)} · Duration {formattedClock}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handoff.sendFileToVideoToAnim(recorded.file)}
                className="h-8 px-3 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Film className="w-3.5 h-3.5" />
                <span>Convert to GIF / WebP</span>
              </button>
              {handoff.sendFileToStudio && (
                <button
                  type="button"
                  onClick={() => handoff.sendFileToStudio?.(recorded.file)}
                  className="h-8 px-3 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Open in Studio</span>
                </button>
              )}
              <a
                href={recorded.url}
                download={recorded.file.name}
                className="h-8 px-3 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Raw</span>
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Recorder HUD */}
      <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--stator-border)] bg-[var(--stator-surface-2)] flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Capture FPS</label>
            <select
              disabled={isRecording}
              value={captureFps}
              onChange={(e) => setCaptureFps(Number(e.target.value))}
              className="h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] disabled:opacity-50"
            >
              <option value={15}>15 FPS (GIF-ready)</option>
              <option value={24}>24 FPS</option>
              <option value={30}>30 FPS (Standard)</option>
              <option value={60}>60 FPS (Smooth)</option>
            </select>
          </div>

          <div className="flex items-center gap-2 h-8 px-3 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] mt-4">
            <span className="text-[11px] text-[var(--stator-fg)]">Tab/System Audio</span>
            <ToggleSwitch
              checked={includeSystemAudio}
              onChange={setIncludeSystemAudio}
              disabled={isRecording}
              ariaLabel="Include tab or system audio"
            />
          </div>

          <div className="flex items-center gap-2 h-8 px-3 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] mt-4">
            {includeMic ? <Mic className="w-3.5 h-3.5 text-[var(--stator-fg)]" /> : <MicOff className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />}
            <span className="text-[11px] text-[var(--stator-fg)]">Mic</span>
            <ToggleSwitch
              checked={includeMic}
              onChange={setIncludeMic}
              disabled={isRecording}
              ariaLabel="Include microphone audio"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isRecording ? (
            <button
              type="button"
              onClick={() => void handleStartRecording()}
              className="h-9 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <Circle className="w-3.5 h-3.5 fill-current" />
              <span>Start Screen Recording</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={handleTogglePause}
                className="h-9 px-3.5 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                <span>{isPaused ? 'Resume' : 'Pause'}</span>
              </button>
              <button
                type="button"
                onClick={handleStopRecording}
                className="h-9 px-4 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop &amp; Save</span>
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
};
