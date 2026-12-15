import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  Upload,
  Download,
  Copy,
  Code2,
  Package,
  FileCode2,
  Check,
} from 'lucide-react';
import {
  DEFAULT_SVG_OPTIONS,
  exportSvgMultiScaleZip,
  optimizeSvgMarkup,
  rasterizeSvgAtScale,
  SvgOptimizeOptions,
  svgToReactJsx,
} from '../../utils/svgToolsEngine.ts';
import { STATOR_SPRING, useStatorReducedMotion } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import {
  Button,
  MorphIcon,
  PrecisionSlider,
  SegmentedControl,
  ToggleSwitch,
} from '../ui/Primitives.tsx';

const SAMPLE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128">
  <!-- Stator Sample Vector Emblem -->
  <metadata>Created for local SVG studio optimization preview</metadata>
  <g></g>
  <rect x="12.0000" y="12.0000" width="104.0000" height="104.0000" rx="24.0000" fill="#191A1D"/>
  <path d="M40.12345 84.98765 L64.00001 36.11111 L87.87654 84.98765 Z" fill="none" stroke="#F4F3F0" stroke-width="7.5000" stroke-linejoin="round"/>
  <circle cx="64.0000" cy="70.0000" r="8.0000" fill="#F4F3F0"/>
</svg>`;

export interface SvgStudioTabProps {
  onToast: (msg: string) => void;
}

export const SvgStudioTab: React.FC<SvgStudioTabProps> = ({ onToast }) => {
  const reducedMotion = useStatorReducedMotion();
  const [rawSvg, setRawSvg] = useState<string>(SAMPLE_SVG);
  const [fileStem, setFileStem] = useState<string>('stator_mark');
  const [options, setOptions] = useState<SvgOptimizeOptions>({ ...DEFAULT_SVG_OPTIONS });
  const [recolorEnabled, setRecolorEnabled] = useState(false);
  const [recolorHex, setRecolorHex] = useState('#191A1D');
  const [rasterFormat, setRasterFormat] = useState<'image/png' | 'image/webp'>('image/png');
  const [exporting, setExporting] = useState(false);
  const [copiedMode, setCopiedMode] = useState<'svg' | 'jsx' | null>(null);
  const [previewBg, setPreviewBg] = useState<'checker' | 'dark' | 'light'>('checker');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const effectiveOptions: SvgOptimizeOptions = useMemo(
    () => ({
      ...options,
      overrideFill: recolorEnabled ? recolorHex : undefined,
    }),
    [options, recolorEnabled, recolorHex]
  );

  const result = useMemo(
    () => optimizeSvgMarkup(rawSvg || '', effectiveOptions),
    [rawSvg, effectiveOptions]
  );

  const previewDataUri = useMemo(() => {
    if (!result.optimizedSvg.includes('<svg')) return '';
    const safeSvg = /xmlns=/.test(result.optimizedSvg)
      ? result.optimizedSvg
      : result.optimizedSvg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(safeSvg)}`;
  }, [result.optimizedSvg]);

  const handleUpload = async (file: File, fromTray = false) => {
    try {
      const text = await file.text();
      if (!text.includes('<svg')) {
        onToast('Selected file does not contain valid SVG markup.');
        return;
      }
      if (!fromTray) registerLocalFile(file);
      setRawSvg(text);
      setFileStem(file.name.replace(/\.[^/.]+$/, '') || 'vector');
      if (!fromTray) playUiSound('click');
    } catch {
      onToast('Could not read SVG file.');
    }
  };

  const { registerLocalFile } = useAutoSyncSharedFile(
    { svgOnly: true },
    (file) => {
      void handleUpload(file, true);
    }
  );

  const handleCopy = async (kind: 'svg' | 'jsx') => {
    const content =
      kind === 'svg' ? result.optimizedSvg : svgToReactJsx(result.optimizedSvg, fileStem);
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMode(kind);
      playUiSound('tick');
      onToast(kind === 'svg' ? 'Copied optimized SVG' : 'Copied React TSX component');
      window.setTimeout(() => setCopiedMode(null), 1600);
    } catch {
      onToast('Clipboard access unavailable.');
    }
  };

  const handleDownloadSvg = () => {
    const blob = new Blob([result.optimizedSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileStem}.min.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    playUiSound('success');
    onToast(`Downloaded ${fileStem}.min.svg`);
  };

  const handleRasterExport = async (scale: 1 | 2 | 3) => {
    setExporting(true);
    try {
      const blob = await rasterizeSvgAtScale(
        result.optimizedSvg,
        result.width,
        result.height,
        scale,
        rasterFormat
      );
      const ext = rasterFormat === 'image/webp' ? 'webp' : 'png';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${fileStem}@${scale}x.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      playUiSound('success');
      onToast(`Exported ${fileStem}@${scale}x.${ext}`);
    } catch {
      onToast('Failed to rasterize SVG.');
    } finally {
      setExporting(false);
    }
  };

  const handleZipExport = async () => {
    setExporting(true);
    try {
      const { blob, filename } = await exportSvgMultiScaleZip(
        result.optimizedSvg,
        fileStem,
        result.width,
        result.height,
        rasterFormat
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      playUiSound('success');
      onToast(`Downloaded ${filename} (@1x/@2x/@3x + min SVG)`);
    } catch {
      onToast('Failed to build multi-scale ZIP bundle.');
    } finally {
      setExporting(false);
    }
  };

  const bgClass =
    previewBg === 'dark'
      ? 'bg-[#101112]'
      : previewBg === 'light'
      ? 'bg-[#F4F3F0]'
      : 'stator-checkerboard';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
      <input
        ref={fileInputRef}
        type="file"
        accept=".svg,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUpload(f);
          e.target.value = '';
        }}
      />

      {/* Left Stage + Markup Editor */}
      <div className="flex flex-col gap-4">
        <div className="rounded-xl bg-[#101112] border border-[#313338] p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-3 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload .SVG</span>
              </button>
              <span className="text-[11px] font-mono tabular-nums text-[#9A9DA6]">
                {result.width}×{result.height} · {result.originalBytes}B →{' '}
                <span className="text-white">{result.optimizedBytes}B</span>{' '}
                {result.savedPercent > 0 ? `(-${result.savedPercent}%)` : ''}
              </span>
            </div>
            <SegmentedControl
              layoutId="stator-svg-preview-bg"
              ariaLabel="SVG preview backdrop"
              size="xs"
              value={previewBg}
              onChange={setPreviewBg}
              options={[
                { value: 'checker', label: 'Alpha' },
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) void handleUpload(f);
            }}
            className={`rounded-lg border border-[#292B30] min-h-[240px] flex items-center justify-center p-6 ${bgClass}`}
          >
            {previewDataUri ? (
              <img
                src={previewDataUri}
                alt="Optimized SVG preview"
                className="max-w-full max-h-[220px] object-contain"
              />
            ) : (
              <div className="text-center text-xs text-[#9A9DA6] space-y-1">
                <FileCode2 className="w-6 h-6 mx-auto opacity-70" />
                <p>Paste or upload valid SVG markup below.</p>
              </div>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="svg-source-textarea"
              className="text-xs font-medium text-[var(--stator-fg)]"
            >
              SVG Source Markup
            </label>
            <div className="flex items-center gap-1.5">
              <motion.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                transition={STATOR_SPRING.tap}
                onClick={() => void handleCopy('svg')}
                className="h-7 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] hover:bg-[var(--stator-surface-3)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MorphIcon
                  iconKey={copiedMode === 'svg' ? 'check' : 'copy'}
                  icon={
                    copiedMode === 'svg' ? (
                      <Check className="w-3 h-3 text-[var(--stator-success)]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )
                  }
                />
                <span>{copiedMode === 'svg' ? 'Copied SVG' : 'Copy Minified SVG'}</span>
              </motion.button>
              <motion.button
                type="button"
                whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                transition={STATOR_SPRING.tap}
                onClick={() => void handleCopy('jsx')}
                className="h-7 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] hover:bg-[var(--stator-surface-3)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <MorphIcon
                  iconKey={copiedMode === 'jsx' ? 'check' : 'jsx'}
                  icon={
                    copiedMode === 'jsx' ? (
                      <Check className="w-3 h-3 text-[var(--stator-success)]" />
                    ) : (
                      <Code2 className="w-3 h-3" />
                    )
                  }
                />
                <span>{copiedMode === 'jsx' ? 'Copied JSX' : 'Copy React JSX'}</span>
              </motion.button>
            </div>
          </div>
          <textarea
            id="svg-source-textarea"
            value={rawSvg}
            onChange={(e) => setRawSvg(e.target.value)}
            rows={7}
            spellCheck={false}
            className="w-full rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] p-3 font-mono text-[11px] text-[var(--stator-fg)] focus:outline-none focus:border-[var(--stator-fg)] resize-y"
          />
        </div>
      </div>

      {/* Right Optimization & Multi-Scale Export Panel */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-2.5">
            <p className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Cleanup Passes
            </p>
            <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
              <span>Strip comments</span>
              <ToggleSwitch
                ariaLabel="Strip SVG comments"
                checked={options.stripComments}
                onChange={(v) => setOptions((o) => ({ ...o, stripComments: v }))}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
              <span>Strip metadata &amp; editor tags</span>
              <ToggleSwitch
                ariaLabel="Strip SVG metadata"
                checked={options.stripMetadata}
                onChange={(v) => setOptions((o) => ({ ...o, stripMetadata: v }))}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
              <span>Remove empty &lt;g&gt; / &lt;defs&gt;</span>
              <ToggleSwitch
                ariaLabel="Remove empty SVG groups"
                checked={options.removeEmptyGroups}
                onChange={(v) => setOptions((o) => ({ ...o, removeEmptyGroups: v }))}
              />
            </div>
            <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
              <span>Collapse whitespace</span>
              <ToggleSwitch
                ariaLabel="Collapse SVG whitespace"
                checked={options.collapseWhitespace}
                onChange={(v) => setOptions((o) => ({ ...o, collapseWhitespace: v }))}
              />
            </div>

            <div className="space-y-1 pt-1">
              <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Decimal Precision</span>
                <span className="text-[var(--stator-fg)]">{options.precision} digits</span>
              </div>
              <PrecisionSlider
                aria-label="Decimal coordinate precision"
                min={0}
                max={4}
                step={1}
                value={options.precision}
                defaultValueForReset={2}
                onChange={(v) => setOptions((o) => ({ ...o, precision: v }))}
              />
            </div>
          </div>

          <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
            <div className="flex items-center justify-between text-xs text-[var(--stator-fg)]">
              <span>Monochrome Fill Override</span>
              <ToggleSwitch
                ariaLabel="Override SVG fill and stroke color"
                checked={recolorEnabled}
                onChange={setRecolorEnabled}
              />
            </div>
            {recolorEnabled && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                  {recolorHex.toUpperCase()}
                </span>
                <input
                  type="color"
                  value={recolorHex}
                  onChange={(e) => setRecolorHex(e.target.value)}
                  aria-label="Override SVG color"
                  className="w-9 h-7 rounded border border-[var(--stator-border-control)] cursor-pointer"
                />
              </div>
            )}
          </div>

          <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                Raster Format
              </span>
              <SegmentedControl
                layoutId="stator-svg-raster-fmt"
                ariaLabel="SVG raster export format"
                size="xs"
                value={rasterFormat}
                onChange={setRasterFormat}
                options={[
                  { value: 'image/png', label: 'PNG' },
                  { value: 'image/webp', label: 'WebP' },
                ]}
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {([1, 2, 3] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={!previewDataUri || exporting}
                  onClick={() => void handleRasterExport(s)}
                  className="h-8 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] hover:bg-[var(--stator-surface-3)] text-[11px] font-mono tabular-nums text-[var(--stator-fg)] disabled:opacity-40 cursor-pointer"
                >
                  @{s}x
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
          <Button
            variant="primary"
            disabled={!previewDataUri || exporting}
            onClick={() => void handleZipExport()}
            className="w-full"
          >
            <Package className="w-3.5 h-3.5" />
            <span>{exporting ? 'Building ZIP…' : 'Export @1x/@2x/@3x ZIP'}</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            disabled={!previewDataUri}
            onClick={handleDownloadSvg}
            className="w-full"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Minified .SVG</span>
          </Button>
        </div>
      </div>
    </div>
  );
};
