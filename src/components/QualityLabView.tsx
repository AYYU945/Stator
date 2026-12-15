import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  FlaskConical,
  Upload,
  Play,
  Pause,
  Loader2,
  Download,
  Check,
  Columns,
  SplitSquareHorizontal,
  Flame,
  Plus,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  DEFAULT_PRESET_SETTINGS,
  PresetSettings,
  QueueItem,
  formatFileSize,
} from '../types/queue.ts';
import { convertClientImage } from '../utils/converter.ts';
import { analyzeImageQualityAndDiff, ImageQualityMetrics } from '../utils/qualityMetrics.ts';
import { ffmpegManager } from '../utils/ffmpegManager.ts';
import { BeforeAfterSlider } from './inspector/BeforeAfterSlider.tsx';
import {
  STATOR_SPRING,
  STATOR_TRANSITION,
  getRowStaggerDelay,
  useStatorReducedMotion,
} from '../lib/motion.ts';
import { playUiSound } from '../lib/uiSound.ts';
import {
  AnimatedCheckmark,
  AnimatedNumber,
  MorphIcon,
  PrecisionSlider,
  SegmentedControl,
} from './ui/Primitives.tsx';

interface CandidateSlotConfig {
  id: string;
  label: string;
  targetFormat: string;
  imageQuality: number;
  imageResize: PresetSettings['imageResize'];
  videoBitrate: PresetSettings['videoBitrate'];
  audioBitrate: PresetSettings['audioBitrate'];
}

interface CandidateOutput {
  id: string;
  label: string;
  targetFormat: string;
  preset: PresetSettings;
  url: string;
  blob: Blob;
  sizeBytes: number;
  metrics?: ImageQualityMetrics | null;
  diffDataUrl?: string | null;
  elapsedSec: string;
  dimensions?: string;
}

export interface QualityLabViewProps {
  queue: QueueItem[];
  onApplyCandidatePreset: (format: string, preset: PresetSettings) => void;
  onToast: (msg: string) => void;
}

function defaultSlotsForType(kind: 'image' | 'audio' | 'video'): CandidateSlotConfig[] {
  if (kind === 'audio') {
    return [
      {
        id: 'slot-1',
        label: 'MP3 192k (-16 LUFS)',
        targetFormat: 'MP3',
        imageQuality: 85,
        imageResize: 'original',
        videoBitrate: 'balanced',
        audioBitrate: '192k',
      },
      {
        id: 'slot-2',
        label: 'MP3 128k Compact',
        targetFormat: 'MP3',
        imageQuality: 85,
        imageResize: 'original',
        videoBitrate: 'balanced',
        audioBitrate: '128k',
      },
    ];
  }
  if (kind === 'video') {
    return [
      {
        id: 'slot-1',
        label: 'MP4 High (CRF 18)',
        targetFormat: 'MP4',
        imageQuality: 85,
        imageResize: 'original',
        videoBitrate: 'high',
        audioBitrate: '192k',
      },
      {
        id: 'slot-2',
        label: 'MP4 Compact (CRF 28)',
        targetFormat: 'MP4',
        imageQuality: 85,
        imageResize: 'original',
        videoBitrate: 'compact',
        audioBitrate: '128k',
      },
    ];
  }
  return [
    {
      id: 'slot-1',
      label: 'WebP Balanced (82%)',
      targetFormat: 'WEBP',
      imageQuality: 82,
      imageResize: 'original',
      videoBitrate: 'balanced',
      audioBitrate: '192k',
    },
    {
      id: 'slot-2',
      label: 'WebP Compact (62%)',
      targetFormat: 'WEBP',
      imageQuality: 62,
      imageResize: 'original',
      videoBitrate: 'balanced',
      audioBitrate: '192k',
    },
    {
      id: 'slot-3',
      label: 'JPEG High (86%)',
      targetFormat: 'JPEG',
      imageQuality: 86,
      imageResize: 'original',
      videoBitrate: 'balanced',
      audioBitrate: '192k',
    },
  ];
}

