import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  Play,
  Square,
  Download,
  Package,
  Activity,
  RotateCcw,
  Send,
  Scissors,
  Loader2,
} from 'lucide-react';
import {
  AUDIO_EQ_PRESETS,
  AudioMasteringConfig,
  BpmDetectionResult,
  computeSpectrogramFrames,
  detectAudioBpm,
  detectSilenceChapters,
  EQ_FREQUENCIES,
  exportSilenceChaptersZip,
  renderMasteredAudioOffline,
  SilenceChapter,
  SpectrogramData,
} from '../../utils/audioMasteringEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, ToggleSwitch } from '../ui/Primitives.tsx';
import { LabDropZone } from '../ui/LabDropZone.tsx';

export interface SpectrogramEqTabProps {
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

function formatFreqLabel(hz: number): string {
  return hz >= 1000 ? `${hz / 1000}k` : `${hz}`;
}

export const SpectrogramEqTab: React.FC<SpectrogramEqTabProps> = ({
  onOpenFileInStudio,
  onToast,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [decoding, setDecoding] = useState(false);
  const [audioInfo, setAudioInfo] = useState<{
    durationSec: number;
    sampleRate: number;
    channels: number;
    peakDbfs: number;
  } | null>(null);
  const [spectrogram, setSpectrogram] = useState<SpectrogramData | null>(null);
  const [bpmResult, setBpmResult] = useState<BpmDetectionResult | null>(null);

  const [eqGains, setEqGains] = useState<number[]>(() => Array(EQ_FREQUENCIES.length).fill(0));
  const [activePresetId, setActivePresetId] = useState('flat');
  const [highPassHz, setHighPassHz] = useState(0);
  const [compressorEnabled, setCompressorEnabled] = useState(false);
  const [compressorThresholdDb, setCompressorThresholdDb] = useState(-18);
  const [compressorRatio, setCompressorRatio] = useState(4);
  const [outputGainDb, setOutputGainDb] = useState(0);
  const [bypassFx, setBypassFx] = useState(false);

  // Silence splitter params
  const [silenceDb, setSilenceDb] = useState(-36);
  const [minSilenceSec, setMinSilenceSec] = useState(0.6);
  const [isPlaying, setIsPlaying] = useState(false);
  const [exportingMaster, setExportingMaster] = useState(false);
  const [exportingChapters, setExportingChapters] = useState(false);

  const audioBufferRef = useRef<AudioBuffer | null>(null);
  const monoRef = useRef<Float32Array | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const specCanvasRef = useRef<HTMLCanvasElement>(null);

  // Live playback nodes
  const liveCtxRef = useRef<AudioContext | null>(null);
  const liveSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const liveEqNodesRef = useRef<BiquadFilterNode[]>([]);
  const liveHpNodeRef = useRef<BiquadFilterNode | null>(null);
  const liveCompNodeRef = useRef<DynamicsCompressorNode | null>(null);
  const liveGainNodeRef = useRef<GainNode | null>(null);

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['audio'] },
    (file) => {
      void loadAudioFile(file, true);
    }
  );

  const stopPlayback = () => {
    try {
      liveSourceRef.current?.stop();
    } catch {}
    liveSourceRef.current = null;
    if (liveCtxRef.current) {
      void liveCtxRef.current.close().catch(() => {});
      liveCtxRef.current = null;
    }
    liveEqNodesRef.current = [];
    liveHpNodeRef.current = null;
    liveCompNodeRef.current = null;
    liveGainNodeRef.current = null;
    setIsPlaying(false);
  };

  useEffect(() => {
    return () => {
      stopPlayback();
    };
  }, []);

