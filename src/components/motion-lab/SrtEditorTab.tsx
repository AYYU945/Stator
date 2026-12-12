import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  Download,
  Plus,
  Trash2,
  Subtitles,
  Loader2,
  Clock,
  FileUp,
  Flame,
} from 'lucide-react';
import { SubtitleCue } from '../../types/queue.ts';
import {
  formatSecToSrtTimestamp,
  parseSubtitlesText,
  serializeCuesToSrt,
  serializeCuesToVtt,
} from '../../utils/subtitles.ts';
import {
  burnSrtSubtitlesIntoVideo,
  findActiveSubtitleCue,
  shiftSubtitleCues,
} from '../../utils/videoMergerSrtEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl, ToggleSwitch } from '../ui/Primitives.tsx';
import { LabDropZone } from '../ui/LabDropZone.tsx';

export interface SrtEditorTabProps {
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

const DEFAULT_SAMPLE_CUES: SubtitleCue[] = [
  { id: 'srt-1', startSec: 0.4, endSec: 2.8, text: 'Welcome to Stator local subtitle studio.' },
  { id: 'srt-2', startSec: 3.0, endSec: 5.8, text: 'Edit timing, shift offsets, or burn into MP4.' },
];

export const SrtEditorTab: React.FC<SrtEditorTabProps> = ({ onToast }) => {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoDims, setVideoDims] = useState<{ w: number; h: number }>({ w: 1280, h: 720 });
  const [currentTime, setCurrentTime] = useState(0);
  const [cues, setCues] = useState<SubtitleCue[]>(DEFAULT_SAMPLE_CUES);

