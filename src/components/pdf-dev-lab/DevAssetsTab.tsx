import React, { useEffect, useRef, useState } from 'react';
import { Upload, Copy, Package, Code2, Loader2 } from 'lucide-react';
import {
  buildResponsiveSrcsetBundle,
  fileToDataUri,
  generateLqipPlaceholder,
  LqipResult,
  SrcsetBundleResult,
} from '../../utils/devToolsEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl } from '../ui/Primitives.tsx';
import { LabDropZone } from '../ui/LabDropZone.tsx';
import { CopyFeedbackButton, InteractiveCard, NumberRoll } from '../ui/MotionPrimitives.tsx';

export interface DevAssetsTabProps {
  onToast: (msg: string) => void;
}

export const DevAssetsTab: React.FC<DevAssetsTabProps> = ({ onToast }) => {
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [dataUri, setDataUri] = useState<string>('');
  const [lqipWidth, setLqipWidth] = useState(24);
  const [lqipBlur, setLqipBlur] = useState(10);
  const [lqip, setLqip] = useState<LqipResult | null>(null);

  const [srcsetWidthsText, setSrcsetWidthsText] = useState('320, 640, 1024, 1600');
  const [srcsetFormat, setSrcsetFormat] = useState<'webp' | 'jpeg' | 'png'>('webp');
  const [buildingBundle, setBuildingBundle] = useState(false);
  const [bundle, setBundle] = useState<SrcsetBundleResult | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadFile = async (file: File, fromTray = false) => {
    try {
      if (!fromTray) registerLocalFile(file);
      setImageFile(file);
      setBundle(null);
      const uri = await fileToDataUri(file);
      setDataUri(uri);
      const placeholder = await generateLqipPlaceholder(file, lqipWidth, lqipBlur);
      setLqip(placeholder);
      if (!fromTray) playUiSound('click');
    } catch {
      onToast('Could not process image for developer asset generation.');
    }
  };

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['image'], excludeSvg: true },
    (file) => {
      void loadFile(file, true);
    }
  );

  useEffect(() => {
    if (!imageFile) return;
    let active = true;
    generateLqipPlaceholder(imageFile, lqipWidth, lqipBlur)
      .then((res) => {
        if (active) setLqip(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [imageFile, lqipWidth, lqipBlur]);

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      playUiSound('tick');
      onToast(`Copied ${label}`);
    } catch {
      onToast('Clipboard unavailable.');
    }
  };

  const handleBuildSrcset = async () => {
    if (!imageFile) return;
    const widths = srcsetWidthsText
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n >= 64);
    if (widths.length === 0) {
      onToast('Specify at least one valid pixel width (e.g. 320, 640, 1024).');
      return;
    }
    setBuildingBundle(true);
    try {
      const res = await buildResponsiveSrcsetBundle(imageFile, widths, srcsetFormat, 0.84);
      setBundle(res);
      playUiSound('success');
      onToast(`Built ${res.variants.length} responsive breakpoint variant(s)`);
    } catch (err: any) {
      onToast(err?.message || 'Failed to build responsive srcset ZIP.');
    } finally {
      setBuildingBundle(false);
    }
  };

  return (
    <LabDropZone
      acceptKinds={['image']}
      expectedLabel="PNG, JPEG, WebP, or SVG image"
      onFilesDrop={(files) => {
        if (files[0]) void loadFile(files[0]);
      }}
      onInvalidDrop={onToast}
      className="space-y-5"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void loadFile(f);
          e.target.value = '';
        }}
      />

      {/* Upload Header */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="primary" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="w-3.5 h-3.5" />
            <span>{imageFile ? 'Replace Image' : 'Upload Image Asset'}</span>
          </Button>
          {imageFile && lqip && (
            <span className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
              {imageFile.name} · {lqip.width}×{lqip.height} · {(imageFile.size / 1024).toFixed(1)} KB
            </span>
          )}
        </div>
        <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
          Base64 · LQIP · Responsive &lt;picture&gt;
        </span>
      </div>

      {!imageFile ? (
        <div className="rounded-xl bg-[var(--stator-surface)] border border-dashed border-[var(--stator-border-control)] py-14 px-6 text-center space-y-2">
          <Code2 className="w-7 h-7 mx-auto text-[var(--stator-fg-muted)]" />
          <p className="text-sm font-semibold text-[var(--stator-fg)]">
            Base64 Data URI, LQIP &amp; Responsive srcset Generator
          </p>
          <p className="text-xs text-[var(--stator-fg-muted)] max-w-md mx-auto">
            Upload any image to extract Base64 strings, ultra-tiny blurred LQIP placeholders, and multi-width responsive &lt;picture&gt; ZIP bundles.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Card 1: Base64 / Data URI */}
          <InteractiveCard
            hoverLift={false}
            className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-3"
          >
            <div className="space-y-2 relative z-10">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[var(--stator-fg)]">Base64 Data URI</h3>
                <span className="text-[10px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <NumberRoll value={dataUri.length} format={(n) => Math.round(n).toLocaleString()} /> chars
                </span>
              </div>
              <textarea
                readOnly
                rows={5}
                value={dataUri.slice(0, 1200) + (dataUri.length > 1200 ? '…' : '')}
                className="w-full rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] p-2.5 font-mono text-[10px] text-[var(--stator-fg-muted)] resize-none"
              />
            </div>
            <div className="space-y-1.5 relative z-10">
              <CopyFeedbackButton
                textToCopy={dataUri}
                label="Copy Data URI"
                copiedLabel="Copied URI"
                onCopied={() => onToast('Copied Base64 Data URI')}
                size="sm"
                className="w-full"
              />
              <div className="grid grid-cols-2 gap-1.5">
                <CopyFeedbackButton
                  textToCopy={`background-image: url("${dataUri}");`}
                  label="Copy CSS"
                  copiedLabel="Copied"
                  onCopied={() => onToast('Copied CSS url()')}
                  className="w-full"
                />
                <CopyFeedbackButton
                  textToCopy={`<img src="${dataUri}" alt="" />`}
                  label="Copy HTML"
                  copiedLabel="Copied"
                  onCopied={() => onToast('Copied HTML <img>')}
                  className="w-full"
                />
              </div>
            </div>
          </InteractiveCard>

          {/* Card 2: LQIP Blur Placeholder */}
          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-[var(--stator-fg)]">LQIP Placeholder</h3>
                {lqip && (
                  <span className="text-[10px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                    {lqip.bytes} bytes
                  </span>
                )}
              </div>

              {lqip && (
                <div className="rounded-lg border border-[var(--stator-border)] overflow-hidden bg-[#101112] h-28 flex items-center justify-center">
                  <img
                    src={lqip.svgBlurDataUri}
                    alt="LQIP blurred preview"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>Micro Width</span>
                  <span className="text-[var(--stator-fg)]">{lqipWidth}px</span>
                </div>
                <PrecisionSlider
                  aria-label="LQIP micro width"
                  min={10}
                  max={48}
                  step={2}
                  value={lqipWidth}
                  defaultValueForReset={24}
                  onChange={setLqipWidth}
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>SVG Blur Radius</span>
                  <span className="text-[var(--stator-fg)]">{lqipBlur}px</span>
                </div>
                <PrecisionSlider
                  aria-label="LQIP SVG blur radius"
                  min={2}
                  max={24}
                  step={1}
                  value={lqipBlur}
                  defaultValueForReset={10}
                  onChange={setLqipBlur}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              {lqip ? (
                <>
                  <CopyFeedbackButton
                    textToCopy={lqip.svgBlurDataUri}
                    label="Copy SVG Blur Data URI"
                    copiedLabel="Copied SVG Blur"
                    onCopied={() => onToast('Copied SVG Blur LQIP')}
                    size="sm"
                    className="w-full"
                  />
                  <CopyFeedbackButton
                    textToCopy={lqip.dataUri}
                    label="Copy Raw Micro Data URI"
                    copiedLabel="Copied Micro URI"
                    onCopied={() => onToast('Copied Raw Micro LQIP')}
                    size="xs"
                    className="w-full"
                  />
                </>
              ) : (
                <Button variant="secondary" size="sm" disabled className="w-full">
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy SVG Blur Data URI</span>
                </Button>
              )}
            </div>
          </div>

          {/* Card 3: Responsive srcset Generator */}
          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-3">
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-[var(--stator-fg)]">
                Responsive srcset Bundle
              </h3>
              <div className="space-y-1">
                <label className="text-[11px] text-[var(--stator-fg-muted)]">
                  Target Widths (px)
                </label>
                <input
                  type="text"
                  value={srcsetWidthsText}
                  onChange={(e) => setSrcsetWidthsText(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] font-mono text-xs text-[var(--stator-fg)]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-[var(--stator-fg-muted)]">Format</label>
                <SegmentedControl
                  layoutId="stator-srcset-fmt"
                  ariaLabel="Responsive srcset format"
                  size="xs"
                  fullWidth
                  value={srcsetFormat}
                  onChange={setSrcsetFormat}
                  options={[
                    { value: 'webp', label: 'WebP' },
                    { value: 'jpeg', label: 'JPEG' },
                    { value: 'png', label: 'PNG' },
                  ]}
                />
              </div>

              {bundle && (
                <div className="rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] p-2.5 space-y-1 font-mono text-[10px] tabular-nums text-[var(--stator-fg-muted)]">
                  {bundle.variants.map((v) => (
                    <div key={v.filename} className="flex justify-between">
                      <span className="truncate text-[var(--stator-fg)]">{v.filename}</span>
                      <span>{(v.sizeBytes / 1024).toFixed(1)} KB</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Button
                variant="primary"
                size="sm"
                disabled={buildingBundle}
                onClick={() => void handleBuildSrcset()}
                className="w-full"
              >
                {buildingBundle ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Building Variants…</span>
                  </>
                ) : (
                  <span>Generate srcset Variants</span>
                )}
              </Button>
              {bundle && (
                <div className="grid grid-cols-2 gap-1.5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      const url = URL.createObjectURL(bundle.zipBlob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = bundle.zipFilename;
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(url), 4000);
                      playUiSound('success');
                    }}
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>ZIP</span>
                  </Button>
                  <CopyFeedbackButton
                    textToCopy={bundle.htmlSnippet}
                    label="<picture>"
                    copiedLabel="Copied"
                    onCopied={() => onToast('Copied <picture> HTML')}
                    size="sm"
                    className="w-full"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </LabDropZone>
  );
};