export const QualityLabView: React.FC<QualityLabViewProps> = ({
  queue,
  onApplyCandidatePreset,
  onToast,
}) => {
  const availableSources = queue.filter((q) => Boolean(q.file));
  const [selectedQueueId, setSelectedQueueId] = useState<string>(availableSources[0]?.id || '');
  const [localFile, setLocalFile] = useState<File | null>(null);
  const [localPreviewUrl, setLocalPreviewUrl] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<CandidateOutput[]>([]);
  const [activeCandidateId, setActiveCandidateId] = useState<string>('');
  const [viewMode, setViewMode] = useState<'split' | 'side-by-side' | 'diff'>('split');
  const [diffGain, setDiffGain] = useState<4 | 8 | 16>(8);
  const [isRunning, setIsRunning] = useState(false);

  const activeSourceFile: File | null =
    localFile || availableSources.find((q) => q.id === selectedQueueId)?.file || null;

  const sourceKind: 'image' | 'audio' | 'video' = activeSourceFile?.type.startsWith('audio/')
    ? 'audio'
    : activeSourceFile?.type.startsWith('video/')
    ? 'video'
    : 'image';

  const [slots, setSlots] = useState<CandidateSlotConfig[]>(() => defaultSlotsForType('image'));

  // Synced A/B audio/video refs
  const mediaARef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const mediaBRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const [abPlaying, setAbPlaying] = useState(false);
  const [abActiveTrack, setAbActiveTrack] = useState<'A' | 'B'>('B');
  const [abTime, setAbTime] = useState(0);
  const [abDuration, setAbDuration] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const candidatesRef = useRef<CandidateOutput[]>([]);
  candidatesRef.current = candidates;

  useEffect(() => {
    setSlots(defaultSlotsForType(sourceKind));
  }, [sourceKind]);

  useEffect(() => {
    if (!activeSourceFile) {
      setLocalPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(activeSourceFile);
    setLocalPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [activeSourceFile]);

  useEffect(() => {
    return () => {
      candidatesRef.current.forEach((c) => URL.revokeObjectURL(c.url));
    };
  }, []);

  // Re-generate pixel diff heatmap when user switches amplification gain (4x / 8x / 16x)
  useEffect(() => {
    if (!activeSourceFile || sourceKind !== 'image' || candidates.length === 0) return;
    let cancelled = false;
    (async () => {
      const updated = await Promise.all(
        candidates.map(async (c) => {
          const analysis = await analyzeImageQualityAndDiff(activeSourceFile, c.blob, diffGain);
          return analysis
            ? { ...c, metrics: analysis.metrics, diffDataUrl: analysis.diffDataUrl }
            : c;
        })
      );
      if (!cancelled) {
        setCandidates(updated);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diffGain]);

  // Apply solo A/B mute switching cleanly
  useEffect(() => {
    if (mediaARef.current) mediaARef.current.muted = abActiveTrack !== 'A';
    if (mediaBRef.current) mediaBRef.current.muted = abActiveTrack !== 'B';
  }, [abActiveTrack, activeCandidateId]);

  const clearCandidates = () => {
    candidates.forEach((c) => URL.revokeObjectURL(c.url));
    setCandidates([]);
    setActiveCandidateId('');
    setAbPlaying(false);
    setAbTime(0);
  };

  const updateSlot = (id: string, patch: Partial<CandidateSlotConfig>) => {
    setSlots((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  };

  const addSlot = () => {
    if (slots.length >= 4) return;
    const base = defaultSlotsForType(sourceKind)[0];
    setSlots((prev) => [
      ...prev,
      {
        ...base,
        id: `slot-${Date.now()}`,
        label: `Candidate ${prev.length + 1}`,
        imageQuality: 75,
      },
    ]);
  };

  const removeSlot = (id: string) => {
    if (slots.length <= 2) return;
    setSlots((prev) => prev.filter((s) => s.id !== id));
  };

  const runComparison = async () => {
    if (!activeSourceFile) {
      onToast('Select or upload a file to benchmark.');
      return;
    }
    clearCandidates();
    setIsRunning(true);

    try {
      if (sourceKind === 'image') {
        // Genuine parallel image encoding across the OffscreenCanvas worker pool
        const built = await Promise.all(
          slots.map(async (slot, idx) => {
            const preset: PresetSettings = {
              ...DEFAULT_PRESET_SETTINGS,
              imageQuality: slot.imageQuality,
              imageResize: slot.imageResize,
            };
            const t0 = performance.now();
            const res = await convertClientImage(activeSourceFile, slot.targetFormat, preset);
            const analysis = await analyzeImageQualityAndDiff(
              activeSourceFile,
              res.blob,
              diffGain
            );
            return {
              id: `cand-${idx}-${Date.now()}`,
              label: slot.label || `${slot.targetFormat} (${slot.imageQuality}%)`,
              targetFormat: slot.targetFormat,
              preset,
              url: res.url,
              blob: res.blob,
              sizeBytes: res.sizeBytes,
              metrics: analysis?.metrics || null,
              diffDataUrl: analysis?.diffDataUrl || null,
              elapsedSec: `${((performance.now() - t0) / 1000).toFixed(2)}s`,
              dimensions: `${res.width} × ${res.height}`,
            } satisfies CandidateOutput;
          })
        );
        setCandidates(built);
        setActiveCandidateId(built[0]?.id || '');
        playUiSound('success');
        onToast(`Encoded ${built.length} candidates in parallel with PSNR + SSIM + Diff Heatmap`);
      } else {
        const built: CandidateOutput[] = [];
        for (let idx = 0; idx < slots.length; idx++) {
          const slot = slots[idx];
          const preset: PresetSettings =
            sourceKind === 'audio'
              ? {
                  ...DEFAULT_PRESET_SETTINGS,
                  audioBitrate: slot.audioBitrate,
                  normalizeAudio: idx === 0,
                }
              : {
                  ...DEFAULT_PRESET_SETTINGS,
                  videoBitrate: slot.videoBitrate,
                };
          const res = await ffmpegManager.transcodeMedia(
            activeSourceFile,
            slot.targetFormat,
            () => {},
            preset
          );
          built.push({
            id: `cand-${idx}-${Date.now()}`,
            label: slot.label || `${slot.targetFormat} #${idx + 1}`,
            targetFormat: slot.targetFormat,
            preset,
            url: res.url,
            blob: res.blob,
            sizeBytes: res.sizeBytes,
            elapsedSec: res.duration,
          });
        }
        setCandidates(built);
        setActiveCandidateId(built[0]?.id || '');
        playUiSound('success');
        onToast(`${sourceKind === 'audio' ? 'Audio' : 'Video'} candidates ready for synced A/B playback`);
      }
    } catch (err: any) {
      playUiSound('subtleError');
      onToast(err?.message || 'Quality Lab benchmark failed');
    } finally {
      setIsRunning(false);
    }
  };

  const toggleSyncedPlayback = () => {
    const a = mediaARef.current;
    const b = mediaBRef.current;
    if (!a || !b) return;
    if (abPlaying) {
      a.pause();
      b.pause();
      setAbPlaying(false);
    } else {
      const targetTime = a.currentTime;
      b.currentTime = targetTime;
      a.muted = abActiveTrack !== 'A';
      b.muted = abActiveTrack !== 'B';
      void Promise.all([a.play().catch(() => {}), b.play().catch(() => {})]);
      setAbPlaying(true);
    }
  };

  const seekSyncedMedia = (sec: number) => {
    setAbTime(sec);
    if (mediaARef.current) mediaARef.current.currentTime = sec;
    if (mediaBRef.current) mediaBRef.current.currentTime = sec;
  };

  const activeCandidate = candidates.find((c) => c.id === activeCandidateId) || candidates[0] || null;
  const bestSsimId =
    sourceKind === 'image' && candidates.length > 0
      ? [...candidates].sort((a, b) => (b.metrics?.ssim ?? 0) - (a.metrics?.ssim ?? 0))[0]?.id
      : null;

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*,audio/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            setLocalFile(f);
            clearCandidates();
          }
          e.target.value = '';
        }}
      />

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[var(--stator-border)]">
        <div>
          <p className="text-xs font-medium text-[var(--stator-fg-muted)] mb-1 inline-flex items-center gap-1.5">
            <FlaskConical className="w-3.5 h-3.5" />
            <span>Encoder comparison, SSIM/PSNR &amp; diff analysis</span>
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--stator-fg)]">
            Quality Lab
          </h2>
          <p className="text-xs sm:text-sm text-[var(--stator-fg-muted)] mt-1">
            Configure custom candidate slots, encode in parallel, inspect PSNR/SSIM &amp; amplified pixel-diff heatmaps, or audition synced A/B audio and video.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {availableSources.length > 0 && (
            <select
              value={localFile ? '__local__' : selectedQueueId}
              onChange={(e) => {
                setLocalFile(null);
                setSelectedQueueId(e.target.value);
                clearCandidates();
              }}
              aria-label="Choose source from active studio"
              className="h-9 px-3 rounded-lg bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] max-w-[220px]"
            >
              {availableSources.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.name} ({q.sizeFormatted})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-9 px-3 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Choose File</span>
          </button>
          <button
            type="button"
            disabled={!activeSourceFile || isRunning}
            onClick={runComparison}
            className="h-9 px-4 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] disabled:opacity-45 text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            {isRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isRunning ? 'Encoding Candidates…' : 'Run Real Comparison'}</span>
          </button>
        </div>
      </div>

      {!activeSourceFile ? (
        <div className="rounded-xl border border-dashed border-[var(--stator-border-control)] bg-[var(--stator-surface)] py-16 text-center space-y-3">
          <p className="text-sm font-semibold text-[var(--stator-fg)]">No media selected for comparison</p>
          <p className="text-xs text-[var(--stator-fg-muted)]">
            Choose an image, video, or audio file to generate real candidate outputs and inspect differences.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-9 px-4 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium cursor-pointer transition-colors"
          >
            Browse Media File
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Candidate Matrix Configurator */}
          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-3 stator-surface-elevated">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                <span className="font-mono text-[var(--stator-fg-subtle)] mr-2">Reference:</span>
                <span className="font-semibold text-[var(--stator-fg)]">{activeSourceFile.name}</span>
                <span className="font-mono text-[var(--stator-fg-muted)] ml-2 tabular-nums">
                  {formatFileSize(activeSourceFile.size)}
                </span>
              </div>
              {slots.length < 4 && (
                <button
                  type="button"
                  onClick={addSlot}
                  className="h-7 px-2.5 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Add Candidate ({slots.length}/4)</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {slots.map((slot, idx) => (
                <div
                  key={slot.id}
                  className="p-2.5 rounded-lg bg-[var(--stator-surface-2)]/60 border border-[var(--stator-border)] space-y-2"
                >
                  <div className="flex items-center justify-between gap-1">
                    <input
                      type="text"
                      aria-label={`Candidate ${idx + 1} label`}
                      value={slot.label}
                      onChange={(e) => updateSlot(slot.id, { label: e.target.value })}
                      className="flex-1 min-w-0 px-1.5 py-0.5 rounded bg-transparent text-xs font-semibold text-[var(--stator-fg)]"
                    />
                    {slots.length > 2 && (
                      <button
                        type="button"
                        onClick={() => removeSlot(slot.id)}
                        aria-label={`Remove candidate ${idx + 1}`}
                        className="p-1.5 text-[var(--stator-fg-subtle)] hover:text-[var(--stator-danger)] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label={`Candidate ${idx + 1} target format`}
                      value={slot.targetFormat}
                      onChange={(e) => updateSlot(slot.id, { targetFormat: e.target.value })}
                      className="h-8 px-1.5 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
                    >
                      {sourceKind === 'image' ? (
                        <>
                          <option value="WEBP">WEBP</option>
                          <option value="JPEG">JPEG</option>
                          <option value="PNG">PNG</option>
                          <option value="AVIF">AVIF</option>
                        </>
                      ) : sourceKind === 'audio' ? (
                        <>
                          <option value="MP3">MP3</option>
                          <option value="AAC">AAC</option>
                          <option value="OGG">OGG</option>
                          <option value="WAV">WAV</option>
                        </>
                      ) : (
                        <>
                          <option value="MP4">MP4</option>
                          <option value="WEBM">WEBM</option>
                        </>
                      )}
                    </select>

                    {sourceKind === 'image' ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={15}
                          max={100}
                          value={slot.imageQuality}
                          onChange={(e) =>
                            updateSlot(slot.id, {
                              imageQuality: Math.max(15, Math.min(100, Number(e.target.value) || 80)),
                            })
                          }
                          aria-label="Candidate quality"
                          className="w-full h-7 px-1.5 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-[11px] font-mono text-[var(--stator-fg)]"
                        />
                        <span className="text-[10px] font-mono text-[var(--stator-fg-subtle)]">%</span>
                      </div>
                    ) : sourceKind === 'audio' ? (
                      <select
                        value={slot.audioBitrate}
                        onChange={(e) =>
                          updateSlot(slot.id, { audioBitrate: e.target.value as any })
                        }
                        className="h-7 px-1.5 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-[11px] font-mono text-[var(--stator-fg)]"
                      >
                        <option value="320k">320k</option>
                        <option value="192k">192k</option>
                        <option value="128k">128k</option>
                        <option value="64k">64k</option>
                      </select>
                    ) : (
                      <select
                        value={slot.videoBitrate}
                        onChange={(e) =>
                          updateSlot(slot.id, { videoBitrate: e.target.value as any })
                        }
                        className="h-7 px-1.5 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)]"
                      >
                        <option value="high">High</option>
                        <option value="balanced">Balanced</option>
                        <option value="compact">Compact</option>
                      </select>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Candidate Results Grid */}
          {candidates.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {candidates.map((cand, idx) => {
                const deltaPct = Math.round(
                  ((activeSourceFile.size - cand.sizeBytes) / activeSourceFile.size) * 100
                );
                const isSelected = cand.id === activeCandidate?.id;
                const isHighestFidelity = cand.id === bestSsimId;
                return (
                  <motion.div
                    key={cand.id}
                    initial={{ opacity: 0, y: 10, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{
                      ...STATOR_SPRING.editorial,
                      delay: getRowStaggerDelay(idx),
                    }}
                    onClick={() => {
                      playUiSound('tick');
                      setActiveCandidateId(cand.id);
                    }}
                    className={`rounded-xl bg-[var(--stator-surface)] border p-4 space-y-3 cursor-pointer stator-card-interactive ${
                      isSelected
                        ? 'border-[var(--stator-cta-bg)] ring-1 ring-[var(--stator-cta-bg)]/25'
                        : 'border-[var(--stator-border)] hover:border-[var(--stator-border-control)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--stator-fg)] truncate inline-flex items-center gap-1.5">
                          {isSelected && (
                            <AnimatedCheckmark className="w-3.5 h-3.5 text-[var(--stator-cta-bg)] shrink-0" />
                          )}
                          <span className="truncate">{cand.label}</span>
                        </p>
                        <p className="text-[11px] font-mono text-[var(--stator-fg-muted)] mt-0.5 tabular-nums">
                          {cand.dimensions ? `${cand.dimensions} · ` : ''}
                          {cand.elapsedSec}
                        </p>
                      </div>
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[var(--stator-surface-2)] text-[var(--stator-fg)] shrink-0">
                        {cand.targetFormat}
                      </span>
                    </div>

                    <div className="flex items-baseline justify-between font-mono tabular-nums">
                      <span className="text-lg font-semibold text-[var(--stator-fg)]">
                        {formatFileSize(cand.sizeBytes)}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          deltaPct >= 0 ? 'text-[var(--stator-success)]' : 'text-[var(--stator-warning)]'
                        }`}
                      >
                        <AnimatedNumber
                          value={Math.abs(deltaPct)}
                          format={(n) =>
                            deltaPct >= 0 ? `↓ -${Math.round(n)}%` : `↑ +${Math.round(n)}%`
                          }
                        />
                      </span>
                    </div>

                    {cand.metrics && (
                      <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-[var(--stator-border)] text-[11px] font-mono tabular-nums">
                        <div>
                          <span className="text-[var(--stator-fg-subtle)] block text-[10px]">PSNR</span>
                          <span className="font-semibold text-[var(--stator-fg)]">
                            <AnimatedNumber
                              value={Number(cand.metrics.psnrDb)}
                              format={(n) => `${n.toFixed(1)} dB`}
                            />
                          </span>
                        </div>
                        <div>
                          <span className="text-[var(--stator-fg-subtle)] flex items-center gap-1 text-[10px]">
                            <span>SSIM</span>
                            {isHighestFidelity && (
                              <span className="px-1 rounded bg-[var(--stator-surface-2)] text-[var(--stator-fg)] text-[9px] font-semibold">
                                TOP
                              </span>
                            )}
                          </span>
                          <span className="font-semibold text-[var(--stator-fg)]">
                            <AnimatedNumber
                              value={cand.metrics.ssim}
                              format={(n) => n.toFixed(4)}
                            />
                          </span>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-1.5 pt-2 border-t border-[var(--stator-border)]">
                      <a
                        href={cand.url}
                        download={`${activeSourceFile.name.replace(/\.[^/.]+$/, '')}.${cand.targetFormat.toLowerCase()}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          playUiSound('click');
                        }}
                        className="flex-1 h-8 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1 transition-all duration-150 active:scale-[0.985]"
                      >
                        <Download className="w-3 h-3" />
                        <span>Save</span>
                      </a>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playUiSound('click');
                          onApplyCandidatePreset(cand.targetFormat, cand.preset);
                        }}
                        className="flex-1 h-8 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer transition-all duration-150 active:scale-[0.985]"
                      >
                        <Check className="w-3 h-3" />
                        <span>Use Preset</span>
                      </button>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}

          {/* Visual / Playback Stage */}
          {activeCandidate && localPreviewUrl && (
            <div className="rounded-xl bg-[#101112] border border-[#313338] p-4 space-y-3 stator-surface-elevated">
              {sourceKind === 'image' && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SegmentedControl<'split' | 'side-by-side' | 'diff'>
                    layoutId="quality-lab-view-mode"
                    tone="darkStage"
                    size="sm"
                    ariaLabel="Comparison view mode"
                    value={viewMode}
                    onChange={setViewMode}
                    options={[
                      {
                        value: 'split',
                        label: (
                          <>
                            <SplitSquareHorizontal className="w-3.5 h-3.5" />
                            <span>Split Slider</span>
                          </>
                        ),
                      },
                      {
                        value: 'side-by-side',
                        label: (
                          <>
                            <Columns className="w-3.5 h-3.5" />
                            <span>Side-by-Side</span>
                          </>
                        ),
                      },
                      {
                        value: 'diff',
                        label: (
                          <>
                            <Flame className="w-3.5 h-3.5" />
                            <span>Pixel Diff Heatmap</span>
                          </>
                        ),
                      },
                    ]}
                  />

                  <AnimatePresence>
                    {viewMode === 'diff' && (
                      <motion.div
                        initial={{ opacity: 0, x: 6 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: 6 }}
                        transition={STATOR_TRANSITION.micro}
                        className="flex items-center gap-2 text-[11px] font-mono text-[#B4B5B8]"
                      >
                        <span>Gain:</span>
                        <SegmentedControl<'4' | '8' | '16'>
                          layoutId="quality-lab-diff-gain"
                          tone="darkStage"
                          size="xs"
                          ariaLabel="Pixel diff amplification gain"
                          value={String(diffGain) as '4' | '8' | '16'}
                          onChange={(v) => setDiffGain(Number(v) as 4 | 8 | 16)}
                          options={[
                            { value: '4', label: '4×' },
                            { value: '8', label: '8×' },
                            { value: '16', label: '16×' },
                          ]}
                        />
                        {activeCandidate.metrics && (
                          <span className="ml-1 text-[#8E9196] tabular-nums">
                            MAE {activeCandidate.metrics.meanAbsDiff}
                          </span>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              {sourceKind === 'image' ? (
                <AnimatePresence mode="wait">
                  <motion.div
                    key={`${viewMode}-${activeCandidate.id}`}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={STATOR_TRANSITION.stage}
                  >
                    {viewMode === 'split' ? (
                      <BeforeAfterSlider
                        originalUrl={localPreviewUrl}
                        convertedUrl={activeCandidate.url}
                        originalLabel={`Source · ${formatFileSize(activeSourceFile.size)}`}
                        convertedLabel={`${activeCandidate.label} · ${formatFileSize(activeCandidate.sizeBytes)}`}
                        heightClass="h-[320px] sm:h-[400px]"
                      />
                    ) : viewMode === 'diff' && activeCandidate.diffDataUrl ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-mono text-[#B4B5B8]">
                            Candidate: {activeCandidate.label}
                          </p>
                          <div className="h-[320px] rounded-lg stator-checkerboard border border-[#313338] flex items-center justify-center overflow-hidden">
                            <img
                              src={activeCandidate.url}
                              alt="Candidate"
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-mono text-[#B4B5B8]">
                            Amplified Pixel Difference ({diffGain}× · dark = identical, bright = error)
                          </p>
                          <div className="h-[320px] rounded-lg bg-[#101112] border border-[#313338] flex items-center justify-center overflow-hidden">
                            <img
                              src={activeCandidate.diffDataUrl}
                              alt="Pixel difference heatmap"
                              className="max-h-full max-w-full object-contain"
                            />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <p className="text-[11px] font-mono text-[#B4B5B8]">
                            Reference ({formatFileSize(activeSourceFile.size)})
                          </p>
                          <div className="h-[320px] rounded-lg stator-checkerboard border border-[#313338] flex items-center justify-center overflow-hidden">
                            <img src={localPreviewUrl} alt="Original" className="max-h-full max-w-full object-contain" />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <p className="text-[11px] font-mono text-[#B4B5B8]">
                            {activeCandidate.label} ({formatFileSize(activeCandidate.sizeBytes)})
                          </p>
                          <div className="h-[320px] rounded-lg stator-checkerboard border border-[#313338] flex items-center justify-center overflow-hidden">
                            <img src={activeCandidate.url} alt="Candidate" className="max-h-full max-w-full object-contain" />
                          </div>
                        </div>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              ) : (
                /* Synced A/B Audio or Video Playback Deck */
                <div className="space-y-3 text-[#F4F3F0]">
                  <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-[#18191B] border border-[#313338]">
                    <div className="flex flex-wrap items-center gap-2">
                      <motion.button
                        type="button"
                        whileTap={{ scale: 0.97 }}
                        transition={STATOR_SPRING.tap}
                        onClick={() => {
                          playUiSound('tick');
                          toggleSyncedPlayback();
                        }}
                        className="h-8 px-3 rounded-md bg-[#F4F3F0] hover:bg-white text-[#101112] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <MorphIcon
                          iconKey={abPlaying ? 'pause' : 'play'}
                          icon={abPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                        />
                        <span>{abPlaying ? 'Pause Synced A/B' : 'Play Synced A/B'}</span>
                      </motion.button>
                      <SegmentedControl<'A' | 'B'>
                        layoutId="quality-lab-ab-track"
                        tone="darkStage"
                        size="xs"
                        ariaLabel="Synced A/B monitor channel"
                        value={abActiveTrack}
                        onChange={setAbActiveTrack}
                        options={[
                          {
                            value: 'A',
                            label: (
                              <>
                                <Volume2 className="w-3 h-3" />
                                <span className="font-mono">Listen A (Source)</span>
                              </>
                            ),
                          },
                          {
                            value: 'B',
                            label: (
                              <>
                                <Volume2 className="w-3 h-3" />
                                <span className="font-mono">Listen B (Candidate)</span>
                              </>
                            ),
                          },
                        ]}
                      />
                    </div>

                    <div className="flex items-center gap-2 flex-1 min-w-[180px] max-w-md">
                      <span className="text-[11px] font-mono tabular-nums text-[#B4B5B8]">
                        {abTime.toFixed(1)}s
                      </span>
                      <PrecisionSlider
                        min={0}
                        max={Math.max(1, abDuration)}
                        step={0.1}
                        value={abTime}
                        onChange={seekSyncedMedia}
                        aria-label="Synced A/B timeline scrubber"
                        className="flex-1"
                      />
                      <span className="text-[11px] font-mono tabular-nums text-[#8E9196]">
                        {abDuration.toFixed(1)}s
                      </span>
                    </div>
                  </div>

                  {sourceKind === 'audio' ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div
                        className={`p-3 rounded-lg bg-[#1B1C1F] border space-y-2 ${
                          abActiveTrack === 'A' ? 'border-white' : 'border-[#313338]'
                        }`}
                      >
                        <p className="text-xs font-mono text-[#B4B5B8]">
                          A · Original ({formatFileSize(activeSourceFile.size)})
                        </p>
                        <audio
                          ref={(el) => {
                            mediaARef.current = el;
                          }}
                          src={localPreviewUrl}
                          controls
                          onLoadedMetadata={(e) => setAbDuration(e.currentTarget.duration || 0)}
                          onTimeUpdate={(e) => setAbTime(e.currentTarget.currentTime)}
                          onEnded={() => setAbPlaying(false)}
                          className="w-full"
                        />
                      </div>
                      <div
                        className={`p-3 rounded-lg bg-[#1B1C1F] border space-y-2 ${
                          abActiveTrack === 'B' ? 'border-white' : 'border-[#313338]'
                        }`}
                      >
                        <p className="text-xs font-mono text-[#B4B5B8]">
                          B · {activeCandidate.label} ({formatFileSize(activeCandidate.sizeBytes)})
                        </p>
                        <audio
                          ref={(el) => {
                            mediaBRef.current = el;
                          }}
                          src={activeCandidate.url}
                          controls
                          className="w-full"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <p className="text-xs font-mono text-[#B4B5B8]">
                          A · Original ({formatFileSize(activeSourceFile.size)})
                        </p>
                        <video
                          ref={(el) => {
                            mediaARef.current = el;
                          }}
                          src={localPreviewUrl}
                          controls
                          onLoadedMetadata={(e) => setAbDuration(e.currentTarget.duration || 0)}
                          onTimeUpdate={(e) => setAbTime(e.currentTarget.currentTime)}
                          onEnded={() => setAbPlaying(false)}
                          className="w-full max-h-[300px] rounded-lg bg-black"
                        />
                      </div>
                      <div className="space-y-2">
                        <p className="text-xs font-mono text-[#B4B5B8]">
                          B · {activeCandidate.label} ({formatFileSize(activeCandidate.sizeBytes)})
                        </p>
                        <video
                          ref={(el) => {
                            mediaBRef.current = el;
                          }}
                          src={activeCandidate.url}
                          controls
                          className="w-full max-h-[300px] rounded-lg bg-black"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
