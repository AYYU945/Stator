import React, { useEffect, useRef, useState } from 'react';
import { Upload, Download, Sliders, Loader2, ArrowUpRight, Repeat } from 'lucide-react';
import {
  buildPitchTempoFilterChain,
  processAudioPitchTempoLoop,
} from '../../utils/audioToolsEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl, ToggleSwitch } from '../ui/Primitives.tsx';
import { LabDropZone } from '../ui/LabDropZone.tsx';

const AUDIO_PRESETS = [
  { id: 'normal', label: 'Normal', semi: 0, tempo: 1.0 },
  { id: 'warm', label: 'Warm Bass', semi: -2, tempo: 0.95 },
  { id: 'nightcore', label: 'Nightcore', semi: 3, tempo: 1.25 },
  { id: 'lofi', label: 'Lo-Fi Slowed', semi: -2.5, tempo: 0.85 },
  { id: 'deep', label: 'Deep Voice', semi: -5, tempo: 1.0 },
];

export interface PitchLoopTabProps {
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

export const PitchLoopTab: React.FC<PitchLoopTabProps> = ({
  onOpenFileInStudio,
  onToast,
}) => {
  const [audioFile, setAudioFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [semitones, setSemitones] = useState(0);
  const [tempo, setTempo] = useState(1.0);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [crossfadeMs, setCrossfadeMs] = useState(400);
  const [normalizeLufs, setNormalizeLufs] = useState(false);
  const [outputFormat, setOutputFormat] = useState<'MP3' | 'WAV' | 'OGG' | 'M4R'>('MP3');

  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ blob: Blob; url: string; outputName: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    };
  }, [sourceUrl]);

  useEffect(() => {
    return () => {
      if (result?.url) URL.revokeObjectURL(result.url);
    };
  }, [result]);

  const filterPreview = buildPitchTempoFilterChain(semitones, tempo, 44100);

  const handleLoadFile = (file: File, fromTray = false) => {
    if (!fromTray) registerLocalFile(file);
    const url = URL.createObjectURL(file);
    setSourceUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    setAudioFile(file);
    setResult(null);
    if (!fromTray) playUiSound('click');
  };

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['audio'] },
    (file) => handleLoadFile(file, true)
  );

  const handleProcess = async () => {
    if (!audioFile) return;
    setProcessing(true);
    setProgress(5);
    try {
      const out = await processAudioPitchTempoLoop(
        audioFile,
        {
          semitones,
          tempo,
          crossfadeLoopMs: loopEnabled ? crossfadeMs : 0,
          normalizeLufs,
          outputFormat,
        },
        setProgress
      );
      setResult(out);
      playUiSound('success');
      onToast(`Processed ${out.outputName}`);
    } catch (err: any) {
      onToast(err?.message || 'Audio processing failed.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <LabDropZone
      acceptKinds={['audio', 'video']}
      expectedLabel="audio or video file"
      onFilesDrop={(files) => {
        if (files[0]) handleLoadFile(files[0]);
      }}
      onInvalidDrop={onToast}
      className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadFile(f);
          e.target.value = '';
        }}
      />

      {/* Left Source + Processed Audition Stage */}
      <div className="flex flex-col gap-4">
        <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-8 px-3 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{audioFile ? 'Replace Audio' : 'Upload Audio File'}</span>
            </button>
            {audioFile && (
              <span className="text-[11px] font-mono text-[var(--stator-fg-muted)] truncate max-w-[260px]">
                {audioFile.name}
              </span>
            )}
          </div>

          {!audioFile ? (
            <div className="rounded-lg border border-[var(--stator-border)] bg-[var(--stator-surface-2)] py-12 px-6 text-center space-y-2">
              <Sliders className="w-7 h-7 text-[var(--stator-fg)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--stator-fg)]">
                Pitch Shifter, Tempo &amp; Seamless Loop Studio
              </p>
              <p className="text-xs text-[var(--stator-fg-muted)] max-w-sm mx-auto">
                Shift pitch independently of playback tempo, craft clickless equal-power audio loops, and export MP3, WAV, OGG, or iPhone M4R ringtones.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] p-3.5 space-y-2">
                <p className="text-[11px] font-mono text-[var(--stator-fg-muted)]">ORIGINAL SOURCE</p>
                {sourceUrl && <audio src={sourceUrl} controls className="w-full h-9" />}
              </div>

              {result && (
                <div className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-strong)] p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] font-mono text-[var(--stator-fg)] inline-flex items-center gap-1.5">
                      <Repeat className="w-3 h-3" />
                      <span>PROCESSED OUTPUT ({result.outputName})</span>
                    </p>
                    <span className="text-[10px] font-mono text-[var(--stator-fg-muted)]">
                      {loopEnabled ? 'Loop audition enabled' : 'Single pass'}
                    </span>
                  </div>
                  <audio
                    src={result.url}
                    controls
                    loop={loopEnabled}
                    className="w-full h-9"
                  />
                </div>
              )}
            </div>
          )}

          <div className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] px-3 py-2 flex items-center justify-between text-[11px] font-mono text-[var(--stator-fg-muted)]">
            <span>FFmpeg Graph</span>
            <span className="text-[var(--stator-fg)] truncate max-w-[360px]">{filterPreview}</span>
          </div>
        </div>

        {/* Quick Style Presets */}
        <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-2.5">
          <p className="text-[11px] font-medium text-[var(--stator-fg-muted)]">Quick Tuning Presets</p>
          <div className="flex flex-wrap gap-1.5">
            {AUDIO_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSemitones(p.semi);
                  setTempo(p.tempo);
                  playUiSound('tick');
                }}
                className="h-8 px-3 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] hover:border-[var(--stator-fg)] text-xs text-[var(--stator-fg)] cursor-pointer transition-colors"
              >
                {p.label}{' '}
                <span className="font-mono text-[10px] text-[var(--stator-fg-muted)] ml-1">
                  {p.semi > 0 ? `+${p.semi}` : p.semi}st · {p.tempo}×
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right DSP Controls */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
              <span>Pitch Shift</span>
              <span className="text-[var(--stator-fg)]">
                {semitones > 0 ? `+${semitones}` : semitones} semitones
              </span>
            </div>
            <PrecisionSlider
              aria-label="Pitch shift in semitones"
              min={-12}
              max={12}
              step={0.5}
              value={semitones}
              defaultValueForReset={0}
              onChange={setSemitones}
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
              <span>Playback Tempo</span>
              <span className="text-[var(--stator-fg)]">{tempo.toFixed(2)}×</span>
            </div>
            <PrecisionSlider
              aria-label="Audio playback tempo multiplier"
              min={0.5}
              max={2.0}
              step={0.05}
              value={tempo}
              defaultValueForReset={1.0}
              onChange={setTempo}
            />
          </div>

          <div className="space-y-2.5 pt-3 border-t border-[var(--stator-border)]">
            <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
              <span>Seamless Crossfade Loop</span>
              <ToggleSwitch
                ariaLabel="Enable equal-power crossfade loop"
                checked={loopEnabled}
                onChange={setLoopEnabled}
              />
            </div>

            {loopEnabled && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>Overlap Crossfade</span>
                  <span className="text-[var(--stator-fg)]">{crossfadeMs} ms</span>
                </div>
                <PrecisionSlider
                  aria-label="Seamless loop crossfade milliseconds"
                  min={100}
                  max={2000}
                  step={50}
                  value={crossfadeMs}
                  defaultValueForReset={400}
                  onChange={setCrossfadeMs}
                />
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
              <span>Loudness Normalize (-16 LUFS)</span>
              <ToggleSwitch
                ariaLabel="Normalize output to -16 LUFS"
                checked={normalizeLufs}
                onChange={setNormalizeLufs}
              />
            </div>
          </div>

          <div className="space-y-1.5 pt-3 border-t border-[var(--stator-border)]">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Output Format
            </label>
            <SegmentedControl
              layoutId="stator-audio-out-fmt"
              ariaLabel="Processed audio output format"
              size="xs"
              fullWidth
              value={outputFormat}
              onChange={setOutputFormat}
              options={[
                { value: 'MP3', label: 'MP3' },
                { value: 'WAV', label: 'WAV' },
                { value: 'OGG', label: 'OGG' },
                { value: 'M4R', label: 'M4R' },
              ]}
            />
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
          <Button
            variant="primary"
            disabled={!audioFile || processing}
            onClick={() => void handleProcess()}
            className="w-full"
          >
            {processing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Processing ({progress}%)…</span>
              </>
            ) : (
              <span>Render Audio ({outputFormat})</span>
            )}
          </Button>
          {result && (
            <div className="space-y-1.5">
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
              {onOpenFileInStudio && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    onOpenFileInStudio(
                      new File([result.blob], result.outputName, { type: result.blob.type })
                    )
                  }
                  className="w-full"
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                  <span>Open in Studio</span>
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </LabDropZone>
  );
};