  const [fontSize, setFontSize] = useState(30);
  const [yPct, setYPct] = useState(86);
  const [textColor, setTextColor] = useState('#FFFFFF');
  const [boxBg, setBoxBg] = useState(true);
  const [burnFormat, setBurnFormat] = useState<'MP4' | 'WEBM'>('MP4');
  const [burning, setBurning] = useState(false);
  const [burnProgress, setBurnProgress] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const srtInputRef = useRef<HTMLInputElement>(null);

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['video'] },
    (file) => {
      loadVideoFile(file, true);
    }
  );

  const loadVideoFile = (file: File, fromTray = false) => {
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    setVideoFile(file);
    setVideoUrl(URL.createObjectURL(file));
    setCurrentTime(0);
    if (!fromTray) {
      registerLocalFile(file);
      playUiSound('click');
    }
  };

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const activeCue = useMemo(() => findActiveSubtitleCue(cues, currentTime), [cues, currentTime]);

  const handleImportSubtitleFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseSubtitlesText(text);
      if (parsed.length === 0) {
        onToast('No valid subtitle cues found in file.');
        return;
      }
      setCues(parsed);
      playUiSound('success');
      onToast(`Imported ${parsed.length} subtitle cue${parsed.length === 1 ? '' : 's'}`);
    } catch {
      onToast('Could not parse subtitle file.');
    }
  };

  const addCueAtPlayhead = () => {
    const startSec = Number(currentTime.toFixed(2));
    const endSec = Number((startSec + 2.5).toFixed(2));
    const newCue: SubtitleCue = {
      id: `cue_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      startSec,
      endSec,
      text: 'New subtitle line',
    };
    setCues((prev) => [...prev, newCue].sort((a, b) => a.startSec - b.startSec));
    playUiSound('tick');
  };

  const handleShiftAll = (deltaMs: number) => {
    setCues((prev) => shiftSubtitleCues(prev, deltaMs));
    playUiSound('tick');
    onToast(`Shifted all cues by ${deltaMs > 0 ? '+' : ''}${deltaMs}ms`);
  };

  const downloadSubtitleFile = (format: 'srt' | 'vtt') => {
    if (cues.length === 0) return;
    const text = format === 'vtt' ? serializeCuesToVtt(cues) : serializeCuesToSrt(cues);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const stem = videoFile?.name.replace(/\.[^/.]+$/, '') || 'subtitles';
    const a = document.createElement('a');
    a.href = url;
    a.download = `${stem}.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    playUiSound('success');
    onToast(`Exported ${stem}.${format}`);
  };

  const handleBurnInVideo = async () => {
    if (!videoFile || cues.length === 0) return;
    setBurning(true);
    setBurnProgress(5);
    try {
      const res = await burnSrtSubtitlesIntoVideo(
        videoFile,
        cues,
        videoDims.w,
        videoDims.h,
        {
          fontSize,
          yPct,
          color: textColor,
          boxBg,
          outputFormat: burnFormat,
        },
        setBurnProgress
      );
      const a = document.createElement('a');
      a.href = res.url;
      a.download = res.outputName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(res.url), 5000);
      playUiSound('success');
      onToast(`Burned ${cues.length} subtitles into ${res.outputName}`);
    } catch (err: any) {
      onToast(err?.message || 'Subtitle burn-in failed.');
    } finally {
      setBurning(false);
    }
  };

  return (
    <LabDropZone
      acceptKinds={['video', 'subtitle']}
      expectedLabel="video or .SRT/.VTT subtitle"
      onFilesDrop={(files) => {
        for (const f of files) {
          if (/\.(srt|vtt)$/i.test(f.name) || f.type.startsWith('text/')) {
            void handleImportSubtitleFile(f);
          } else {
            loadVideoFile(f);
          }
        }
      }}
      onInvalidDrop={onToast}
      className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5"
    >
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*,.mp4,.webm,.mov,.mkv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadVideoFile(f);
          e.target.value = '';
        }}
      />
      <input
        ref={srtInputRef}
        type="file"
        accept=".srt,.vtt,text/plain"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportSubtitleFile(f);
          e.target.value = '';
        }}
      />

      {/* Left: Synchronized Video Stage + Interactive Cue Table */}
      <div className="space-y-4">
        <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => videoInputRef.current?.click()}>
                <Upload className="w-3.5 h-3.5" />
                <span>{videoFile ? 'Change Video' : 'Load Video'}</span>
              </Button>
              <Button variant="secondary" size="sm" onClick={() => srtInputRef.current?.click()}>
                <FileUp className="w-3.5 h-3.5" />
                <span>Import .SRT / .VTT</span>
              </Button>
            </div>
            <span className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
              Playhead {formatSecToSrtTimestamp(currentTime)}
            </span>
          </div>

          {videoUrl ? (
            <div className="relative rounded-xl bg-black border border-[var(--stator-border)] overflow-hidden">
              <video
                ref={videoRef}
                src={videoUrl}
                controls
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  if (v.videoWidth && v.videoHeight) {
                    setVideoDims({ w: v.videoWidth, h: v.videoHeight });
                  }
                }}
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                className="w-full max-h-[340px] object-contain"
              />
              {activeCue && (
                <div
                  style={{ top: `${yPct}%` }}
                  className="pointer-events-none absolute left-1/2 -translate-x-1/2 -translate-y-1/2 max-w-[88%] text-center"
                >
                  <span
                    style={{
                      color: textColor,
                      fontSize: `${Math.max(13, Math.round(fontSize * 0.65))}px`,
                      backgroundColor: boxBg ? 'rgba(16, 17, 18, 0.78)' : 'transparent',
                      textShadow: boxBg ? 'none' : '0 2px 6px rgba(0,0,0,0.9)',
                    }}
                    className="inline-block px-3 py-1 rounded-md font-semibold whitespace-pre-line leading-snug"
                  >
                    {activeCue.text}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <div
              onClick={() => videoInputRef.current?.click()}
              className="rounded-xl border border-dashed border-[var(--stator-border-control)] py-12 text-center space-y-2 cursor-pointer"
            >
              <Subtitles className="w-6 h-6 mx-auto text-[var(--stator-fg-muted)]" />
              <p className="text-xs font-medium text-[var(--stator-fg)]">
                Load a video to preview live synchronized captions (or author .SRT/.VTT standalone below)
              </p>
            </div>
          )}
        </div>

        {/* Cue Table */}
        <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[var(--stator-fg)]">
                Subtitle Cues ({cues.length})
              </span>
              <Button variant="secondary" size="sm" onClick={addCueAtPlayhead}>
                <Plus className="w-3.5 h-3.5" />
                <span>Add at Playhead</span>
              </Button>
            </div>
            <div className="flex items-center gap-1 text-[11px] font-mono">
              <Clock className="w-3 h-3 text-[var(--stator-fg-muted)] mr-0.5" />
              {[-500, -100, 100, 500].map((ms) => (
                <button
                  key={ms}
                  type="button"
                  onClick={() => handleShiftAll(ms)}
                  className="px-1.5 py-0.5 rounded border border-[var(--stator-border-control)] bg-[var(--stator-surface-2)] text-[var(--stator-fg)] hover:border-[var(--stator-fg)] cursor-pointer"
                >
                  {ms > 0 ? `+${ms}ms` : `${ms}ms`}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
            {cues.map((cue, idx) => {
              const isActive = activeCue?.id === cue.id;
              return (
                <div
                  key={cue.id}
                  onClick={() => {
                    if (videoRef.current) {
                      videoRef.current.currentTime = cue.startSec;
                      setCurrentTime(cue.startSec);
                    }
                  }}
                  className={`rounded-lg border p-2.5 space-y-2 transition-colors ${
                    isActive
                      ? 'bg-[var(--stator-surface-2)] border-[var(--stator-fg)]'
                      : 'bg-[var(--stator-surface)] border-[var(--stator-border)]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-[var(--stator-fg-muted)]">
                        #{idx + 1}
                      </span>
                      <label className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--stator-fg-muted)]">
                        In
                        <input
                          type="number"
                          step={0.1}
                          min={0}
                          value={cue.startSec}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const v = Math.max(0, Number(e.target.value) || 0);
                            setCues((prev) =>
                              prev.map((c) =>
                                c.id === cue.id
                                  ? { ...c, startSec: v, endSec: Math.max(v + 0.1, c.endSec) }
                                  : c
                              )
                            );
                          }}
                          className="w-16 h-6 px-1.5 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[var(--stator-fg)]"
                        />
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] font-mono text-[var(--stator-fg-muted)]">
                        Out
                        <input
                          type="number"
                          step={0.1}
                          min={0.1}
                          value={cue.endSec}
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => {
                            const v = Math.max(cue.startSec + 0.1, Number(e.target.value) || 0.1);
                            setCues((prev) =>
                              prev.map((c) => (c.id === cue.id ? { ...c, endSec: v } : c))
                            );
                          }}
                          className="w-16 h-6 px-1.5 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[var(--stator-fg)]"
                        />
                      </label>
                      <span className="text-[10px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                        {(cue.endSec - cue.startSec).toFixed(1)}s
                      </span>
                    </div>
                    <button
                      type="button"
                      aria-label="Delete subtitle cue"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCues((prev) => prev.filter((c) => c.id !== cue.id));
                      }}
                      className="p-1 text-[var(--stator-fg-muted)] hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <textarea
                    rows={2}
                    value={cue.text}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCues((prev) =>
                        prev.map((c) => (c.id === cue.id ? { ...c, text: val } : c))
                      );
                    }}
                    className="w-full px-2.5 py-1.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] resize-none"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right: Export .SRT / .VTT & Hard-Burn Style Controls */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-2">
            <span className="text-xs font-semibold text-[var(--stator-fg)]">
              Subtitle File Export
            </span>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={cues.length === 0}
                onClick={() => downloadSubtitleFile('srt')}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export .SRT</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={cues.length === 0}
                onClick={() => downloadSubtitleFile('vtt')}
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export .VTT</span>
              </Button>
            </div>
          </div>

          <div className="space-y-3 pt-3 border-t border-[var(--stator-border)]">
            <span className="text-xs font-semibold text-[var(--stator-fg)]">
              Hard-Burn Video Style
            </span>
            <PrecisionSlider
              label="Caption Font Size"
              value={fontSize}
              min={18}
              max={64}
              step={2}
              unit="px"
              onChange={setFontSize}
            />
            <PrecisionSlider
              label="Vertical Position"
              value={yPct}
              min={15}
              max={94}
              step={1}
              unit="%"
              onChange={setYPct}
            />
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--stator-fg-muted)]">Caption Ink Color</span>
              <input
                type="color"
                value={textColor}
                onChange={(e) => setTextColor(e.target.value)}
                className="w-7 h-6 cursor-pointer bg-transparent border-0"
              />
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
              <span>Darkroom Backing Plate</span>
              <ToggleSwitch
                checked={boxBg}
                onChange={setBoxBg}
                ariaLabel="Darkroom Backing Plate"
              />
            </div>
            <SegmentedControl
              layoutId="stator-srt-burn-fmt"
              ariaLabel="Burn-in video format"
              size="xs"
              fullWidth
              value={burnFormat}
              onChange={setBurnFormat}
              options={[
                { value: 'MP4', label: 'MP4 (H.264)' },
                { value: 'WEBM', label: 'WebM' },
              ]}
            />
          </div>
        </div>

        <Button
          variant="primary"
          disabled={!videoFile || cues.length === 0 || burning}
          onClick={() => void handleBurnInVideo()}
          className="w-full"
        >
          {burning ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Burning Subtitles ({burnProgress}%)…</span>
            </>
          ) : (
            <>
              <Flame className="w-3.5 h-3.5" />
              <span>Burn Subtitles into {burnFormat}</span>
            </>
          )}
        </Button>
      </div>
    </LabDropZone>
  );
};
