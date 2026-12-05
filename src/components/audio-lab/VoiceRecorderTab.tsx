import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Pause, Play, Download, ArrowUpRight, Loader2, Trash2 } from 'lucide-react';
import {
  encodePcmChannelsToWavBlob,
  processAudioPitchTempoLoop,
} from '../../utils/audioToolsEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { Button, SegmentedControl } from '../ui/Primitives.tsx';

export interface VoiceRecorderTabProps {
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

export const VoiceRecorderTab: React.FC<VoiceRecorderTabProps> = ({
  onOpenFileInStudio,
  onToast,
}) => {
  const [status, setStatus] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<'WEBM' | 'WAV' | 'MP3'>('WAV');
  const [converting, setConverting] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number>(0);
  const timerRef = useRef<number>(0);
  const chunksRef = useRef<Blob[]>([]);

  const cleanupStream = () => {
    window.cancelAnimationFrame(rafRef.current);
    window.clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    analyserRef.current = null;
  };

  useEffect(() => {
    return () => {
      cleanupStream();
      if (recordedUrl) URL.revokeObjectURL(recordedUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const drawMeter = () => {
    const canvas = canvasRef.current;
    const analyser = analyserRef.current;
    if (!canvas || !analyser) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLen = analyser.fftSize;
    const data = new Uint8Array(bufferLen);

    const render = () => {
      if (!analyserRef.current) return;
      analyserRef.current.getByteTimeDomainData(data);
      const w = canvas.width;
      const h = canvas.height;
      ctx.fillStyle = '#101112';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      ctx.lineWidth = 2.2;
      ctx.strokeStyle = '#EEEDE9';
      ctx.beginPath();
      const sliceW = w / bufferLen;
      let x = 0;
      for (let i = 0; i < bufferLen; i++) {
        const v = data[i] / 128.0;
        const y = (v * h) / 2;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        x += sliceW;
      }
      ctx.stroke();
      rafRef.current = window.requestAnimationFrame(render);
    };
    render();
  };

  const handleStart = async () => {
    setErrorMsg(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg('Microphone recording is unavailable in this browser context.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      analyserRef.current = analyser;

      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';
      const mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: mr.mimeType || 'audio/webm' });
        const url = URL.createObjectURL(blob);
        setRecordedBlob(blob);
        setRecordedUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        cleanupStream();
        setStatus('idle');
        playUiSound('success');
      };

      mediaRecorderRef.current = mr;
      mr.start(150);
      setRecordedBlob(null);
      setElapsedSec(0);
      setStatus('recording');
      drawMeter();

      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 0.1);
      }, 100);
      playUiSound('click');
    } catch (err: any) {
      cleanupStream();
      setErrorMsg(
        err?.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Allow microphone access in your browser settings to record voiceovers.'
          : err?.message || 'Could not access microphone.'
      );
    }
  };

