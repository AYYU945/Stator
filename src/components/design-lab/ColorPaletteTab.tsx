import React, { useEffect, useRef, useState } from 'react';
import { Upload, Copy, Palette, Check } from 'lucide-react';
import {
  ExtractedSwatch,
  extractPaletteFromRgba,
  formatPaletteAsCss,
  formatPaletteAsTailwindAndContrastJson,
  formatPaletteAsTailwindTheme,
} from '../../utils/colorPaletteEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, MorphIcon, PrecisionSlider } from '../ui/Primitives.tsx';
import { CopyFeedbackButton } from '../ui/MotionPrimitives.tsx';

export interface ColorPaletteTabProps {
  onToast: (msg: string) => void;
}

export const ColorPaletteTab: React.FC<ColorPaletteTabProps> = ({ onToast }) => {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('');
  const [swatchCount, setSwatchCount] = useState<number>(6);
  const [swatches, setSwatches] = useState<ExtractedSwatch[]>([]);
  const [copiedHex, setCopiedHex] = useState<string | null>(null);

  const rgbaRef = useRef<Uint8ClampedArray | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  useEffect(() => {
    if (!rgbaRef.current) return;
    setSwatches(extractPaletteFromRgba(rgbaRef.current, swatchCount));
  }, [swatchCount]);

  const loadFile = async (file: File, fromTray = false) => {
    try {
      if (!fromTray) registerLocalFile(file);
      const bmp = await createImageBitmap(file);
      const maxDim = 256;
      const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
      const w = Math.max(8, Math.round(bmp.width * scale));
      const h = Math.max(8, Math.round(bmp.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bmp.close();
        return;
      }
      ctx.drawImage(bmp, 0, 0, w, h);
      bmp.close();
      const data = ctx.getImageData(0, 0, w, h).data;
      rgbaRef.current = data;

      const url = URL.createObjectURL(file);
      setImageUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return url;
      });
      setFileName(file.name);
      setSwatches(extractPaletteFromRgba(data, swatchCount));
      if (!fromTray) playUiSound('click');
    } catch {
      onToast('Could not decode image for color extraction.');
    }
  };

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['image'], excludeSvg: true },
    (file) => {
      void loadFile(file, true);
    }
  );

  const copyText = async (text: string, label: string, hexKey?: string) => {
    try {
      await navigator.clipboard.writeText(text);
      if (hexKey) {
        setCopiedHex(hexKey);
        window.setTimeout(() => setCopiedHex(null), 1400);
      }
      playUiSound('tick');
      onToast(`Copied ${label}`);
    } catch {
      onToast('Clipboard unavailable.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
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

      {/* Left Preview + Swatch Matrix */}
      <div className="flex flex-col gap-4">
        <div className="rounded-xl bg-[#101112] border border-[#313338] p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="h-8 px-3 rounded-lg bg-[#EEEDE9] hover:bg-white text-[#191A1D] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{imageUrl ? 'Replace Image' : 'Upload Image'}</span>
            </button>
            {fileName && (
              <span className="text-[11px] font-mono text-[#9A9DA6] truncate max-w-[260px]">
                {fileName}
              </span>
            )}
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f && f.type.startsWith('image/')) void loadFile(f);
            }}
            className="rounded-lg border border-[#292B30] bg-[#16171A] min-h-[210px] flex items-center justify-center p-4 overflow-hidden"
          >
            {imageUrl ? (
              <img
                src={imageUrl}
                alt="Source palette image"
                className="max-w-full max-h-[240px] object-contain rounded"
              />
            ) : (
              <div className="text-center space-y-2 py-8">
                <Palette className="w-7 h-7 text-[#EEEDE9] mx-auto" />
                <p className="text-sm font-semibold text-white">
                  Perceptual Color Palette Extractor
                </p>
                <p className="text-xs text-[#9A9DA6] max-w-sm">
                  Extract 4–10 dominant swatches with Hex, RGB, HSL, OKLCH, coverage share, and WCAG contrast ratios.
                </p>
              </div>
            )}
          </div>

          {swatches.length > 0 && (
            <div className="h-6 rounded-md overflow-hidden flex border border-[#313338]">
              {swatches.map((s) => (
                <div
                  key={s.hex}
                  title={`${s.hex} (${s.coveragePct}%)`}
                  style={{ width: `${Math.max(4, s.coveragePct)}%`, backgroundColor: s.hex }}
                />
              ))}
            </div>
          )}
        </div>

        {swatches.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {swatches.map((s) => {
              const passesAA = Math.max(s.contrastWhite, s.contrastBlack) >= 4.5;
              return (
                <button
                  key={s.hex}
                  type="button"
                  onClick={() => void copyText(s.hex, s.hex, s.hex)}
                  className="text-left rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] overflow-hidden hover:border-[var(--stator-fg)] transition-colors cursor-pointer"
                >
                  <div
                    className="h-14 px-3.5 py-2 flex items-end justify-between"
                    style={{ backgroundColor: s.hex, color: s.suggestedTextOnBg }}
                  >
                    <span className="font-mono text-sm font-semibold tracking-tight">
                      {s.hex}
                    </span>
                    <span className="font-mono text-[11px] tabular-nums inline-flex items-center gap-1 opacity-90">
                      <MorphIcon
                        iconKey={copiedHex === s.hex ? 'check' : 'copy'}
                        icon={
                          copiedHex === s.hex ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3 opacity-75" />
                          )
                        }
                      />
                      <span>{copiedHex === s.hex ? 'Copied' : `${s.coveragePct}%`}</span>
                    </span>
                  </div>
                  <div className="p-3 space-y-1 font-mono text-[10px] tabular-nums text-[var(--stator-fg-muted)]">
                    <div className="truncate">{s.oklchCss}</div>
                    <div className="truncate">{s.hslCss} · {s.rgbCss}</div>
                    <div className="pt-1 border-t border-[var(--stator-border)] flex items-center justify-between text-[var(--stator-fg)]">
                      <span>
                        W {s.contrastWhite}:1 · B {s.contrastBlack}:1
                      </span>
                      <span>{passesAA ? 'AA Pass' : 'Low Contrast'}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Right Controls & Token Export */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-1">
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
              <span>Dominant Swatches</span>
              <span className="text-[var(--stator-fg)]">{swatchCount} colors</span>
            </div>
            <PrecisionSlider
              aria-label="Number of palette swatches"
              min={4}
              max={10}
              step={1}
              value={swatchCount}
              defaultValueForReset={6}
              onChange={setSwatchCount}
            />
          </div>

          {swatches.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
              <p className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                CSS Custom Properties Preview
              </p>
              <pre className="p-2.5 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] font-mono text-[10px] text-[var(--stator-fg)] overflow-x-auto max-h-48">
                {formatPaletteAsCss(swatches)}
              </pre>
            </div>
          )}
        </div>

        <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
          {swatches.length > 0 ? (
            <>
              <CopyFeedbackButton
                textToCopy={formatPaletteAsCss(swatches)}
                label="Copy CSS Variables"
                copiedLabel="Copied CSS Variables"
                onCopied={() => onToast('Copied CSS variables')}
                size="sm"
                className="w-full"
              />
              <CopyFeedbackButton
                textToCopy={formatPaletteAsTailwindTheme(swatches)}
                label="Copy Tailwind @theme"
                copiedLabel="Copied Tailwind @theme"
                onCopied={() => onToast('Copied Tailwind @theme')}
                size="sm"
                className="w-full"
              />
              <CopyFeedbackButton
                textToCopy={formatPaletteAsTailwindAndContrastJson(swatches).combined}
                label="Copy @theme + Contrast JSON"
                copiedLabel="Copied @theme + Contrast"
                onCopied={() => onToast('Copied Tailwind v4 @theme + contrast JSON')}
                size="sm"
                className="w-full"
              />
              <CopyFeedbackButton
                textToCopy={JSON.stringify(swatches, null, 2)}
                label="Copy JSON Tokens"
                copiedLabel="Copied JSON Tokens"
                onCopied={() => onToast('Copied JSON tokens')}
                size="sm"
                className="w-full"
              />
            </>
          ) : (
            <Button variant="primary" disabled className="w-full">
              <Copy className="w-3.5 h-3.5" />
              <span>Copy CSS Variables</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
};
