import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Upload, Download, AudioWaveform, Loader2 } from 'lucide-react';
import {
  generateWaveformVideo,
  getWaveformCanvasDims,
  renderWaveformVideoFrame,
  WaveformAspect,
  WaveformVideoConfig,
  WaveformVisStyle,
} from '../../utils/motionToolsEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl } from '../ui/Primitives.tsx';
import { LabDropZone } from '../ui/LabDropZone.tsx';

const THEME_PRESETS = [
  { id: 'darkroom', label: 'Darkroom', bg: '#101112', fg: '#464952', accent: '#EEEDE9' },
  { id: 'ivory', label: 'Ivory Ink', bg: '#F4F3F0', fg: '#B8BAC2', accent: '#191A1D' },
  { id: 'slate', label: 'Slate Pulse', bg: '#141923', fg: '#39465E', accent: '#E2E8F0' },
  { id: 'amber', label: 'Studio Gold', bg: '#13110E', fg: '#4D4334', accent: '#E6C687' },
];

export interface WaveformVideoTabProps {
  onToast: (msg: string) => void;
}

export const WaveformVideoTab: React.FC<WaveformVideoTabProps> = ({ onToast }) => {
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [style, setStyle] = useState<WaveformVisStyle>('bars');
  const [aspect, setAspect] = useState<WaveformAspect>('16:9');
  const [bgColor, setBgColor] = useState('#101112');
  const [fgColor, setFgColor] = useState('#464952');
  const [accentColor, setAccentColor] = useState('#EEEDE9');
  const [title, setTitle] = useState('Episode 01 — Audio Dispatch');
  const [subtitle, setSubtitle] = useState('Stator Waveform Renderer');
  const [fps, setFps] = useState<15 | 24 | 30>(24);
  const [maxDurationSec, setMaxDurationSec] = useState(15);

  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMsg, setStatusMsg] = useState('');
  const [result, setResult] = useState<{ blob: Blob; url: string; outputName: string } | null>(null);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const config: WaveformVideoConfig = useMemo(
    () => ({
      style,
      aspect,
      bgColor,
      fgColor,
      accentColor,
      title,
      subtitle,
      fps,
      maxDurationSec,
    }),
    [style, aspect, bgColor, fgColor, accentColor, title, subtitle, fps, maxDurationSec]
  );

  // Deterministic preview envelope
  const sampleBands = useMemo(() => {
    const arr = new Float32Array(48);
    for (let i = 0; i < 48; i++) {
      const wave = 0.38 + 0.32 * Math.sin(i * 0.42) + 0.22 * Math.cos(i * 0.87);
      arr[i] = Math.max(0.08, Math.min(0.96, wave));
    }
    return arr;
  }, []);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const { width, height } = getWaveformCanvasDims(aspect);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderWaveformVideoFrame(ctx, width, height, sampleBands, 0.42, config);
  }, [aspect, config, sampleBands]);

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['audio'] },
    (file) => {
      setAudioFile(file);
      setResult(null);
    }
  );

  useEffect(() => {
    return () => {
      if (result?.url) URL.revokeObjectURL(result.url);
    };
  }, [result]);

  const handleRender = async () => {
    if (!audioFile) return;
    setRendering(true);
    setProgress(2);
    setStatusMsg('Preparing audio…');
    try {
      const out = await generateWaveformVideo(audioFile, config, (pct, msg) => {
        setProgress(pct);
        setStatusMsg(msg);
      });
      setResult(out);
      playUiSound('success');
      onToast(`Rendered ${out.outputName} (${out.durationSec.toFixed(1)}s)`);
    } catch (err: any) {
      onToast(err?.message || 'Waveform video generation failed.');
    } finally {
      setRendering(false);
    }
  };

  return (
    <LabDropZone
      acceptKinds={['audio']}
      expectedLabel="MP3, WAV, FLAC, or OGG audio"
      onFilesDrop={(files) => {
        const f = files[0];
        if (f) {
          registerLocalFile(f);
          setAudioFile(f);
          setTitle(f.name.replace(/\.[^/.]+$/, ''));
          setResult(null);
        }
      }}
      onInvalidDrop={onToast}
      className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            registerLocalFile(f);
            setAudioFile(f);
            setTitle(f.name.replace(/\.[^/.]+$/, ''));
            setResult(null);
            playUiSound('click');
          }
          e.target.value = '';
        }}
      />

      {/* Left Live Canvas / MP4 Result */}
      <div className="rounded-xl bg-[#101112] border border-[#313338] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-8 px-3 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{audioFile ? 'Replace Audio' : 'Upload Audio (MP3/WAV/OGG)'}</span>
          </button>
          {audioFile && (
            <span className="text-[11px] font-mono text-[#9A9DA6] truncate max-w-[220px]">
              {audioFile.name}
            </span>
          )}
        </div>

        <div className="flex-1 rounded-lg border border-[#292B30] bg-black flex items-center justify-center p-4 min-h-[320px]">
          {result ? (
            <video
              src={result.url}
              controls
              className="max-w-full max-h-[380px] rounded border border-[#313338]"
            />
          ) : (
            <canvas
              ref={previewCanvasRef}
              className="max-w-full max-h-[360px] object-contain rounded border border-[#292B30]"
            />
          )}
        </div>

        {rendering && (
          <div className="text-[11px] font-mono text-[#9A9DA6] flex items-center justify-between px-1">
            <span>{statusMsg}</span>
            <span className="tabular-nums text-white">{progress}%</span>
          </div>
        )}
      </div>

      {/* Right Visualizer Controls */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Visualizer Style
            </label>
            <SegmentedControl
              layoutId="stator-wv-style"
              ariaLabel="Waveform visualizer style"
              size="xs"
              fullWidth
              value={style}
              onChange={setStyle}
              options={[
                { value: 'bars', label: 'Bars' },
                { value: 'spectrum', label: 'Spec' },
                { value: 'wave', label: 'Wave' },
                { value: 'circular', label: 'Pulse' },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Aspect Ratio
            </label>
            <SegmentedControl
              layoutId="stator-wv-aspect"
              ariaLabel="Waveform video aspect ratio"
              size="xs"
              fullWidth
              value={aspect}
              onChange={setAspect}
              options={[
                { value: '16:9', label: '16:9' },
                { value: '1:1', label: '1:1' },
                { value: '9:16', label: '9:16' },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Color Theme
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {THEME_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setBgColor(p.bg);
                    setFgColor(p.fg);
                    setAccentColor(p.accent);
                  }}
                  className="h-7 px-2 rounded-md border border-[var(--stator-border-control)] bg-[var(--stator-surface-2)] text-[11px] text-[var(--stator-fg)] flex items-center gap-1.5 cursor-pointer"
                >
                  <span
                    className="w-3 h-3 rounded-full border border-black/20"
                    style={{ backgroundColor: p.bg }}
                  />
                  <span
                    className="w-3 h-3 rounded-full border border-black/20"
                    style={{ backgroundColor: p.accent }}
                  />
                  <span>{p.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Title &amp; Subtitle
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Track title"
              className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
            />
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="Artist or episode"
              className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">Frame Rate</span>
            <SegmentedControl
              layoutId="stator-wv-fps"
              ariaLabel="Waveform video frame rate"
              size="xs"
              value={String(fps)}
              onChange={(v) => setFps(Number(v) as 15 | 24 | 30)}
              options={[
                { value: '15', label: '15' },
                { value: '24', label: '24' },
                { value: '30', label: '30' },
              ]}
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
              <span>Clip Duration Cap</span>
              <span className="text-[var(--stator-fg)]">{maxDurationSec}s</span>
            </div>
            <PrecisionSlider
              aria-label="Maximum waveform clip duration seconds"
              min={3}
              max={60}
              step={1}
              value={maxDurationSec}
              defaultValueForReset={15}
              onChange={setMaxDurationSec}
            />
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
          <Button
            variant="primary"
            disabled={!audioFile || rendering}
            onClick={() => void handleRender()}
            className="w-full"
          >
            {rendering ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Rendering MP4 ({progress}%)…</span>
              </>
            ) : (
              <>
                <AudioWaveform className="w-3.5 h-3.5" />
                <span>Generate Waveform MP4</span>
              </>
            )}
          </Button>
          {result && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                const a = document.createElement('a');
                a.href = result.url;
                a.download = result.outputName;
                a.click();
                playUiSound('success');
              }}
              className="w-full"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download {result.outputName}</span>
            </Button>
          )}
        </div>
      </div>
    </LabDropZone>
  );
};
