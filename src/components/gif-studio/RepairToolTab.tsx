import React, { useEffect, useRef, useState } from 'react';
import {
  Wrench,
  Upload,
  Download,
  Loader2,
  Sliders,
  AlertTriangle,
} from 'lucide-react';
import { ffmpegManager } from '../../utils/ffmpegManager.ts';
import { formatFileSize } from '../../types/queue.ts';
import { AnimatedCheckmark, ProgressBar, SegmentedControl } from '../ui/Primitives.tsx';
import { playUiSound } from '../../lib/uiSound.ts';
import { GifStudioHandoff } from './types.ts';

interface RepairToolTabProps {
  handoff: GifStudioHandoff;
  onToast: (msg: string) => void;
}

export const RepairToolTab: React.FC<RepairToolTabProps> = ({ handoff, onToast }) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [targetFormat, setTargetFormat] = useState<'GIF' | 'WEBP' | 'APNG' | 'MP4'>('GIF');
  const [isRepairing, setIsRepairing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<{
    blob: Blob;
    url: string;
    sizeBytes: number;
    outputName: string;
    diagnostics: string;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const resultUrlRef = useRef<string | null>(null);
  resultUrlRef.current = result?.url || null;

  useEffect(() => {
    return () => {
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    };
  }, []);

  const handleSelectFile = (file: File) => {
    setSourceFile(file);
    setErrorMsg(null);
    setResult((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    const ext = file.name.split('.').pop()?.toLowerCase() || '';
    if (ext === 'webp') setTargetFormat('WEBP');
    else if (ext === 'apng' || ext === 'png') setTargetFormat('APNG');
    else if (['mp4', 'mov', 'mkv', 'webm', 'avi'].includes(ext)) setTargetFormat('MP4');
    else setTargetFormat('GIF');
  };

  const handleRepair = async () => {
    if (!sourceFile) return;
    try {
      playUiSound('click');
      setErrorMsg(null);
      setIsRepairing(true);
      setProgress(8);
      const out = await ffmpegManager.repairMediaFile(sourceFile, targetFormat, setProgress);
      if (result?.url) URL.revokeObjectURL(result.url);
      setResult(out);
      playUiSound('success');
      onToast(`Repaired ${sourceFile.name} → ${out.outputName}`);
    } catch (err: any) {
      playUiSound('subtleError');
      const msg = err?.message || 'Unable to salvage valid frames from this corrupted file.';
      setErrorMsg(msg);
      onToast(msg);
    } finally {
      setIsRepairing(false);
    }
  };

  return (
    <section className="rounded-xl overflow-hidden border border-[#313338] bg-[#101112] text-[#F4F3F0] stator-surface-elevated">
      <input
        ref={inputRef}
        type="file"
        accept="image/*,video/*,.gif,.webp,.apng,.png,.mp4,.webm,.mov,.mkv,.avi"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleSelectFile(f);
          e.target.value = '';
        }}
      />

      <div className="px-4 sm:px-5 py-3 border-b border-[#313338] bg-[#1B1C1F] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-mono text-[#B4B5B8]">
          <Wrench className="w-3.5 h-3.5 text-[#F4F3F0]" />
          <span className="text-[#F4F3F0] font-medium">
            {sourceFile ? sourceFile.name : 'Corrupted GIF & Video Repair'}
          </span>
          {sourceFile && (
            <>
              <span>·</span>
              <span className="tabular-nums">{formatFileSize(sourceFile.size)}</span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="h-7 px-2.5 rounded bg-[#292A2D] hover:bg-[#34363B] border border-[#46484F] text-xs font-medium text-[#F4F3F0] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Upload className="w-3 h-3" />
          <span>{sourceFile ? 'Choose Another File' : 'Select Damaged File'}</span>
        </button>
      </div>

      <div className="p-5 space-y-4">
        {!sourceFile ? (
          <div
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) handleSelectFile(f);
            }}
            role="button"
            tabIndex={0}
            className="border border-dashed border-[#46484F] hover:border-[#EEEDE9] rounded-xl py-14 px-4 text-center cursor-pointer bg-[#1B1C1F]/60"
          >
            <Wrench className="w-6 h-6 mx-auto text-[#B4B5B8] mb-2" />
            <p className="text-base font-semibold text-[#F4F3F0]">
              Drop a broken, truncated, or glitching GIF, WebP, APNG, or video
            </p>
            <p className="text-xs text-[#B4B5B8] mt-1.5 max-w-lg mx-auto">
              Re-decodes salvageable frames using error-tolerant FFmpeg flags, discards corrupt packets, regenerates clean timestamps/palettes, and writes a fresh compliant container locally.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {errorMsg && (
              <div className="p-3.5 rounded-lg bg-rose-950/50 border border-rose-800/70 flex items-start gap-2.5 text-xs text-rose-200">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <span>{errorMsg}</span>
              </div>
            )}

            {isRepairing && (
              <div className="p-4 rounded-xl bg-[#1B1C1F] border border-[#313338] space-y-2">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                  <span className="inline-flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B4B5B8]" />
                    <span>Scanning &amp; rebuilding stream…</span>
                  </span>
                  <span>{progress}%</span>
                </div>
                <ProgressBar percent={progress} active heightClass="h-1.5" className="!bg-[#101112] !border-[#313338]" />
              </div>
            )}

            {result && !isRepairing && (
              <div className="p-4 rounded-xl bg-[#1B1C1F] border border-[#313338] flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-28 h-24 rounded-lg stator-checkerboard border border-[#313338] flex items-center justify-center overflow-hidden shrink-0">
                    {targetFormat === 'MP4' ? (
                      <video src={result.url} controls className="w-full h-full object-contain bg-black" />
                    ) : (
                      <img src={result.url} alt="Repaired output" className="max-w-full max-h-full object-contain" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-mono uppercase tracking-[0.08em] text-emerald-400 inline-flex items-center gap-1.5">
                      <AnimatedCheckmark className="w-3.5 h-3.5" />
                      <span>Salvage Complete</span>
                    </span>
                    <p className="text-sm font-medium text-[#F4F3F0] truncate mt-0.5">
                      {result.outputName}
                    </p>
                    <p className="text-xs font-mono tabular-nums text-[#B4B5B8] mt-0.5">
                      {result.diagnostics} · {formatFileSize(result.sizeBytes)}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {targetFormat !== 'MP4' && (
                    <button
                      type="button"
                      onClick={() =>
                        handoff.sendFileToOptimizer(
                          new File([result.blob], result.outputName, { type: result.blob.type })
                        )
                      }
                      className="h-8 px-3 rounded-lg bg-[#292A2D] hover:bg-[#34363B] border border-[#46484F] text-xs text-[#F4F3F0] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sliders className="w-3.5 h-3.5" />
                      <span>Optimize</span>
                    </button>
                  )}
                  <a
                    href={result.url}
                    download={result.outputName}
                    className="h-8 px-3.5 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download Repaired</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="px-4 sm:px-5 py-3.5 border-t border-[#313338] bg-[#1B1C1F] flex flex-wrap items-center justify-between gap-4">
        <div className="w-72">
          <label className="block text-[10px] font-mono uppercase text-[#B4B5B8] mb-1">
            Rebuild Clean Container As
          </label>
          <SegmentedControl<'GIF' | 'WEBP' | 'APNG' | 'MP4'>
            layoutId="repair-target-fmt"
            tone="darkStage"
            size="sm"
            fullWidth
            ariaLabel="Repair output format"
            value={targetFormat}
            onChange={setTargetFormat}
            options={[
              { value: 'GIF', label: 'GIF' },
              { value: 'WEBP', label: 'WebP' },
              { value: 'APNG', label: 'APNG' },
              { value: 'MP4', label: 'MP4' },
            ]}
          />
        </div>

        <button
          type="button"
          disabled={!sourceFile || isRepairing}
          onClick={() => void handleRepair()}
          className="h-9 px-4 rounded-lg bg-[#EEEDE9] hover:bg-white disabled:opacity-40 text-[#191A1D] text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
        >
          {isRepairing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span className="font-mono tabular-nums">Repairing ({progress}%)</span>
            </>
          ) : (
            <>
              <Wrench className="w-3.5 h-3.5" />
              <span>Run Salvage &amp; Repair</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
};
