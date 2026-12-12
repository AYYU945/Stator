import React, { useEffect, useRef, useState } from 'react';
import {
  Sliders,
  Upload,
  Download,
  Loader2,
  Scissors,
  Minimize2,
} from 'lucide-react';
import { ffmpegManager } from '../../utils/ffmpegManager.ts';
import { formatFileSize } from '../../types/queue.ts';
import {
  AnimatedCheckmark,
  PrecisionSlider,
  ProgressBar,
  SegmentedControl,
  ToggleSwitch,
} from '../ui/Primitives.tsx';
import { playUiSound } from '../../lib/uiSound.ts';
import { GifStudioHandoff } from './types.ts';

interface OptimizerTabProps {
  initialFile?: File | null;
  onClearInitialFile?: () => void;
  handoff: GifStudioHandoff;
  onToast: (msg: string) => void;
}

export const OptimizerTab: React.FC<OptimizerTabProps> = ({
  initialFile,
  onClearInitialFile,
  handoff,
  onToast,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState<string | null>(null);
  const [outputFormat, setOutputFormat] = useState<'GIF' | 'WEBP' | 'APNG'>('GIF');
  const [maxColors, setMaxColors] = useState<number>(128);
  const [lossyLevel, setLossyLevel] = useState<number>(40);
  const [dither, setDither] = useState<'sierra2_4a' | 'floyd_steinberg' | 'bayer' | 'none'>('sierra2_4a');
  const [frameDrop, setFrameDrop] = useState<'none' | 'every2' | 'every3' | 'every4' | 'duplicates'>('none');
  const [duplicateThreshold, setDuplicateThreshold] = useState<number>(5);
  const [transparencyOpt, setTransparencyOpt] = useState<boolean>(true);
  const [maxWidth, setMaxWidth] = useState<number>(0); // 0 = original
  const [loopCount, setLoopCount] = useState<number>(0);
  const [targetMaxKb, setTargetMaxKb] = useState<string>('');

  const [isOptimizing, setIsOptimizing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [result, setResult] = useState<{
    blob: Blob;
    url: string;
    sizeBytes: number;
    outputName: string;
    droppedFrames?: number;
    reductionBadge: string;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const resultUrlRef = useRef<string | null>(null);
  resultUrlRef.current = result?.url || null;

  const loadSource = (file: File) => {
    setSourceFile(file);
    setSourceUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setResult((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
  };

  useEffect(() => {
    if (initialFile) {
      loadSource(initialFile);
      onClearInitialFile?.();
    }
  }, [initialFile]);

  useEffect(() => {
    return () => {
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, [sourceUrl]);

  const handleOptimize = async () => {
    if (!sourceFile) return;
    try {
      playUiSound('click');
      setIsOptimizing(true);
      setProgress(5);
      setStatusLabel('Preparing animation optimizer…');
      const parsedKb = Number(targetMaxKb);
      const out = await ffmpegManager.optimizeAnimation(
        sourceFile,
        {
          outputFormat,
          maxColors,
          lossyLevel,
          dither,
          frameDrop,
          duplicateThreshold,
          transparencyOpt,
          maxWidth: maxWidth > 0 ? maxWidth : undefined,
          loopCount,
          targetMaxSizeKb: Number.isFinite(parsedKb) && parsedKb > 0 ? parsedKb : undefined,
        },
        (pct, status) => {
          setProgress(pct);
          if (status) setStatusLabel(status);
        }
      );
      if (result?.url) URL.revokeObjectURL(result.url);
      setResult(out);
      playUiSound('success');
      onToast(`Optimized to ${formatFileSize(out.sizeBytes)} (${out.reductionBadge})`);
    } catch (err: any) {
      playUiSound('subtleError');
      onToast(err?.message || 'Animation optimization failed');
    } finally {
      setIsOptimizing(false);
    }
  };

  const savedPercent =
    sourceFile && result && sourceFile.size > 0
      ? Math.round(((sourceFile.size - result.sizeBytes) / sourceFile.size) * 100)
      : 0;

  return (
    <section className="rounded-xl overflow-hidden border border-[var(--stator-border)] bg-[var(--stator-surface)] text-[var(--stator-fg)] stator-surface-elevated">
      <input
        ref={inputRef}
        type="file"
        accept="image/gif,image/webp,image/png,image/apng,.gif,.webp,.apng,.png"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) loadSource(f);
          e.target.value = '';
        }}
      />

      <div className="px-4 sm:px-5 py-3 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
          <Sliders className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
          <span className="text-[var(--stator-fg)] font-medium">
            {sourceFile ? sourceFile.name : 'GIF & Animation Optimizer'}
          </span>
          {sourceFile && (
            <>
              <span>·</span>
              <span>Original {formatFileSize(sourceFile.size)}</span>
              {result && (
                <>
                  <span>→</span>
                  <span className={savedPercent >= 0 ? 'text-[var(--stator-success)] font-semibold' : 'text-amber-400'}>
                    {formatFileSize(result.sizeBytes)} ({savedPercent >= 0 ? `-${savedPercent}%` : `+${Math.abs(savedPercent)}%`})
                  </span>
                </>
              )}
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3 h-3" />
          <span>{sourceFile ? 'Change File' : 'Open Animation'}</span>
        </button>
      </div>

      <div className="p-5 space-y-5">
        {!sourceFile ? (
          <div
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) loadSource(f);
            }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                inputRef.current?.click();
              }
            }}
            className="border border-dashed border-[var(--stator-border-control)] hover:border-[var(--stator-fg-muted)] rounded-xl py-14 px-4 text-center cursor-pointer transition-colors bg-[var(--stator-surface-2)]/60"
          >
            <Sliders className="w-6 h-6 mx-auto text-[var(--stator-fg-muted)] mb-2" />
            <p className="text-base font-semibold text-[var(--stator-fg)]">
              Drop a GIF, Animated WebP, or APNG to optimize file size
            </p>
            <p className="text-xs text-[var(--stator-fg-muted)] mt-1.5 max-w-lg mx-auto">
              Reduce color tables (2–256 colors), apply lossy compression, drop redundant or duplicate frames, enable transparency diffing, or solve for an exact target KB limit.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] p-3 space-y-2">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>ORIGINAL</span>
                <span>{formatFileSize(sourceFile.size)}</span>
              </div>
              <div className="h-56 rounded stator-checkerboard border border-[var(--stator-border)] flex items-center justify-center overflow-hidden p-2">
                {sourceUrl && (
                  <img src={sourceUrl} alt="Original animation" className="max-h-full max-w-full object-contain" />
                )}
              </div>
            </div>

            <div className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] p-3 space-y-2 flex flex-col">
              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>OPTIMIZED ({outputFormat})</span>
                {result && (
                  <span className={savedPercent >= 0 ? 'text-[var(--stator-success)]' : 'text-amber-400'}>
                    {formatFileSize(result.sizeBytes)}
                  </span>
                )}
              </div>

              {isOptimizing ? (
                <div className="h-56 flex flex-col items-center justify-center space-y-3">
                  <Loader2 className="w-6 h-6 animate-spin text-[var(--stator-fg)]" />
                  <p className="text-xs font-mono text-[var(--stator-fg-muted)]">{statusLabel || `Optimizing… ${progress}%`}</p>
                  <div className="w-full max-w-xs">
                    <ProgressBar percent={progress} active heightClass="h-1.5" className="!bg-[var(--stator-surface-2)] !border-[var(--stator-border)]" />
                  </div>
                </div>
              ) : result ? (
                <>
                  <div className="h-56 rounded stator-checkerboard border border-[var(--stator-border)] flex items-center justify-center overflow-hidden p-2">
                    <img src={result.url} alt="Optimized animation" className="max-h-full max-w-full object-contain" />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] font-mono text-[var(--stator-success)] inline-flex items-center gap-1.5">
                      <AnimatedCheckmark className="w-3.5 h-3.5" />
                      {result.reductionBadge}
                      {typeof result.droppedFrames === 'number' && result.droppedFrames > 0
                        ? ` · -${result.droppedFrames} dup frames`
                        : ''}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handoff.sendFileToSplitter(new File([result.blob], result.outputName, { type: result.blob.type }))
                        }
                        className="h-7 px-2.5 rounded bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Scissors className="w-3 h-3" />
                        <span>Inspect Frames</span>
                      </button>
                      <a
                        href={result.url}
                        download={result.outputName}
                        className="h-7 px-3 rounded bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-[11px] font-medium inline-flex items-center gap-1"
                      >
                        <Download className="w-3 h-3" />
                        <span>Download</span>
                      </a>
                    </div>
                  </div>
                </>
              ) : (
                <div className="h-56 rounded border border-[var(--stator-border)] bg-[var(--stator-surface-2)] flex flex-col items-center justify-center text-xs text-[var(--stator-fg-muted)] space-y-1">
                  <Minimize2 className="w-5 h-5 text-[var(--stator-fg-muted)]" />
                  <p>Configure compression controls below and run Optimizer</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Granular Optimization Controls HUD */}
      <div className="px-4 sm:px-5 py-4 border-t border-[var(--stator-border)] bg-[var(--stator-surface-2)] space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <div className="flex justify-between text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1.5">
              <span>Colors (2–256)</span>
              <span className="tabular-nums text-[var(--stator-fg)]">{maxColors} colors</span>
            </div>
            <PrecisionSlider
              min={2}
              max={256}
              step={2}
              value={maxColors}
              onChange={setMaxColors}
              aria-label="Max palette colors"
            />
          </div>

          <div>
            <div className="flex justify-between text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1.5">
              <span>Lossy Level (0–200)</span>
              <span className="tabular-nums text-[var(--stator-fg)]">{lossyLevel}</span>
            </div>
            <PrecisionSlider
              min={0}
              max={200}
              step={5}
              value={lossyLevel}
              onChange={setLossyLevel}
              aria-label="Lossy compression level"
            />
          </div>

          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
              Frame Dropping
            </label>
            <select
              value={frameDrop}
              onChange={(e) => setFrameDrop(e.target.value as any)}
              className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
            >
              <option value="none">Keep all frames</option>
              <option value="duplicates">Remove duplicate frames</option>
              <option value="every2">Drop every 2nd frame (50%)</option>
              <option value="every3">Drop every 3rd frame (33%)</option>
              <option value="every4">Drop every 4th frame (25%)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
              Output Format
            </label>
            <SegmentedControl<'GIF' | 'WEBP' | 'APNG'>
              layoutId="optimizer-output-fmt"
              tone="darkStage"
              size="sm"
              fullWidth
              ariaLabel="Optimizer output format"
              value={outputFormat}
              onChange={setOutputFormat}
              options={[
                { value: 'GIF', label: 'GIF' },
                { value: 'WEBP', label: 'WebP' },
                { value: 'APNG', label: 'APNG' },
              ]}
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Dither</label>
            <select
              value={dither}
              onChange={(e) => setDither(e.target.value as any)}
              className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
            >
              <option value="sierra2_4a">Sierra2</option>
              <option value="floyd_steinberg">Floyd-Steinberg</option>
              <option value="bayer">Bayer</option>
              <option value="none">None</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">Max Width</label>
            <select
              value={maxWidth}
              onChange={(e) => setMaxWidth(Number(e.target.value))}
              className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
            >
              <option value={0}>Original</option>
              <option value={320}>320 px</option>
              <option value={480}>480 px</option>
              <option value={640}>640 px</option>
              <option value={720}>720 px</option>
              <option value={1080}>1080 px</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
              Target Cap (KB)
            </label>
            <input
              type="number"
              min={50}
              max={50000}
              placeholder="Optional e.g. 500"
              value={targetMaxKb}
              onChange={(e) => setTargetMaxKb(e.target.value)}
              className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] placeholder:text-[var(--stator-fg-muted)]"
            />
          </div>

          <div>
            <label className="block text-[10px] font-mono text-[var(--stator-fg-muted)] mb-1">
              Loop Count (0=∞)
            </label>
            <input
              type="number"
              min={0}
              max={99}
              value={loopCount}
              onChange={(e) => setLoopCount(Math.max(0, Math.min(99, Number(e.target.value) || 0)))}
              className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
            />
          </div>

          <div className="flex items-center justify-between h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)]">
            <span className="text-[11px] text-[var(--stator-fg)]">Alpha Diff Opt</span>
            <ToggleSwitch
              checked={transparencyOpt}
              onChange={setTransparencyOpt}
              ariaLabel="Enable transparency diff optimization"
            />
          </div>

          <button
            type="button"
            disabled={!sourceFile || isOptimizing}
            onClick={handleOptimize}
            className="h-9 px-4 rounded-lg bg-[#EEEDE9] hover:bg-white disabled:opacity-40 text-[#191A1D] text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
          >
            {isOptimizing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span className="font-mono tabular-nums">{progress}%</span>
              </>
            ) : (
              <>
                <Sliders className="w-3.5 h-3.5" />
                <span>Optimize {outputFormat}</span>
              </>
            )}
          </button>
        </div>

        {frameDrop === 'duplicates' && (
          <div className="flex items-center gap-4 pt-1 border-t border-[#292A2D]">
            <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
              Duplicate Tolerance ({duplicateThreshold}):
            </span>
            <div className="w-48">
              <PrecisionSlider
                min={1}
                max={25}
                step={1}
                value={duplicateThreshold}
                onChange={setDuplicateThreshold}
                aria-label="Duplicate frame similarity tolerance"
              />
            </div>
            <span className="text-[11px] text-[var(--stator-fg-muted)]">
              Higher removes more subtly similar frames and merges their hold delays.
            </span>
          </div>
        )}
      </div>
    </section>
  );
};
