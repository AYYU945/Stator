import React, { useEffect, useRef, useState } from 'react';
import { Upload, Download, PictureInPicture2, Loader2, ArrowUpRight } from 'lucide-react';
import {
  composePipSplitVideo,
  PipAudioMix,
  PipSplitLayout,
} from '../../utils/motionToolsEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useSharedMedia } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl } from '../ui/Primitives.tsx';
import { LabDropZone } from '../ui/LabDropZone.tsx';

export interface PipSplitTabProps {
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

export const PipSplitTab: React.FC<PipSplitTabProps> = ({
  onOpenFileInStudio,
  onToast,
}) => {
  const [mainFile, setMainFile] = useState<File | null>(null);
  const [secondaryFile, setSecondaryFile] = useState<File | null>(null);
  const [layout, setLayout] = useState<PipSplitLayout>('pip-br');
  const [pipScalePct, setPipScalePct] = useState(28);
  const [pipMarginPx, setPipMarginPx] = useState(24);
  const [outputHeight, setOutputHeight] = useState<480 | 720 | 1080>(720);
  const [audioMix, setAudioMix] = useState<PipAudioMix>('main');
  const [outputFormat, setOutputFormat] = useState<'MP4' | 'WEBM'>('MP4');

  const [composing, setComposing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<{ blob: Blob; url: string; outputName: string } | null>(null);

  const mainInputRef = useRef<HTMLInputElement>(null);
  const secInputRef = useRef<HTMLInputElement>(null);

  const sharedMedia = useSharedMedia();

  useEffect(() => {
    if (!sharedMedia) return;
    const videos = sharedMedia.findCompatibleAssets({ categories: ['video'] });
    if (!mainFile && videos[0]) setMainFile(videos[0].file);
    if (!secondaryFile && videos[1]) setSecondaryFile(videos[1].file);
  }, [sharedMedia, mainFile, secondaryFile]);

  useEffect(() => {
    return () => {
      if (result?.url) URL.revokeObjectURL(result.url);
    };
  }, [result]);

  const handleCompose = async () => {
    if (!mainFile || !secondaryFile) return;
    setComposing(true);
    setProgress(5);
    try {
      const out = await composePipSplitVideo(
        mainFile,
        secondaryFile,
        {
          layout,
          pipScalePct,
          pipMarginPx,
          outputHeight,
          audioMix,
          outputFormat,
        },
        setProgress
      );
      setResult(out);
      playUiSound('success');
      onToast(`Composed ${out.outputName}`);
    } catch (err: any) {
      onToast(err?.message || 'PiP / Split-Screen compose failed.');
    } finally {
      setComposing(false);
    }
  };

  const isPip = layout.startsWith('pip-');

  return (
    <LabDropZone
      acceptKinds={['video']}
      expectedLabel="MP4, MOV, or WebM video"
      onFilesDrop={(files) => {
        if (files.length >= 2) {
          sharedMedia?.registerFiles([files[0], files[1]], true);
          setMainFile(files[0]);
          setSecondaryFile(files[1]);
          setResult(null);
        } else if (files[0]) {
          if (!mainFile) {
            sharedMedia?.registerFiles([files[0]], true);
            setMainFile(files[0]);
          } else {
            sharedMedia?.registerFiles([files[0]], false);
            setSecondaryFile(files[0]);
          }
          setResult(null);
        }
      }}
      onInvalidDrop={onToast}
      className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5"
    >
      <input
        ref={mainInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            sharedMedia?.registerFiles([f], true);
            setMainFile(f);
            setResult(null);
            playUiSound('click');
          }
          e.target.value = '';
        }}
      />
      <input
        ref={secInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            sharedMedia?.registerFiles([f], false);
            setSecondaryFile(f);
            setResult(null);
            playUiSound('click');
          }
          e.target.value = '';
        }}
      />

      {/* Left Dual Dropzone + Result Preview */}
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => mainInputRef.current?.click()}
            className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] hover:border-[var(--stator-fg-muted)] p-4 text-left transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--stator-fg-muted)]">
              <span>TRACK A · BASE</span>
              <Upload className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
            </div>
            <p className="text-xs font-medium text-[var(--stator-fg)] truncate">
              {mainFile ? mainFile.name : 'Select Primary Video'}
            </p>
            <p className="text-[11px] text-[var(--stator-fg-muted)]">
              {mainFile
                ? `${(mainFile.size / (1024 * 1024)).toFixed(2)} MB`
                : 'Background canvas or Left / Top pane'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => secInputRef.current?.click()}
            className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] hover:border-[var(--stator-fg-muted)] p-4 text-left transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between text-[11px] font-mono text-[var(--stator-fg-muted)]">
              <span>TRACK B · OVERLAY</span>
              <Upload className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
            </div>
            <p className="text-xs font-medium text-[var(--stator-fg)] truncate">
              {secondaryFile ? secondaryFile.name : 'Select Secondary Video'}
            </p>
            <p className="text-[11px] text-[var(--stator-fg-muted)]">
              {secondaryFile
                ? `${(secondaryFile.size / (1024 * 1024)).toFixed(2)} MB`
                : 'PiP webcam inset or Right / Bottom pane'}
            </p>
          </button>
        </div>

        {/* Layout Diagram / Output Player */}
        <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex-1 flex flex-col items-center justify-center min-h-[290px]">
          {result ? (
            <video
              src={result.url}
              controls
              className="max-w-full max-h-[340px] rounded-lg border border-[var(--stator-border)]"
            />
          ) : (
            <div className="w-full max-w-[380px] space-y-3 text-center">
              <div className="aspect-video rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] relative overflow-hidden">
                {layout === 'split-h' ? (
                  <div className="grid grid-cols-2 h-full">
                    <div className="border-r border-[var(--stator-border)] flex items-center justify-center text-[11px] font-mono text-[var(--stator-fg-muted)]">
                      VIDEO A
                    </div>
                    <div className="flex items-center justify-center text-[11px] font-mono text-white bg-[#23252A]">
                      VIDEO B
                    </div>
                  </div>
                ) : layout === 'split-v' ? (
                  <div className="grid grid-rows-2 h-full">
                    <div className="border-b border-[var(--stator-border)] flex items-center justify-center text-[11px] font-mono text-[var(--stator-fg-muted)]">
                      VIDEO A
                    </div>
                    <div className="flex items-center justify-center text-[11px] font-mono text-white bg-[#23252A]">
                      VIDEO B
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="absolute inset-0 flex items-center justify-center text-[11px] font-mono text-[var(--stator-fg-muted)]">
                      VIDEO A (BASE)
                    </div>
                    <div
                      style={{ width: `${pipScalePct}%` }}
                      className={`absolute aspect-video rounded border border-[var(--stator-cta-bg)]/70 bg-[#2A2C32] flex items-center justify-center text-[10px] font-mono text-white ${
                        layout === 'pip-tl'
                          ? 'top-2.5 left-2.5'
                          : layout === 'pip-tr'
                          ? 'top-2.5 right-2.5'
                          : layout === 'pip-bl'
                          ? 'bottom-2.5 left-2.5'
                          : 'bottom-2.5 right-2.5'
                      }`}
                    >
                      B
                    </div>
                  </>
                )}
              </div>
              <p className="text-xs text-[var(--stator-fg-muted)]">
                Load both videos and click Compose to render locally with FFmpeg filter graphs.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Right Composition Inspector */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Composition Layout
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['pip-br', 'PiP Bottom-Right'],
                  ['pip-bl', 'PiP Bottom-Left'],
                  ['pip-tr', 'PiP Top-Right'],
                  ['pip-tl', 'PiP Top-Left'],
                  ['split-h', 'Split Side-by-Side'],
                  ['split-v', 'Split Top / Bottom'],
                ] as Array<[PipSplitLayout, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setLayout(id)}
                  className={`h-8 px-2 rounded-lg border text-[11px] font-medium cursor-pointer transition-colors ${
                    layout === id
                      ? 'bg-[var(--stator-fg)] text-[var(--stator-surface)] border-transparent'
                      : 'bg-[var(--stator-surface-2)] text-[var(--stator-fg)] border-[var(--stator-border-control)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {isPip && (
            <div className="space-y-2.5">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>PiP Inset Width</span>
                  <span className="text-[var(--stator-fg)]">{pipScalePct}%</span>
                </div>
                <PrecisionSlider
                  aria-label="PiP overlay scale percentage"
                  min={15}
                  max={50}
                  step={1}
                  value={pipScalePct}
                  defaultValueForReset={28}
                  onChange={setPipScalePct}
                />
              </div>
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>Corner Margin</span>
                  <span className="text-[var(--stator-fg)]">{pipMarginPx}px</span>
                </div>
                <PrecisionSlider
                  aria-label="PiP corner margin pixels"
                  min={8}
                  max={64}
                  step={4}
                  value={pipMarginPx}
                  defaultValueForReset={24}
                  onChange={setPipMarginPx}
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Output Height
            </label>
            <SegmentedControl
              layoutId="stator-pip-height"
              ariaLabel="Output video height"
              size="xs"
              fullWidth
              value={String(outputHeight)}
              onChange={(v) => setOutputHeight(Number(v) as 480 | 720 | 1080)}
              options={[
                { value: '480', label: '480p' },
                { value: '720', label: '720p' },
                { value: '1080', label: '1080p' },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Audio Track
            </label>
            <SegmentedControl
              layoutId="stator-pip-audio"
              ariaLabel="Audio track mix"
              size="xs"
              fullWidth
              value={audioMix}
              onChange={setAudioMix}
              options={[
                { value: 'main', label: 'Track A' },
                { value: 'secondary', label: 'Track B' },
                { value: 'mix', label: 'Mix' },
                { value: 'mute', label: 'Mute' },
              ]}
            />
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">Container</span>
            <SegmentedControl
              layoutId="stator-pip-fmt"
              ariaLabel="Composed output format"
              size="xs"
              value={outputFormat}
              onChange={setOutputFormat}
              options={[
                { value: 'MP4', label: 'MP4' },
                { value: 'WEBM', label: 'WebM' },
              ]}
            />
          </div>

          <Button
            variant="primary"
            disabled={!mainFile || !secondaryFile || composing}
            onClick={() => void handleCompose()}
            className="w-full"
          >
            {composing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Composing ({progress}%)…</span>
              </>
            ) : (
              <>
                <PictureInPicture2 className="w-3.5 h-3.5" />
                <span>Compose Video</span>
              </>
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
                  onClick={() => {
                    onOpenFileInStudio(
                      new File([result.blob], result.outputName, { type: result.blob.type })
                    );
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
    </LabDropZone>
  );
};
