import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  ChevronDown,
  ChevronUp,
  Copy,
  FolderOpen,
  Play,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Terminal,
  X,
} from 'lucide-react';
import {
  computeTargetVideoBitrateKbps,
  getQualityLabel,
  type DesktopPreset,
  type ExportSettings,
  type SafeOutputResult,
} from './desktopPresets.ts';

const VIDEO_EXTS = new Set(['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v']);

export interface DesktopInspectorProps {
  activeExt: string | null;
  hasActiveTab: boolean;
  allPresets: DesktopPreset[];
  activePresetId: string | null;
  exportSettings: ExportSettings;
  encoderOptions: string[];
  hardwareEncoders: string[];
  outputDir: string;
  safeOutput: SafeOutputResult;
  allowOverwrite: boolean;
  cliCommandPreview: string;
  advancedOpen: boolean;
  batchWorkers?: number;
  onChangeBatchWorkers?: (next: number) => void;
  onToggleAdvanced: () => void;
  onApplyPreset: (preset: DesktopPreset) => void;
  onSaveCustomPreset: (name: string) => boolean;
  onDeleteCustomPreset: (id: string, name: string) => void;
  onChangeSettings: (patch: Partial<ExportSettings>) => void;
  onToggleAllowOverwrite: (next: boolean) => void;
  onChooseOutputFolder: () => void;
  onRunExport: () => void;
  onCopyCommand: () => void;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

const DesktopInspectorImpl: React.FC<DesktopInspectorProps> = ({
  activeExt,
  hasActiveTab,
  allPresets,
  activePresetId,
  exportSettings,
  encoderOptions,
  hardwareEncoders,
  outputDir,
  safeOutput,
  allowOverwrite,
  cliCommandPreview,
  advancedOpen,
  batchWorkers = 2,
  onChangeBatchWorkers,
  onToggleAdvanced,
  onApplyPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onChangeSettings,
  onToggleAllowOverwrite,
  onChooseOutputFolder,
  onRunExport,
  onCopyCommand,
}) => {
  const [savingPreset, setSavingPreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState('');
  const [commandDrawerOpen, setCommandDrawerOpen] = useState(false);

  const activePreset = allPresets.find((p) => p.id === activePresetId) ?? null;
  const qualityTier = getQualityLabel(exportSettings.qualityCrf);

  const makeScrubHandler =
    (value: number, min: number, max: number, setter: (next: number) => void) =>
    (e: React.PointerEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startVal = value;
      const onMove = (ev: PointerEvent) => {
        const delta = Math.round((ev.clientX - startX) / 4);
        setter(clamp(startVal + delta, min, max));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    };

  const commitSavePreset = () => {
    if (onSaveCustomPreset(newPresetName)) {
      setNewPresetName('');
      setSavingPreset(false);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="h-9 px-3 border-b border-[var(--stator-border)] flex items-center justify-between shrink-0">
        <span className="text-[11px] font-semibold">Inspector</span>
        <span className="font-mono text-[10px] text-[var(--stator-fg-subtle)]">
          {activeExt ? activeExt.toUpperCase() : 'READY'}
        </span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
        {/* Preset Selector (Compact + Plain-English Description) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="desktop-preset-select" className="text-[11px] font-medium text-[var(--stator-fg)]">
              Preset
            </label>
            <div className="flex items-center gap-1">
              {activePreset?.tag && (
                <span className="font-mono text-[9px] px-1 border border-[var(--stator-border-control)] text-[var(--stator-fg-muted)]">
                  {activePreset.tag}
                </span>
              )}
              {activePreset && !activePreset.builtIn && (
                <button
                  type="button"
                  aria-label={`Delete preset ${activePreset.name}`}
                  onClick={() => onDeleteCustomPreset(activePreset.id, activePreset.name)}
                  className="p-0.5 border border-[var(--stator-border)] text-[var(--stator-fg-subtle)] hover:text-[var(--stator-danger)] cursor-pointer"
                  title="Delete custom preset"
                >
                  <X className="w-2.5 h-2.5" aria-hidden="true" />
                </button>
              )}
            </div>
          </div>

          <select
            id="desktop-preset-select"
            value={activePresetId ?? '__custom__'}
            onChange={(e) => {
              const found = allPresets.find((p) => p.id === e.target.value);
              if (found) onApplyPreset(found);
            }}
            className="w-full border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-2 py-1 text-xs font-medium text-[var(--stator-fg)]"
          >
            {allPresets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.name}{preset.tag ? ` [${preset.tag}]` : ''}
              </option>
            ))}
            {!activePresetId && <option value="__custom__">Custom Settings</option>}
          </select>

          <p className="text-[10.5px] text-[var(--stator-fg-muted)] leading-snug">
            {activePreset?.description ?? 'Modified settings. Save as a preset to reuse quickly.'}
          </p>

          {savingPreset ? (
            <div className="flex items-center gap-1">
              <input
                type="text"
                autoFocus
                value={newPresetName}
                onChange={(e) => setNewPresetName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitSavePreset();
                  if (e.key === 'Escape') setSavingPreset(false);
                }}
                placeholder="Preset name"
                aria-label="Custom preset name"
                className="flex-1 min-w-0 border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-2 py-1 text-[10px]"
              />
              <button
                type="button"
                onClick={commitSavePreset}
                className="border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-2 py-1 text-[10px] font-medium cursor-pointer"
              >
                Save
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSavingPreset(true)}
              className="w-full inline-flex items-center justify-center gap-1 border border-dashed border-[var(--stator-border-strong)] py-1 text-[10px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:border-[var(--stator-border-control)] cursor-pointer"
            >
              <Save className="w-3 h-3" aria-hidden="true" />
              Save Current as Preset
            </button>
          )}
        </div>

        {/* Core Controls (Always Visible) */}
        <div className="space-y-3 pt-2.5 border-t border-[var(--stator-border)]">
          {/* Format */}
          <div className="space-y-1">
            <label htmlFor="desktop-format" className="block text-[11px] text-[var(--stator-fg-muted)]">
              Output Format
            </label>
            <select
              id="desktop-format"
              value={exportSettings.targetExt}
              title="Target container or image format for the converted file."
              onChange={(e) => onChangeSettings({ targetExt: e.target.value, extractFrames: false })}
              className="w-full border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-2 py-1 font-mono text-xs text-[var(--stator-fg)]"
            >
              <option value="mp4">.mp4 (Video, H.264)</option>
              <option value="webm">.webm (Web video)</option>
              <option value="mov">.mov (QuickTime video)</option>
              <option value="webp">.webp (Small web image)</option>
              <option value="avif">.avif (Compact archive image)</option>
              <option value="png">.png (Lossless image)</option>
              <option value="jpg">.jpg (Compatible photo)</option>
            </select>
          </div>

          {/* Quality Mode: CRF vs Target File Size */}
          <div className="space-y-2">
            <div className="grid grid-cols-2 border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-0.5">
              {(
                [
                  ['crf', 'Quality (CRF)'],
                  ['target-size', 'Target Size'],
                ] as const
              ).map(([mId, mLabel]) => {
                const active = (exportSettings.qualityMode ?? 'crf') === mId;
                return (
                  <button
                    key={mId}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      onChangeSettings({
                        qualityMode: mId,
                        targetSizeMb: exportSettings.targetSizeMb ?? 10,
                      })
                    }
                    className={`py-1 text-[10px] font-medium cursor-pointer transition-colors ${
                      active
                        ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)]'
                        : 'text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                    }`}
                  >
                    {mLabel}
                  </button>
                );
              })}
            </div>

            {(exportSettings.qualityMode ?? 'crf') === 'crf' ? (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    onPointerDown={makeScrubHandler(exportSettings.qualityCrf, 10, 40, (v) =>
                      onChangeSettings({ qualityCrf: v })
                    )}
                    className="text-[var(--stator-fg-muted)] cursor-ew-resize underline decoration-dotted underline-offset-2"
                    title="Drag horizontally or slide to balance file size and clarity. Lower CRF means higher quality."
                  >
                    Quality
                  </span>
                  <span className="font-mono text-[10px] tabular-nums text-[var(--stator-fg)]">
                    {qualityTier} (CRF {exportSettings.qualityCrf})
                  </span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={40}
                  value={exportSettings.qualityCrf}
                  onChange={(e) => onChangeSettings({ qualityCrf: Number(e.target.value) })}
                  aria-label="Output quality"
                  title="Lower CRF increases clarity and file size; higher CRF makes smaller files."
                  className="w-full stator-slider"
                  style={
                    { '--slider-pct': `${((exportSettings.qualityCrf - 10) / 30) * 100}%` } as React.CSSProperties
                  }
                />
                <div className="flex items-center justify-between font-mono text-[9px] text-[var(--stator-fg-subtle)]">
                  <span>High</span>
                  <span>Balanced</span>
                  <span>Smaller</span>
                </div>
              </div>
            ) : (
              <div className="space-y-2 border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-2">
                <div className="grid grid-cols-3 gap-1">
                  {[8, 10, 25].map((mb) => {
                    const selected = (exportSettings.targetSizeMb ?? 10) === mb;
                    return (
                      <button
                        key={mb}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onChangeSettings({ targetSizeMb: mb })}
                        className={`border py-1 font-mono text-[10px] tabular-nums cursor-pointer ${
                          selected
                            ? 'border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)]'
                            : 'border-[var(--stator-border)] bg-[var(--stator-surface)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                        }`}
                      >
                        {mb} MB
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-1.5">
                  <label htmlFor="desktop-target-mb" className="text-[10px] text-[var(--stator-fg-muted)] shrink-0">
                    Custom MB
                  </label>
                  <input
                    id="desktop-target-mb"
                    type="number"
                    min={0.5}
                    max={4096}
                    step={0.5}
                    value={exportSettings.targetSizeMb ?? 10}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) onChangeSettings({ targetSizeMb: v });
                    }}
                    className="flex-1 min-w-0 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-2 py-0.5 font-mono text-[10px] tabular-nums text-[var(--stator-fg)]"
                  />
                </div>
                {VIDEO_EXTS.has(exportSettings.targetExt.toLowerCase()) ? (
                  <div className="space-y-1.5 pt-1 border-t border-[var(--stator-border)]">
                    <label className="flex items-center gap-1.5 text-[10px] text-[var(--stator-fg-muted)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(exportSettings.twoPass)}
                        onChange={(e) => onChangeSettings({ twoPass: e.target.checked })}
                        className="accent-[var(--stator-fg)]"
                      />
                      2-Pass encode (tight size accuracy)
                    </label>
                    <div className="font-mono text-[9.5px] tabular-nums text-[var(--stator-fg-subtle)]">
                      {(() => {
                        const dur = exportSettings.sourceDurationSec && exportSettings.sourceDurationSec > 0
                          ? exportSettings.sourceDurationSec
                          : 10;
                        const calc = computeTargetVideoBitrateKbps(
                          exportSettings.targetSizeMb ?? 10,
                          dur,
                          { stripAudio: exportSettings.stripAudio }
                        );
                        return `Est. video: ${calc.videoBitrateKbps} kbps (${dur.toFixed(1)}s, -5% margin${calc.clampedToFloor ? ', floor' : ''})`;
                      })()}
                    </div>
                  </div>
                ) : (
                  <div className="font-mono text-[9.5px] text-[var(--stator-fg-subtle)]">
                    Bounded binary search (max 6 passes) for WebP, AVIF, and JPEG.
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Output Folder */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[var(--stator-fg-muted)]">Output Folder</span>
              <button
                type="button"
                onClick={onChooseOutputFolder}
                title="Pick a custom folder where converted files will be saved."
                className="inline-flex items-center gap-1 text-[10px] text-[var(--stator-fg)] border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-1.5 py-0.5 cursor-pointer hover:bg-[var(--stator-surface-2)]"
              >
                <FolderOpen className="w-2.5 h-2.5" aria-hidden="true" />
                Choose
              </button>
            </div>
            <div
              title={outputDir || 'Saves next to the source file inside /out'}
              className="border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-2 py-1 font-mono text-[10px] text-[var(--stator-fg-muted)] truncate"
            >
              {outputDir || 'Same folder (/out subfolder)'}
            </div>
          </div>
        </div>

        {/* Collapsible Advanced Section (zero text squishing) */}
        <div className="border border-[var(--stator-border)] bg-[var(--stator-surface)]">
          <button
            type="button"
            onClick={onToggleAdvanced}
            aria-expanded={advancedOpen}
            className="w-full px-2.5 py-1.5 flex items-center justify-between text-[11px] font-medium text-[var(--stator-fg)] cursor-pointer hover:bg-[var(--stator-surface-2)]"
          >
            <span className="inline-flex items-center gap-1.5">
              <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
              Advanced
            </span>
            {advancedOpen ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          <div className="stator-collapsible" data-open={advancedOpen ? 'true' : 'false'}>
            <div className="stator-collapsible-inner">
              <div className="border-t border-[var(--stator-border)] p-2.5 space-y-3">
                {/* Hardware/CPU Encoder Override */}
                <div className="space-y-1">
                  <label htmlFor="desktop-encoder" className="block text-[10px] text-[var(--stator-fg-muted)]">
                    Encoder Override
                  </label>
                  <select
                    id="desktop-encoder"
                    value={exportSettings.encoder}
                    title="GPU encoders (NVENC, QSV, AMF, VideoToolbox) encode faster; libx264 on CPU has the broadest compatibility."
                    onChange={(e) => onChangeSettings({ encoder: e.target.value })}
                    className="w-full border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-2 py-1 font-mono text-[11px] text-[var(--stator-fg)]"
                  >
                    {encoderOptions.map((enc) => (
                      <option key={enc} value={enc}>
                        {enc}
                        {hardwareEncoders.includes(enc) ? ' (GPU)' : ' (CPU)'}
                      </option>
                    ))}
                  </select>
                </div>

                {/* FPS Override */}
                <div className="space-y-1">
                  <label htmlFor="desktop-fps" className="block text-[10px] text-[var(--stator-fg-muted)]">
                    Frame Rate (FPS)
                  </label>
                  <select
                    id="desktop-fps"
                    value={exportSettings.fps === null ? 'auto' : String(exportSettings.fps)}
                    title="Keep original frame rate (Auto) or cap output video frames per second."
                    onChange={(e) =>
                      onChangeSettings({
                        fps: e.target.value === 'auto' ? null : Number(e.target.value),
                      })
                    }
                    className="w-full border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-2 py-1 font-mono text-[11px] text-[var(--stator-fg)]"
                  >
                    <option value="auto">Auto (match source)</option>
                    <option value="1">1 fps</option>
                    <option value="24">24 fps</option>
                    <option value="30">30 fps</option>
                    <option value="60">60 fps</option>
                  </select>
                </div>

                {/* Scale % */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10px]">
                    <span
                      onPointerDown={makeScrubHandler(exportSettings.scalePct, 25, 100, (v) =>
                        onChangeSettings({ scalePct: v })
                      )}
                      className="text-[var(--stator-fg-muted)] cursor-ew-resize underline decoration-dotted underline-offset-2"
                      title="Resize output dimensions proportionally. 100% keeps original resolution."
                    >
                      Scale
                    </span>
                    <span className="font-mono tabular-nums text-[var(--stator-fg)]">
                      {exportSettings.scalePct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={25}
                    max={100}
                    step={5}
                    value={exportSettings.scalePct}
                    onChange={(e) => onChangeSettings({ scalePct: Number(e.target.value) })}
                    aria-label="Output scale percent"
                    className="w-full stator-slider"
                    style={
                      { '--slider-pct': `${((exportSettings.scalePct - 25) / 75) * 100}%` } as React.CSSProperties
                    }
                  />
                </div>

                {/* Metadata & Audio Toggles */}
                <div className="grid grid-cols-2 gap-1.5">
                  <label
                    title="Removes camera model, lens, timestamp, and GPS tags from exported media."
                    className="flex items-center gap-1.5 border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-2 py-1.5 text-[10px] text-[var(--stator-fg-muted)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={exportSettings.stripMetadata}
                      onChange={(e) => onChangeSettings({ stripMetadata: e.target.checked })}
                      className="accent-[var(--stator-fg)]"
                    />
                    Strip EXIF
                  </label>
                  <label
                    title="Drops the audio track completely when converting video."
                    className="flex items-center gap-1.5 border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-2 py-1.5 text-[10px] text-[var(--stator-fg-muted)] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={exportSettings.stripAudio}
                      onChange={(e) => onChangeSettings({ stripAudio: e.target.checked })}
                      className="accent-[var(--stator-fg)]"
                    />
                    Mute Audio
                  </label>
                </div>

                {/* Output Template */}
                <div className="space-y-1">
                  <label htmlFor="desktop-out-template" className="block text-[10px] text-[var(--stator-fg-muted)]">
                    Output Template
                  </label>
                  <input
                    id="desktop-out-template"
                    type="text"
                    value={exportSettings.outputTemplate}
                    title="Tokens: {dir} = source folder, {name} = file name without extension, {ext} = output format."
                    onChange={(e) => onChangeSettings({ outputTemplate: e.target.value })}
                    className="w-full border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-2 py-1 font-mono text-[10px] text-[var(--stator-fg)]"
                  />
                </div>

                {/* Collision Behavior */}
                <label
                  title="When off, Stator appends _converted to avoid overwriting existing files."
                  className="flex items-center gap-1.5 text-[10px] text-[var(--stator-fg-muted)] cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={allowOverwrite}
                    onChange={(e) => onToggleAllowOverwrite(e.target.checked)}
                    className="accent-[var(--stator-fg)]"
                  />
                  Allow overwriting existing output files
                </label>

                {/* Batch Worker Concurrency */}
                {onChangeBatchWorkers && (
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--stator-border)] pt-2">
                    <span className="text-[10px] text-[var(--stator-fg-muted)]">
                      CPU Image Workers
                    </span>
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4].map((w) => (
                        <button
                          key={w}
                          type="button"
                          aria-pressed={batchWorkers === w}
                          onClick={() => onChangeBatchWorkers(w)}
                          className={`w-6 h-5 border font-mono text-[10px] tabular-nums cursor-pointer ${
                            batchWorkers === w
                              ? 'border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)]'
                              : 'border-[var(--stator-border)] bg-[var(--stator-canvas)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                          }`}
                        >
                          {w}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Live FFmpeg Command Drawer */}
                <div className="border border-[var(--stator-border)] bg-[var(--stator-canvas)]">
                  <button
                    type="button"
                    onClick={() => setCommandDrawerOpen((o) => !o)}
                    aria-expanded={commandDrawerOpen}
                    className="w-full px-2 py-1.5 flex items-center justify-between text-[10px] font-medium text-[var(--stator-fg)] cursor-pointer hover:bg-[var(--stator-surface-2)]"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Terminal className="w-3 h-3" aria-hidden="true" />
                      Command Preview
                    </span>
                    {commandDrawerOpen ? (
                      <ChevronUp className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-3 h-3" aria-hidden="true" />
                    )}
                  </button>
                  <div className="stator-collapsible" data-open={commandDrawerOpen ? 'true' : 'false'}>
                    <div className="stator-collapsible-inner">
                      <div className="border-t border-[var(--stator-border)] p-2 space-y-1.5">
                        <pre className="max-h-24 overflow-auto bg-[var(--stator-surface)] border border-[var(--stator-border)] p-1.5 font-mono text-[9px] text-[var(--stator-fg-muted)] whitespace-pre select-text">
                          {cliCommandPreview}
                        </pre>
                        <button
                          type="button"
                          onClick={onCopyCommand}
                          className="w-full inline-flex items-center justify-center gap-1 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] py-1 text-[10px] text-[var(--stator-fg)] cursor-pointer hover:bg-[var(--stator-surface-2)]"
                        >
                          <Copy className="w-3 h-3" aria-hidden="true" />
                          Copy Command
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Pinned Pre-Run Summary & Primary Actions */}
      <div className="shrink-0 border-t border-[var(--stator-border)] bg-[var(--stator-shell)] p-2.5 space-y-2">
        <div
          data-testid="inspector-prerun-summary"
          className="border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-2 py-1.5 space-y-0.5 font-mono text-[10px]"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--stator-fg-subtle)]">Target</span>
            <span className="text-[var(--stator-fg)] font-medium uppercase truncate">
              .{exportSettings.targetExt} ({exportSettings.encoder})
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--stator-fg-subtle)] shrink-0">Output</span>
            <span
              title={safeOutput.outputPath}
              className="text-[var(--stator-fg-muted)] truncate text-right"
            >
              {safeOutput.outputPath}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--stator-fg-subtle)]">Safety</span>
            <span className="inline-flex items-center gap-1 text-[var(--stator-success)] truncate">
              <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
              {safeOutput.collisionAvoided
                ? 'Auto-suffix (_converted)'
                : allowOverwrite
                ? 'Overwrite enabled'
                : 'No overwrite'}
            </span>
          </div>
        </div>

        <div className="space-y-1.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.985 }}
            disabled={!hasActiveTab}
            onClick={onRunExport}
            className="w-full h-8 inline-flex items-center justify-center gap-1.5 border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] text-xs font-medium cursor-pointer hover:opacity-90 disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            Convert Locally
          </motion.button>
          <button
            type="button"
            onClick={onCopyCommand}
            className="w-full h-7 inline-flex items-center justify-center gap-1.5 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[var(--stator-fg)] text-[11px] cursor-pointer hover:bg-[var(--stator-surface-2)]"
          >
            <Copy className="w-3 h-3" aria-hidden="true" />
            Copy FFmpeg Command
          </button>
        </div>
      </div>
    </div>
  );
};

export const DesktopInspector = React.memo(DesktopInspectorImpl);
