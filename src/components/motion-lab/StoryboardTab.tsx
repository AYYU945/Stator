import React, { useEffect, useRef, useState } from 'react';
import { Upload, Download, LayoutGrid, Loader2 } from 'lucide-react';
import { generateVideoStoryboard } from '../../utils/motionToolsEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl, ToggleSwitch } from '../ui/Primitives.tsx';

type GridPreset = '2x2' | '3x3' | '4x4' | '5x4';

const PRESET_MAP: Record<GridPreset, { cols: number; rows: number }> = {
  '2x2': { cols: 2, rows: 2 },
  '3x3': { cols: 3, rows: 3 },
  '4x4': { cols: 4, rows: 4 },
  '5x4': { cols: 5, rows: 4 },
};

export interface StoryboardTabProps {
  onToast: (msg: string) => void;
}

export const StoryboardTab: React.FC<StoryboardTabProps> = ({ onToast }) => {
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [preset, setPreset] = useState<GridPreset>('3x3');
  const [tileWidth, setTileWidth] = useState(320);
  const [gap, setGap] = useState(10);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [showTimestamps, setShowTimestamps] = useState(true);
  const [showHeader, setShowHeader] = useState(true);
  const [format, setFormat] = useState<'image/png' | 'image/jpeg' | 'image/webp'>('image/png');

  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [sheetMeta, setSheetMeta] = useState<{ width: number; height: number; frames: number } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['video'] },
    (file) => setVideoFile(file)
  );

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleGenerate = async (fileOverride?: File) => {
    const file = fileOverride || videoFile;
    if (!file) return;
    setGenerating(true);
    setProgress(0);
    try {
      const { cols, rows } = PRESET_MAP[preset];
      const res = await generateVideoStoryboard(
        file,
        { cols, rows, tileWidth, gap, theme, showTimestamps, showHeader },
        setProgress
      );
      canvasRef.current = res.canvas;
      setSheetMeta({ width: res.width, height: res.height, frames: res.frameCount });
      const blob = await new Promise<Blob | null>((r) => res.canvas.toBlob(r, 'image/jpeg', 0.9));
      if (blob) {
        const nextUrl = URL.createObjectURL(blob);
        setPreviewUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return nextUrl;
        });
      }
      playUiSound('success');
      onToast(`Generated ${cols}×${rows} contact sheet (${res.frameCount} frames)`);
    } catch (err: any) {
      onToast(err?.message || 'Failed to generate video storyboard.');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !videoFile) return;
    const ext = format === 'image/jpeg' ? 'jpg' : format === 'image/webp' ? 'webp' : 'png';
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, format, 0.92));
    if (!blob) return;
    const stem = videoFile.name.replace(/\.[^/.]+$/, '') || 'storyboard';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${stem}_storyboard_${preset}.${ext}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    playUiSound('success');
    onToast(`Downloaded ${stem}_storyboard_${preset}.${ext}`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            registerLocalFile(f);
            setVideoFile(f);
            void handleGenerate(f);
          }
          e.target.value = '';
        }}
      />

      {/* Left Contact Sheet Preview Stage */}
      <div className="rounded-xl bg-[#101112] border border-[#313338] p-4 flex flex-col gap-3 min-h-[400px]">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-8 px-3 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{videoFile ? 'Replace Video' : 'Upload Video'}</span>
          </button>
          {sheetMeta && (
            <span className="text-[11px] font-mono tabular-nums text-[#9A9DA6]">
              {sheetMeta.width}×{sheetMeta.height}px · {sheetMeta.frames} frames
            </span>
          )}
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f && f.type.startsWith('video/')) {
              setVideoFile(f);
              void handleGenerate(f);
            }
          }}
          className="flex-1 rounded-lg border border-[#292B30] bg-[#16171A] flex items-center justify-center p-4 overflow-auto min-h-[320px]"
        >
          {previewUrl ? (
            <img
              src={previewUrl}
              alt="Video storyboard contact sheet"
              className="max-w-full max-h-[440px] object-contain rounded shadow-sm"
            />
          ) : (
            <div className="text-center space-y-2 py-10">
              <LayoutGrid className="w-7 h-7 text-[#EEEDE9] mx-auto" />
              <p className="text-sm font-semibold text-white">
                Video Storyboard &amp; Contact Sheet
              </p>
              <p className="text-xs text-[#9A9DA6] max-w-sm">
                Capture evenly spaced frames across any local video into a crisp timestamped contact sheet for review, QA, or archival thumbnails.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Right Configuration Panel */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Grid Layout
            </label>
            <SegmentedControl
              layoutId="stator-sb-grid"
              ariaLabel="Storyboard grid dimensions"
              size="xs"
              fullWidth
              value={preset}
              onChange={setPreset}
              options={[
                { value: '2x2', label: '2×2' },
                { value: '3x3', label: '3×3' },
                { value: '4x4', label: '4×4' },
                { value: '5x4', label: '5×4' },
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Sheet Theme
            </label>
            <SegmentedControl
              layoutId="stator-sb-theme"
              ariaLabel="Storyboard theme"
              size="xs"
              fullWidth
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'dark', label: 'Darkroom' },
                { value: 'light', label: 'Soft Ivory' },
              ]}
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
              <span>Tile Width</span>
              <span className="text-[var(--stator-fg)]">{tileWidth}px</span>
            </div>
            <PrecisionSlider
              aria-label="Storyboard tile width"
              min={160}
              max={480}
              step={20}
              value={tileWidth}
              defaultValueForReset={320}
              onChange={setTileWidth}
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
              <span>Tile Spacing</span>
              <span className="text-[var(--stator-fg)]">{gap}px</span>
            </div>
            <PrecisionSlider
              aria-label="Storyboard tile gap"
              min={0}
              max={24}
              step={2}
              value={gap}
              defaultValueForReset={10}
              onChange={setGap}
            />
          </div>

          <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
            <span>Show Header Metadata</span>
            <ToggleSwitch
              ariaLabel="Show contact sheet header"
              checked={showHeader}
              onChange={setShowHeader}
            />
          </div>
          <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
            <span>Burn Frame Timecodes</span>
            <ToggleSwitch
              ariaLabel="Burn timecodes on storyboard tiles"
              checked={showTimestamps}
              onChange={setShowTimestamps}
            />
          </div>
        </div>

        <div className="space-y-2.5 pt-3 border-t border-[var(--stator-border)]">
          <Button
            variant="secondary"
            size="sm"
            disabled={!videoFile || generating}
            onClick={() => void handleGenerate()}
            className="w-full"
          >
            {generating ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Capturing Frames ({progress}%)…</span>
              </>
            ) : (
              <span>Regenerate Sheet</span>
            )}
          </Button>

          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">Format</span>
            <SegmentedControl
              layoutId="stator-sb-fmt"
              ariaLabel="Storyboard export format"
              size="xs"
              value={format}
              onChange={setFormat}
              options={[
                { value: 'image/png', label: 'PNG' },
                { value: 'image/jpeg', label: 'JPG' },
                { value: 'image/webp', label: 'WebP' },
              ]}
            />
          </div>

          <Button
            variant="primary"
            disabled={!previewUrl || generating}
            onClick={() => void handleDownload()}
            className="w-full"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Contact Sheet</span>
          </Button>
        </div>
      </div>
    </div>
  );
};
