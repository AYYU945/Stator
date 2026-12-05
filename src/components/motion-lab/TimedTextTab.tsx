import React, { useEffect, useRef, useState } from 'react';
import { Upload, Plus, Trash2, Download, Type, Loader2, ArrowUpRight } from 'lucide-react';
import {
  burnTimedTextWithFFmpeg,
  renderTimedTextCuePng,
  TimedTextCue,
} from '../../utils/motionToolsEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl, ToggleSwitch } from '../ui/Primitives.tsx';

export interface TimedTextTabProps {
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

const makeDefaultCue = (idx: number, startSec: number, endSec: number): TimedTextCue => ({
  id: `cue_${Date.now()}_${idx}`,
  text: idx === 0 ? 'Headline Caption' : `Caption Cue ${idx + 1}`,
  startSec,
  endSec,
  xPct: 50,
  yPct: 84,
  fontSize: 42,
  color: '#FFFFFF',
  strokeColor: '#101112',
  strokeWidth: 2,
  boxBg: true,
  bold: true,
});

export const TimedTextTab: React.FC<TimedTextTabProps> = ({
  onOpenFileInStudio,
  onToast,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [mediaKind, setMediaKind] = useState<'video' | 'image'>('video');
  const [mediaDims, setMediaDims] = useState<{ w: number; h: number }>({ w: 960, h: 540 });
  const [durationSec, setDurationSec] = useState<number>(8);
  const [currentTime, setCurrentTime] = useState<number>(0);

  const [cues, setCues] = useState<TimedTextCue[]>([makeDefaultCue(0, 0, 4)]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [outputFormat, setOutputFormat] = useState<'MP4' | 'GIF' | 'WEBM'>('MP4');
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ blob: Blob; url: string; outputName: string } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!selectedId && cues.length > 0) setSelectedId(cues[0].id);
  }, [cues, selectedId]);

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

  const activeCue = cues.find((c) => c.id === selectedId) || cues[0] || null;

  const updateCue = (id: string, patch: Partial<TimedTextCue>) => {
    setCues((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const handleLoadFile = (file: File, fromTray = false) => {
    if (!fromTray) registerLocalFile(file);
    const isVideo = file.type.startsWith('video/');
    const url = URL.createObjectURL(file);
    setSourceUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
    setSourceFile(file);
    setMediaKind(isVideo ? 'video' : 'image');
    setResult(null);
    setCurrentTime(0);
    if (!isVideo && file.type === 'image/gif') {
      setOutputFormat('GIF');
    } else if (isVideo) {
      setOutputFormat('MP4');
    }
    if (!fromTray) playUiSound('click');
  };

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['video', 'image'], excludeSvg: true },
    (file) => handleLoadFile(file, true)
  );

  const handleAddCue = () => {
    const lastEnd = cues.length > 0 ? cues[cues.length - 1].endSec : 0;
    const start = Math.min(durationSec, Number(lastEnd.toFixed(1)));
    const end = Math.min(Math.max(durationSec, start + 3), Number((start + 3).toFixed(1)));
    const next = makeDefaultCue(cues.length, start, end);
    setCues((prev) => [...prev, next]);
    setSelectedId(next.id);
    playUiSound('tick');
  };

  const handleRemoveCue = (id: string) => {
    setCues((prev) => prev.filter((c) => c.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const handleRender = async () => {
    if (!sourceFile) return;
    setRendering(true);
    setProgress(5);
    try {
      const isStaticImg = mediaKind === 'image' && sourceFile.type !== 'image/gif';
      if (isStaticImg) {
        const bmp = await createImageBitmap(sourceFile);
        const canvas = document.createElement('canvas');
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          bmp.close();
          throw new Error('Canvas unavailable');
        }
        ctx.drawImage(bmp, 0, 0);
        bmp.close();

        for (const cue of cues) {
          if (!cue.text.trim()) continue;
          const pngBytes = await renderTimedTextCuePng(cue, canvas.width, canvas.height);
          const cueBlob = new Blob([pngBytes.buffer as ArrayBuffer], { type: 'image/png' });
          const cueBmp = await createImageBitmap(cueBlob);
          ctx.drawImage(cueBmp, 0, 0);
          cueBmp.close();
        }
        const outBlob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
        if (!outBlob) throw new Error('PNG export failed');
        const stem = sourceFile.name.replace(/\.[^/.]+$/, '') || 'captioned';
        setResult({
          blob: outBlob,
          url: URL.createObjectURL(outBlob),
          outputName: `${stem}_captioned.png`,
        });
        setProgress(100);
        playUiSound('success');
        onToast('Rendered captioned PNG image');
        return;
      }

      const out = await burnTimedTextWithFFmpeg(
        sourceFile,
        cues,
        mediaDims.w,
        mediaDims.h,
        outputFormat,
        setProgress
      );
      setResult(out);
      playUiSound('success');
      onToast(`Burned ${cues.length} timed cue(s) into ${out.outputName}`);
    } catch (err: any) {
      onToast(err?.message || 'Caption burn-in failed.');
    } finally {
      setRendering(false);
    }
  };

  const handleDownload = () => {
    if (!result) return;
    const a = document.createElement('a');
    a.href = result.url;
    a.download = result.outputName;
    a.click();
    playUiSound('success');
  };

  const visibleCues = cues.filter((c) => {
    if (mediaKind === 'image' && sourceFile?.type !== 'image/gif') return true;
    return currentTime >= c.startSec && currentTime <= c.endSec;
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadFile(f);
          e.target.value = '';
        }}
      />

      {/* Left Stage & Timeline Cue List */}
      <div className="flex flex-col gap-4">
        <div className="rounded-xl bg-[#101112] border border-[#313338] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-8 px-3 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{sourceFile ? 'Replace Media' : 'Upload Video, GIF, or Image'}</span>
            </button>
            {sourceFile && (
              <span className="text-[11px] font-mono tabular-nums text-[#9A9DA6]">
                {mediaDims.w}×{mediaDims.h} · t={currentTime.toFixed(1)}s / {durationSec.toFixed(1)}s
              </span>
            )}
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) handleLoadFile(f);
            }}
            className="relative rounded-lg border border-[#292B30] bg-black min-h-[300px] flex items-center justify-center overflow-hidden"
          >
            {!sourceUrl ? (
              <div className="text-center space-y-2 p-8">
                <Type className="w-7 h-7 text-[#EEEDE9] mx-auto" />
                <p className="text-sm font-semibold text-white">
                  Timed Text &amp; Caption Overlay Editor
                </p>
                <p className="text-xs text-[#9A9DA6] max-w-sm">
                  Place multi-cue timed captions anywhere on video, GIF, or still frames and burn them cleanly via local Canvas + FFmpeg.
                </p>
              </div>
            ) : (
              <div className="relative inline-flex max-w-full max-h-[380px] items-center justify-center">
                {mediaKind === 'video' ? (
                  <video
                    ref={videoRef}
                    src={sourceUrl}
                    controls
                    onLoadedMetadata={(e) => {
                      const v = e.currentTarget;
                      setMediaDims({ w: v.videoWidth || 960, h: v.videoHeight || 540 });
                      if (Number.isFinite(v.duration) && v.duration > 0) {
                        setDurationSec(Number(v.duration.toFixed(1)));
                      }
                    }}
                    onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                    className="max-w-full max-h-[380px] block"
                  />
                ) : (
                  <img
                    src={sourceUrl}
                    alt="Caption preview source"
                    onLoad={(e) => {
                      setMediaDims({
                        w: e.currentTarget.naturalWidth || 960,
                        h: e.currentTarget.naturalHeight || 540,
                      });
                    }}
                    className="max-w-full max-h-[380px] block object-contain"
                  />
                )}

                {/* Live synced caption preview overlay */}
                <div className="pointer-events-none absolute inset-0 overflow-hidden">
                  {visibleCues.map((cue) => (
                    <div
                      key={cue.id}
                      style={{
                        left: `${cue.xPct}%`,
                        top: `${cue.yPct}%`,
                        transform: 'translate(-50%, -50%)',
                        color: cue.color,
                        fontSize: `${Math.max(12, Math.round(cue.fontSize * 0.5))}px`,
                        fontWeight: cue.bold ? 700 : 500,
                        WebkitTextStroke:
                          cue.strokeWidth > 0
                            ? `${Math.max(0.5, cue.strokeWidth * 0.5)}px ${cue.strokeColor}`
                            : undefined,
                        backgroundColor: cue.boxBg ? 'rgba(16,17,18,0.78)' : 'transparent',
                      }}
                      className="absolute px-2.5 py-1 rounded text-center whitespace-pre-wrap leading-snug max-w-[88%]"
                    >
                      {cue.text}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Cue Strip */}
        <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--stator-fg)]">
              Caption Cues ({cues.length})
            </span>
            <button
              type="button"
              onClick={handleAddCue}
              className="h-7 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] hover:bg-[var(--stator-surface-3)] inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Add Cue</span>
            </button>
          </div>
          <div className="space-y-1.5 max-h-[200px] overflow-y-auto">
            {cues.map((cue, idx) => (
              <div
                key={cue.id}
                onClick={() => setSelectedId(cue.id)}
                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                  activeCue?.id === cue.id
                    ? 'bg-[var(--stator-surface-2)] border-[var(--stator-fg)]'
                    : 'bg-[var(--stator-surface)] border-[var(--stator-border)] hover:bg-[var(--stator-surface-2)]'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <span className="font-mono text-[10px] tabular-nums text-[var(--stator-fg-muted)] mr-2">
                    #{idx + 1} · {cue.startSec.toFixed(1)}s–{cue.endSec.toFixed(1)}s
                  </span>
                  <span className="text-[var(--stator-fg)] truncate inline-block align-bottom max-w-[260px]">
                    {cue.text || '(empty)'}
                  </span>
                </div>
                {cues.length > 1 && (
                  <button
                    type="button"
                    aria-label="Delete caption cue"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveCue(cue.id);
                    }}
                    className="p-1 text-[var(--stator-fg-muted)] hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right Cue Inspector + Export */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        {activeCue ? (
          <div className="space-y-3.5">
            <div className="space-y-1">
              <label
                htmlFor="timed-cue-text"
                className="block text-[11px] font-medium text-[var(--stator-fg-muted)]"
              >
                Caption Text
              </label>
              <textarea
                id="timed-cue-text"
                rows={2}
                value={activeCue.text}
                onChange={(e) => updateCue(activeCue.id, { text: e.target.value })}
                className="w-full rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] px-2.5 py-2 text-xs text-[var(--stator-fg)] focus:outline-none focus:border-[var(--stator-fg)]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] font-mono text-[var(--stator-fg-muted)]">
                  Start (sec)
                </label>
                <input
                  type="number"
                  min={0}
                  step={0.1}
                  value={activeCue.startSec}
                  onChange={(e) =>
                    updateCue(activeCue.id, { startSec: Math.max(0, Number(e.target.value) || 0) })
                  }
                  className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] font-mono text-xs text-[var(--stator-fg)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-mono text-[var(--stator-fg-muted)]">
                  End (sec)
                </label>
                <input
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={activeCue.endSec}
                  onChange={(e) =>
                    updateCue(activeCue.id, { endSec: Math.max(0.1, Number(e.target.value) || 0.1) })
                  }
                  className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] font-mono text-xs text-[var(--stator-fg)]"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>Horizontal X</span>
                  <span className="text-[var(--stator-fg)]">{activeCue.xPct}%</span>
                </div>
                <PrecisionSlider
                  aria-label="Caption horizontal position"
                  min={10}
                  max={90}
                  step={1}
                  value={activeCue.xPct}
                  defaultValueForReset={50}
                  onChange={(v) => updateCue(activeCue.id, { xPct: v })}
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>Vertical Y</span>
                  <span className="text-[var(--stator-fg)]">{activeCue.yPct}%</span>
                </div>
                <PrecisionSlider
                  aria-label="Caption vertical position"
                  min={10}
                  max={92}
                  step={1}
                  value={activeCue.yPct}
                  defaultValueForReset={84}
                  onChange={(v) => updateCue(activeCue.id, { yPct: v })}
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>Font Size</span>
                  <span className="text-[var(--stator-fg)]">{activeCue.fontSize}px</span>
                </div>
                <PrecisionSlider
                  aria-label="Caption font size"
                  min={18}
                  max={96}
                  step={2}
                  value={activeCue.fontSize}
                  defaultValueForReset={42}
                  onChange={(v) => updateCue(activeCue.id, { fontSize: v })}
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2 text-[11px] text-[var(--stator-fg-muted)]">
                <span>Fill</span>
                <input
                  type="color"
                  value={activeCue.color}
                  onChange={(e) => updateCue(activeCue.id, { color: e.target.value })}
                  aria-label="Caption text color"
                  className="w-7 h-6 rounded border border-[var(--stator-border-control)] cursor-pointer"
                />
              </div>
              <div className="flex items-center gap-2 text-[11px] text-[var(--stator-fg-muted)]">
                <span>Stroke</span>
                <input
                  type="color"
                  value={activeCue.strokeColor}
                  onChange={(e) => updateCue(activeCue.id, { strokeColor: e.target.value })}
                  aria-label="Caption stroke color"
                  className="w-7 h-6 rounded border border-[var(--stator-border-control)] cursor-pointer"
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
              <span>Backdrop Pill Box</span>
              <ToggleSwitch
                ariaLabel="Caption dark backdrop box"
                checked={activeCue.boxBg}
                onChange={(v) => updateCue(activeCue.id, { boxBg: v })}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
              <span>Bold Typography</span>
              <ToggleSwitch
                ariaLabel="Bold caption typography"
                checked={activeCue.bold}
                onChange={(v) => updateCue(activeCue.id, { bold: v })}
              />
            </div>
          </div>
        ) : null}

        <div className="space-y-2.5 pt-3 border-t border-[var(--stator-border)]">
          {(mediaKind === 'video' || sourceFile?.type === 'image/gif') && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">Output</span>
              <SegmentedControl
                layoutId="stator-tt-out-fmt"
                ariaLabel="Timed text output format"
                size="xs"
                value={outputFormat}
                onChange={setOutputFormat}
                options={[
                  { value: 'MP4', label: 'MP4' },
                  { value: 'GIF', label: 'GIF' },
                  { value: 'WEBM', label: 'WebM' },
                ]}
              />
            </div>
          )}

          <Button
            variant="primary"
            disabled={!sourceFile || rendering}
            onClick={() => void handleRender()}
            className="w-full"
          >
            {rendering ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Burning Captions ({progress}%)…</span>
              </>
            ) : (
              <>
                <Type className="w-3.5 h-3.5" />
                <span>Render Captioned Media</span>
              </>
            )}
          </Button>

          {result && (
            <div className="space-y-1.5">
              <Button variant="secondary" size="sm" onClick={handleDownload} className="w-full">
                <Download className="w-3.5 h-3.5" />
                <span>Download {result.outputName}</span>
              </Button>
              {onOpenFileInStudio && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const f = new File([result.blob], result.outputName, {
                      type: result.blob.type,
                    });
                    onOpenFileInStudio(f);
                  }}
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
    </div>
  );
};