  const loadAudioFile = async (file: File, fromTray = false) => {
    stopPlayback();
    setDecoding(true);
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      let decoded: AudioBuffer;
      try {
        decoded = await ctx.decodeAudioData(await file.arrayBuffer());
      } finally {
        await ctx.close().catch(() => {});
      }

      audioBufferRef.current = decoded;
      const mono = new Float32Array(decoded.length);
      const numCh = decoded.numberOfChannels;
      let peak = 0;
      for (let c = 0; c < numCh; c++) {
        const ch = decoded.getChannelData(c);
        for (let i = 0; i < decoded.length; i++) {
          mono[i] += ch[i] / numCh;
        }
      }
      for (let i = 0; i < mono.length; i++) {
        const a = Math.abs(mono[i]);
        if (a > peak) peak = a;
      }
      monoRef.current = mono;

      const peakDbfs = Number((20 * Math.log10(Math.max(1e-5, peak))).toFixed(1));
      setAudioInfo({
        durationSec: decoded.duration,
        sampleRate: decoded.sampleRate,
        channels: decoded.numberOfChannels,
        peakDbfs,
      });
      setSourceFile(file);
      setSpectrogram(computeSpectrogramFrames(mono, decoded.sampleRate, 512, 220));
      setBpmResult(detectAudioBpm(mono, decoded.sampleRate));

      if (!fromTray) {
        registerLocalFile(file);
        playUiSound('click');
      }
    } catch {
      onToast('Could not decode audio file for spectral analysis.');
    } finally {
      setDecoding(false);
    }
  };

  const chapters: SilenceChapter[] = useMemo(() => {
    if (!monoRef.current || !audioInfo) return [];
    return detectSilenceChapters(monoRef.current, audioInfo.sampleRate, silenceDb, minSilenceSec, 0.75);
  }, [audioInfo, silenceDb, minSilenceSec]);

  // Draw STFT Spectrogram + silence chapter overlay boundaries
  useEffect(() => {
    const canvas = specCanvasRef.current;
    if (!canvas || !spectrogram || spectrogram.frames.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#0D0E10';
    ctx.fillRect(0, 0, w, h);

    const numFrames = spectrogram.frames.length;
    const bins = spectrogram.binCount;
    const colW = w / numFrames;

    for (let f = 0; f < numFrames; f++) {
      const frame = spectrogram.frames[f];
      const x = f * colW;
      for (let y = 0; y < h; y++) {
        // Log-ish frequency mapping from bottom (low Hz) to top (high Hz)
        const normY = 1 - y / h;
        const binIdx = Math.min(bins - 1, Math.floor(Math.pow(normY, 1.65) * (bins - 1)));
        const val = frame[binIdx];
        if (val < 0.04) continue;
        // High-contrast darkroom spectral ramp (obsidian -> slate -> warm amber -> ivory)
        const r = Math.min(255, Math.round(val < 0.5 ? val * 180 : 90 + (val - 0.5) * 330));
        const g = Math.min(255, Math.round(val < 0.45 ? val * 85 : 38 + (val - 0.45) * 355));
        const b = Math.min(255, Math.round(val < 0.35 ? val * 165 : val < 0.75 ? 58 + (val - 0.35) * 90 : 120 + (val - 0.75) * 540));
        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(x, y, Math.ceil(colW) + 0.5, 1.5);
      }
    }

    // Draw detected chapter regions
    if (chapters.length > 0 && spectrogram.durationSec > 0) {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.8)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([4, 3]);
      for (const ch of chapters) {
        const sx = (ch.startSec / spectrogram.durationSec) * w;
        const ex = (ch.endSec / spectrogram.durationSec) * w;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, h);
        ctx.moveTo(ex, 0);
        ctx.lineTo(ex, h);
        ctx.stroke();

        ctx.fillStyle = 'rgba(16, 185, 129, 0.88)';
        ctx.font = '600 10px "JetBrains Mono", monospace';
        ctx.fillText(`CH${ch.index}`, sx + 4, 13);
      }
      ctx.setLineDash([]);
    }
  }, [spectrogram, chapters]);

  // Live update audio graph params while playing
  useEffect(() => {
    if (!isPlaying) return;
    liveEqNodesRef.current.forEach((node, idx) => {
      node.gain.value = bypassFx ? 0 : eqGains[idx] ?? 0;
    });
    if (liveHpNodeRef.current) {
      liveHpNodeRef.current.frequency.value = bypassFx || highPassHz <= 15 ? 10 : highPassHz;
    }
    if (liveCompNodeRef.current) {
      liveCompNodeRef.current.threshold.value = bypassFx || !compressorEnabled ? 0 : compressorThresholdDb;
      liveCompNodeRef.current.ratio.value = bypassFx || !compressorEnabled ? 1 : compressorRatio;
    }
    if (liveGainNodeRef.current) {
      liveGainNodeRef.current.gain.value = bypassFx ? 1 : Math.pow(10, outputGainDb / 20);
    }
  }, [isPlaying, bypassFx, eqGains, highPassHz, compressorEnabled, compressorThresholdDb, compressorRatio, outputGainDb]);

  const togglePlay = () => {
    if (isPlaying) {
      stopPlayback();
      return;
    }
    const buf = audioBufferRef.current;
    if (!buf) return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioCtx();
    liveCtxRef.current = ctx;

    const src = ctx.createBufferSource();
    src.buffer = buf;
    liveSourceRef.current = src;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = bypassFx || highPassHz <= 15 ? 10 : highPassHz;
    hp.Q.value = 0.707;
    liveHpNodeRef.current = hp;

    let head: AudioNode = src;
    head.connect(hp);
    head = hp;

    const eqNodes: BiquadFilterNode[] = EQ_FREQUENCIES.map((freq, idx) => {
      const node = ctx.createBiquadFilter();
      node.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
      node.frequency.value = freq;
      node.Q.value = 1.4;
      node.gain.value = bypassFx ? 0 : eqGains[idx] ?? 0;
      head.connect(node);
      head = node;
      return node;
    });
    liveEqNodesRef.current = eqNodes;

    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = bypassFx || !compressorEnabled ? 0 : compressorThresholdDb;
    comp.ratio.value = bypassFx || !compressorEnabled ? 1 : compressorRatio;
    comp.knee.value = 12;
    liveCompNodeRef.current = comp;
    head.connect(comp);
    head = comp;

    const gain = ctx.createGain();
    gain.gain.value = bypassFx ? 1 : Math.pow(10, outputGainDb / 20);
    liveGainNodeRef.current = gain;
    head.connect(gain);
    gain.connect(ctx.destination);

    src.onended = () => {
      setIsPlaying(false);
    };
    src.start(0);
    setIsPlaying(true);
  };

  const applyPreset = (presetId: string) => {
    const p = AUDIO_EQ_PRESETS.find((item) => item.id === presetId);
    if (!p) return;
    setActivePresetId(p.id);
    setEqGains([...p.gains]);
    setHighPassHz(p.highPassHz);
    setCompressorEnabled(p.compressorEnabled);
    playUiSound('tick');
  };

  const masteringConfig: AudioMasteringConfig = {
    eqGains,
    highPassHz,
    compressorEnabled,
    compressorThresholdDb,
    compressorRatio,
    outputGainDb,
  };

  const handleExportMastered = async (sendToStudio = false) => {
    const buf = audioBufferRef.current;
    if (!buf || !sourceFile) return;
    setExportingMaster(true);
    try {
      const res = await renderMasteredAudioOffline(buf, masteringConfig);
      const stem = sourceFile.name.replace(/\.[^/.]+$/, '') || 'audio';
      const filename = `${stem}_mastered.wav`;
      if (sendToStudio && onOpenFileInStudio) {
        const outFile = new File([res.blob], filename, { type: 'audio/wav' });
        registerLocalFile(outFile);
        onOpenFileInStudio(outFile);
        URL.revokeObjectURL(res.url);
        playUiSound('success');
        onToast(`Sent ${filename} to Core Studio`);
      } else {
        const a = document.createElement('a');
        a.href = res.url;
        a.download = filename;
        a.click();
        setTimeout(() => URL.revokeObjectURL(res.url), 4000);
        playUiSound('success');
        onToast(`Exported mastered ${filename}`);
      }
    } catch (err: any) {
      onToast(err?.message || 'Offline audio mastering failed.');
    } finally {
      setExportingMaster(false);
    }
  };

  const handleExportChaptersZip = async () => {
    const buf = audioBufferRef.current;
    if (!buf || !sourceFile || chapters.length === 0) return;
    setExportingChapters(true);
    try {
      const res = await exportSilenceChaptersZip(buf, chapters, sourceFile.name);
      const a = document.createElement('a');
      a.href = res.url;
      a.download = res.filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(res.url), 4000);
      playUiSound('success');
      onToast(`Exported ${chapters.length} chapter WAVs in ${res.filename}`);
    } catch (err: any) {
      onToast(err?.message || 'Chapter ZIP export failed.');
    } finally {
      setExportingChapters(false);
    }
  };

  return (
    <LabDropZone
      acceptKinds={['audio']}
      expectedLabel="WAV, MP3, FLAC, or OGG audio"
      onFilesDrop={(files) => {
        if (files[0]) void loadAudioFile(files[0]);
      }}
      onInvalidDrop={onToast}
      className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.wav,.mp3,.ogg,.m4a,.flac"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void loadAudioFile(f);
          e.target.value = '';
        }}
      />

      {/* Left: Spectrogram Stage + 10-Band Graphic Equalizer */}
      <div className="space-y-4">
        <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
                <Upload className="w-3.5 h-3.5" />
                <span>{sourceFile ? 'Open Audio' : 'Load Audio File'}</span>
              </Button>
              <Button
                variant={isPlaying ? 'primary' : 'secondary'}
                size="sm"
                disabled={!audioInfo}
                onClick={togglePlay}
              >
                {isPlaying ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Stop' : 'Audition Live'}</span>
              </Button>
              <Button
                variant={bypassFx ? 'primary' : 'secondary'}
                size="sm"
                disabled={!audioInfo}
                onClick={() => setBypassFx((b) => !b)}
              >
                <span>{bypassFx ? 'Bypassed (Dry)' : 'FX Active (Wet)'}</span>
              </Button>
            </div>
            <Button variant="secondary" size="sm" onClick={() => applyPreset('flat')}>
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset EQ</span>
            </Button>
          </div>

          {decoding ? (
            <div className="py-16 flex items-center justify-center gap-2 text-xs text-[var(--stator-fg-muted)]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Computing STFT frequency spectrogram &amp; BPM tempo…</span>
            </div>
          ) : audioInfo ? (
            <>
              <div className="rounded-xl overflow-hidden border border-[var(--stator-border)] bg-[#0D0E10] p-2">
                <canvas
                  ref={specCanvasRef}
                  width={840}
                  height={190}
                  className="w-full h-[190px] rounded"
                />
              </div>

              {/* Tabular Telemetry Readout (Zero-Pill discipline) */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 border-t border-[var(--stator-border)]">
                <div>
                  <div className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                    Detected Tempo
                  </div>
                  <div className="text-sm font-mono font-semibold tabular-nums text-[var(--stator-fg)]">
                    {bpmResult && bpmResult.bpm > 0 ? `${bpmResult.bpm} BPM` : '—'}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                    {bpmResult && bpmResult.bpm > 0
                      ? `${Math.round(bpmResult.confidence * 100)}% rhythmic lock`
                      : 'Speech / ambient'}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                    Peak Level
                  </div>
                  <div className="text-sm font-mono font-semibold tabular-nums text-[var(--stator-fg)]">
                    {audioInfo.peakDbfs} dBFS
                  </div>
                  <div className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                    {audioInfo.channels === 1 ? 'Mono' : `${audioInfo.channels}ch Stereo`}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                    Sample Rate
                  </div>
                  <div className="text-sm font-mono font-semibold tabular-nums text-[var(--stator-fg)]">
                    {(audioInfo.sampleRate / 1000).toFixed(1)} kHz
                  </div>
                  <div className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                    {audioInfo.durationSec.toFixed(2)}s length
                  </div>
                </div>
                <div>
                  <div className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                    Silence Chapters
                  </div>
                  <div className="text-sm font-mono font-semibold tabular-nums text-[var(--stator-fg)]">
                    {chapters.length} segment{chapters.length === 1 ? '' : 's'}
                  </div>
                  <div className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                    at {silenceDb} dB gate
                  </div>
                </div>
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full rounded-xl border border-dashed border-[var(--stator-border-control)] hover:bg-[var(--stator-surface-2)]/50 py-16 px-4 text-center space-y-2 cursor-pointer transition-colors"
            >
              <Activity className="w-7 h-7 mx-auto text-[var(--stator-fg-muted)]" />
              <p className="text-sm font-medium text-[var(--stator-fg)]">
                Load an audio track for Spectrogram, BPM, 10-Band EQ &amp; Silence Splitting
              </p>
              <p className="text-xs text-[var(--stator-fg-muted)]">
                100% local Web Audio DSP mastering with real-time A/B audition and offline WAV export.
              </p>
            </button>
          )}
        </div>

        {/* 10-Band Graphic Equalizer */}
        <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[var(--stator-fg)]">
              10-Band Parametric Graphic EQ
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {AUDIO_EQ_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => applyPreset(p.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer ${
                    activePresetId === p.id
                      ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-transparent'
                      : 'bg-[var(--stator-surface-2)] text-[var(--stator-fg-muted)] border-[var(--stator-border)] hover:text-[var(--stator-fg)]'
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-10 gap-2 pt-2">
            {EQ_FREQUENCIES.map((freq, idx) => {
              const gain = eqGains[idx] ?? 0;
              return (
                <div
                  key={freq}
                  className="flex flex-col items-center gap-1.5 py-2 px-1 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)]"
                >
                  <span className="text-[11px] font-mono tabular-nums text-[var(--stator-fg)]">
                    {gain > 0 ? `+${gain}` : gain}dB
                  </span>
                  <div className="h-24 flex items-center justify-center">
                    <div className="w-20 -rotate-90">
                      <PrecisionSlider
                        aria-label={`EQ ${formatFreqLabel(freq)} Hz`}
                        min={-12}
                        max={12}
                        step={0.5}
                        unit="dB"
                        value={gain}
                        defaultValueForReset={0}
                        onChange={(val) => {
                          setActivePresetId('custom');
                          setEqGains((prev) => prev.map((g, i) => (i === idx ? val : g)));
                        }}
                        className="w-full"
                      />
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                    {formatFreqLabel(freq)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Dynamics Cleanup, Silence Chapter Splitter & Export */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-2.5">
            <span className="text-xs font-semibold text-[var(--stator-fg)]">
              Voice Cleanup &amp; Dynamics
            </span>
            <PrecisionSlider
              label="High-Pass Rumble Filter"
              value={highPassHz}
              min={0}
              max={240}
              step={5}
              unit="Hz"
              onChange={setHighPassHz}
            />
            <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
              <span>Voice Dynamics Compressor</span>
              <ToggleSwitch
                checked={compressorEnabled}
                onChange={setCompressorEnabled}
                ariaLabel="Voice Dynamics Compressor"
              />
            </div>
            {compressorEnabled && (
              <>
                <PrecisionSlider
                  label="Threshold"
                  value={compressorThresholdDb}
                  min={-40}
                  max={-2}
                  step={1}
                  unit="dB"
                  onChange={setCompressorThresholdDb}
                />
                <PrecisionSlider
                  label="Compression Ratio"
                  value={compressorRatio}
                  min={1.5}
                  max={12}
                  step={0.5}
                  unit=":1"
                  onChange={setCompressorRatio}
                />
              </>
            )}
            <PrecisionSlider
              label="Output Makeup Gain"
              value={outputGainDb}
              min={-12}
              max={12}
              step={0.5}
              unit="dB"
              onChange={setOutputGainDb}
            />
          </div>

          <div className="space-y-2.5 pt-3 border-t border-[var(--stator-border)]">
            <div className="flex items-center gap-1.5">
              <Scissors className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
              <span className="text-xs font-semibold text-[var(--stator-fg)]">
                Silence Chapter Splitter
              </span>
            </div>
            <PrecisionSlider
              label="Silence Threshold"
              value={silenceDb}
              min={-55}
              max={-15}
              step={1}
              unit="dB"
              onChange={setSilenceDb}
            />
            <PrecisionSlider
              label="Min Gap Duration"
              value={minSilenceSec}
              min={0.2}
              max={2.5}
              step={0.1}
              unit="s"
              onChange={setMinSilenceSec}
            />
            {chapters.length > 0 && (
              <div className="max-h-28 overflow-y-auto space-y-1 text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                {chapters.map((ch) => (
                  <div
                    key={ch.index}
                    className="flex items-center justify-between px-2 py-1 rounded bg-[var(--stator-surface-2)]"
                  >
                    <span className="text-[var(--stator-fg)]">Chapter {ch.index}</span>
                    <span>
                      {ch.startSec.toFixed(1)}s – {ch.endSec.toFixed(1)}s ({ch.durationSec.toFixed(1)}s)
                    </span>
                  </div>
                ))}
              </div>
            )}
            <Button
              variant="secondary"
              size="sm"
              disabled={!audioInfo || chapters.length === 0 || exportingChapters}
              onClick={() => void handleExportChaptersZip()}
              className="w-full"
            >
              <Package className="w-3.5 h-3.5" />
              <span>
                {exportingChapters
                  ? 'Packaging ZIP…'
                  : `Export ${chapters.length} Chapter WAVs (.zip)`}
              </span>
            </Button>
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
          <Button
            variant="primary"
            disabled={!audioInfo || exportingMaster}
            onClick={() => void handleExportMastered(false)}
            className="w-full"
          >
            {exportingMaster ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Rendering Master WAV…</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Export Mastered WAV</span>
              </>
            )}
          </Button>
          {onOpenFileInStudio && (
            <Button
              variant="secondary"
              size="sm"
              disabled={!audioInfo || exportingMaster}
              onClick={() => void handleExportMastered(true)}
              className="w-full"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Master to Core Studio</span>
            </Button>
          )}
        </div>
      </div>
    </LabDropZone>
  );
};