  const handlePauseResume = () => {
    const mr = mediaRecorderRef.current;
    if (!mr) return;
    if (status === 'recording') {
      mr.pause();
      window.clearInterval(timerRef.current);
      setStatus('paused');
    } else if (status === 'paused') {
      mr.resume();
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 0.1);
      }, 100);
      setStatus('recording');
    }
  };

  const handleStop = () => {
    const mr = mediaRecorderRef.current;
    if (mr && mr.state !== 'inactive') {
      mr.stop();
    }
  };

  const buildExportFile = async (): Promise<File | null> => {
    if (!recordedBlob) return null;
    const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '');
    if (exportFormat === 'WEBM') {
      return new File([recordedBlob], `voiceover_${stamp}.webm`, {
        type: recordedBlob.type || 'audio/webm',
      });
    }
    if (exportFormat === 'WAV') {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      try {
        const decoded = await ctx.decodeAudioData(await recordedBlob.arrayBuffer());
        const chans: Float32Array[] = [];
        for (let c = 0; c < decoded.numberOfChannels; c++) {
          chans.push(decoded.getChannelData(c));
        }
        const wavBlob = encodePcmChannelsToWavBlob(chans, decoded.sampleRate);
        return new File([wavBlob], `voiceover_${stamp}.wav`, { type: 'audio/wav' });
      } finally {
        await ctx.close().catch(() => {});
      }
    }
    // MP3 via FFmpeg
    const inputFile = new File([recordedBlob], `voiceover_${stamp}.webm`, {
      type: recordedBlob.type || 'audio/webm',
    });
    const res = await processAudioPitchTempoLoop(inputFile, {
      semitones: 0,
      tempo: 1,
      crossfadeLoopMs: 0,
      normalizeLufs: false,
      outputFormat: 'MP3',
    });
    URL.revokeObjectURL(res.url);
    return new File([res.blob], `voiceover_${stamp}.mp3`, { type: 'audio/mpeg' });
  };

  const handleDownload = async () => {
    if (!recordedBlob) return;
    setConverting(true);
    try {
      const file = await buildExportFile();
      if (!file) return;
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      playUiSound('success');
      onToast(`Downloaded ${file.name}`);
    } catch (err: any) {
      onToast(err?.message || 'Could not encode recording.');
    } finally {
      setConverting(false);
    }
  };

  const handleSendToStudio = async () => {
    if (!onOpenFileInStudio || !recordedBlob) return;
    setConverting(true);
    try {
      const file = await buildExportFile();
      if (file) {
        onOpenFileInStudio(file);
        onToast(`Opened ${file.name} in Studio`);
      }
    } catch (err: any) {
      onToast(err?.message || 'Failed to prepare recording for Studio.');
    } finally {
      setConverting(false);
    }
  };

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = (elapsedSec % 60).toFixed(1).padStart(4, '0');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
      {/* Left Live Waveform Oscilloscope */}
      <div className="rounded-xl bg-[#101112] border border-[#313338] p-5 flex flex-col justify-between gap-4 min-h-[340px]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                status === 'recording'
                  ? 'bg-red-500 animate-pulse'
                  : status === 'paused'
                  ? 'bg-amber-400'
                  : 'bg-[#464952]'
              }`}
            />
            <span className="text-xs font-medium text-white">
              {status === 'recording'
                ? 'Recording Microphone'
                : status === 'paused'
                ? 'Recording Paused'
                : recordedBlob
                ? 'Capture Ready'
                : 'Microphone Standby'}
            </span>
          </div>
          <span className="font-mono text-lg tabular-nums text-white tracking-tight">
            {mins}:{secs}
          </span>
        </div>

        <canvas
          ref={canvasRef}
          width={760}
          height={180}
          className="w-full h-[180px] rounded-lg border border-[#292B30] bg-[#101112]"
        />

        {errorMsg && (
          <div className="rounded-lg bg-red-500/10 border border-red-500/30 px-3 py-2 text-xs text-red-300">
            {errorMsg}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {status === 'idle' ? (
              <button
                type="button"
                onClick={() => void handleStart()}
                className="h-9 px-4 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Mic className="w-3.5 h-3.5" />
                <span>{recordedBlob ? 'Record New Take' : 'Start Recording'}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handlePauseResume}
                  className="h-9 px-3.5 rounded-lg bg-[#1B1C1F] border border-[#313338] text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {status === 'recording' ? (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" />
                      <span>Resume</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleStop}
                  className="h-9 px-4 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>Stop</span>
                </button>
              </>
            )}
          </div>

          {recordedUrl && status === 'idle' && (
            <div className="flex items-center gap-2 flex-1 justify-end min-w-[220px]">
              <audio src={recordedUrl} controls className="h-8 max-w-[280px] w-full" />
              <button
                type="button"
                aria-label="Discard recording"
                onClick={() => {
                  setRecordedBlob(null);
                  setRecordedUrl((prev) => {
                    if (prev) URL.revokeObjectURL(prev);
                    return null;
                  });
                  setElapsedSec(0);
                }}
                className="p-2 rounded-lg bg-[#1B1C1F] border border-[#313338] text-[#9A9DA6] hover:text-red-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Right Export Controls */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Export Format
            </label>
            <SegmentedControl
              layoutId="stator-mic-fmt"
              ariaLabel="Voiceover export format"
              size="xs"
              fullWidth
              value={exportFormat}
              onChange={setExportFormat}
              options={[
                { value: 'WAV', label: 'WAV (Lossless)' },
                { value: 'MP3', label: 'MP3' },
                { value: 'WEBM', label: 'WebM' },
              ]}
            />
          </div>

          <div className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] p-3 text-[11px] text-[var(--stator-fg-muted)] space-y-1">
            <p className="font-medium text-[var(--stator-fg)]">100% Local Capture</p>
            <p>
              Audio is captured straight from your microphone via MediaRecorder &amp; Web Audio API with zero network transmission.
            </p>
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
          <Button
            variant="primary"
            disabled={!recordedBlob || status !== 'idle' || converting}
            onClick={() => void handleDownload()}
            className="w-full"
          >
            {converting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Encoding {exportFormat}…</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Download {exportFormat}</span>
              </>
            )}
          </Button>
          {onOpenFileInStudio && recordedBlob && status === 'idle' && (
            <Button
              variant="secondary"
              size="sm"
              disabled={converting}
              onClick={() => void handleSendToStudio()}
              className="w-full"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Send Take to Studio</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
