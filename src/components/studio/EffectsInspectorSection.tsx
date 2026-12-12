import React, { useState } from 'react';
import {
  ChevronRight,
  Pipette,
  EyeOff,
  Grid2x2,
  Trash2,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import {
  CensorRegion,
  DEFAULT_MEDIA_EFFECTS,
  EffectColorMode,
  EffectDistortionMode,
  EffectStylePreset,
  FileTypeCategory,
  MediaEffectsConfig,
} from '../../types/queue.ts';
import { hasActiveMediaEffects } from '../../utils/pixelEffects.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import {
  AccordionPanel,
  PrecisionSlider,
  SegmentedControl,
  ToggleSwitch,
} from '../ui/Primitives.tsx';

export interface EffectsInspectorSectionProps {
  category: FileTypeCategory;
  effects: MediaEffectsConfig;
  eyedropperActive: boolean;
  onToggleEyedropper: () => void;
  onUpdateEffects: (next: MediaEffectsConfig, label: string) => void;
  onPreviewEffects: (next: MediaEffectsConfig) => void;
  onCommitEffects: (next: MediaEffectsConfig, label: string) => void;
}

export const EffectsInspectorSection: React.FC<EffectsInspectorSectionProps> = ({
  category,
  effects,
  eyedropperActive,
  onToggleEyedropper,
  onUpdateEffects,
  onPreviewEffects,
  onCommitEffects,
}) => {
  const [open, setOpen] = useState(false);
  const isImage = category === 'image';
  const active = hasActiveMediaEffects(effects);
  const bgRemoval = effects.bgRemoval || DEFAULT_MEDIA_EFFECTS.bgRemoval!;
  const censorRegions = effects.censorRegions || [];

  const patchEffects = (patch: Partial<MediaEffectsConfig>, label: string) => {
    onUpdateEffects({ ...effects, ...patch }, label);
  };

  const previewPatch = (patch: Partial<MediaEffectsConfig>) => {
    onPreviewEffects({ ...effects, ...patch });
  };

  const commitPatch = (patch: Partial<MediaEffectsConfig>, label: string) => {
    onCommitEffects({ ...effects, ...patch }, label);
  };

  const addCensorRegion = (mode: 'blur' | 'pixelate') => {
    playUiSound('tick');
    const offset = (censorRegions.length % 4) * 0.05;
    const nextRegion: CensorRegion = {
      id: `censor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      x: Math.min(0.62, 0.24 + offset),
      y: Math.min(0.62, 0.24 + offset),
      w: 0.3,
      h: 0.22,
      mode,
      strength: mode === 'blur' ? 14 : 16,
    };
    patchEffects({ censorRegions: [...censorRegions, nextRegion] }, `Add ${mode} censor box`);
  };

  const updateRegion = (id: string, patch: Partial<CensorRegion>, label: string) => {
    patchEffects(
      {
        censorRegions: censorRegions.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      },
      label
    );
  };

  const removeRegion = (id: string) => {
    playUiSound('tick');
    patchEffects(
      { censorRegions: censorRegions.filter((r) => r.id !== id) },
      'Remove censor box'
    );
  };

  return (
    <div className="rounded-lg border border-[var(--stator-border)] overflow-hidden">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => {
          playUiSound('tick');
          setOpen((v) => !v);
        }}
        className="w-full px-3 py-2 bg-[var(--stator-surface-2)]/60 hover:bg-[var(--stator-surface-2)] flex items-center justify-between text-xs font-medium text-[var(--stator-fg)] transition-colors cursor-pointer"
      >
        <span className="inline-flex items-center gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
          <span>
            Effects, Censor &amp; Style{active ? ' · Active' : ''}
          </span>
        </span>
        <ChevronRight
          className={`w-3.5 h-3.5 text-[var(--stator-fg-muted)] transition-transform duration-200 ease-out ${
            open ? 'rotate-90 text-[var(--stator-fg)]' : ''
          }`}
        />
      </button>

      <AccordionPanel open={open}>
        <div className="p-3 space-y-3.5 text-[11px]">
          {/* Color Mode + Hue */}
          <div className="space-y-2">
            <label className="block font-medium text-[var(--stator-fg-muted)]">
              Color Transform
            </label>
            <select
              aria-label="Color effect mode"
              value={effects.colorMode}
              onChange={(e) =>
                patchEffects({ colorMode: e.target.value as EffectColorMode }, 'Color mode')
              }
              className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
            >
              <option value="none">None (Original)</option>
              <option value="grayscale">Grayscale</option>
              <option value="sepia">Sepia</option>
              <option value="monochrome">Monochrome (B&amp;W Threshold)</option>
              <option value="invert">Invert / Negate</option>
            </select>

            <div className="space-y-1">
              <div className="flex justify-between font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Hue Shift</span>
                <span className={effects.hueRotate !== 0 ? 'text-[var(--stator-fg)] font-medium' : ''}>
                  {effects.hueRotate}°
                </span>
              </div>
              <PrecisionSlider
                aria-label="Hue shift degrees"
                min={-180}
                max={180}
                step={1}
                value={effects.hueRotate}
                defaultValueForReset={0}
                onChange={(val) => previewPatch({ hueRotate: val })}
                onPointerUp={(e) =>
                  commitPatch({ hueRotate: Number(e.currentTarget.value) }, 'Hue shift')
                }
                onKeyUp={(e) =>
                  commitPatch({ hueRotate: Number(e.currentTarget.value) }, 'Hue shift')
                }
                className="w-full"
              />
            </div>
          </div>

          {/* Stylized Presets */}
          <div className="space-y-2 pt-2.5 border-t border-[var(--stator-border)]">
            <label className="block font-medium text-[var(--stator-fg-muted)]">
              Stylized Filter
            </label>
            <select
              aria-label="Stylized filter preset"
              value={effects.stylePreset}
              onChange={(e) =>
                patchEffects(
                  { stylePreset: e.target.value as EffectStylePreset },
                  'Stylized filter'
                )
              }
              className="w-full h-8 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
            >
              <option value="none">None</option>
              <option value="vintage">Vintage Film</option>
              <option value="lomo">Lomo High-Contrast</option>
              <option value="polaroid">Polaroid Warm</option>
              <option value="noir">Noir Crisp B&amp;W</option>
              {isImage && <option value="posterize">Posterize (Quantized)</option>}
              {isImage && <option value="solarize">Solarize</option>}
              {isImage && <option value="emboss">Emboss Relief</option>}
            </select>

            {isImage && effects.stylePreset === 'posterize' && (
              <div className="space-y-1">
                <div className="flex justify-between font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>Posterize Levels</span>
                  <span className="text-[var(--stator-fg)]">{effects.posterizeLevels}</span>
                </div>
                <PrecisionSlider
                  aria-label="Posterize color levels"
                  min={2}
                  max={16}
                  step={1}
                  value={effects.posterizeLevels}
                  defaultValueForReset={6}
                  onChange={(val) => previewPatch({ posterizeLevels: val })}
                  onPointerUp={(e) =>
                    commitPatch(
                      { posterizeLevels: Number(e.currentTarget.value) },
                      'Posterize levels'
                    )
                  }
                  onKeyUp={(e) =>
                    commitPatch(
                      { posterizeLevels: Number(e.currentTarget.value) },
                      'Posterize levels'
                    )
                  }
                  className="w-full"
                />
              </div>
            )}
          </div>

          {/* Pixel Art, Halftone & Grain */}
          <div className="space-y-2.5 pt-2.5 border-t border-[var(--stator-border)]">
            <span className="block font-medium text-[var(--stator-fg-muted)]">
              {isImage ? 'Pixel Art, Halftone & Grain' : 'Film Grain / Noise'}
            </span>

            {isImage && (
              <>
                <div className="space-y-1">
                  <div className="flex justify-between font-mono tabular-nums text-[var(--stator-fg-muted)]">
                    <span>Pixel Art Block</span>
                    <span className={effects.pixelArtSize > 0 ? 'text-[var(--stator-fg)] font-medium' : ''}>
                      {effects.pixelArtSize > 0 ? `${effects.pixelArtSize}px` : 'Off'}
                    </span>
                  </div>
                  <PrecisionSlider
                    aria-label="Pixel art block size"
                    min={0}
                    max={32}
                    step={1}
                    value={effects.pixelArtSize}
                    defaultValueForReset={0}
                    onChange={(val) => previewPatch({ pixelArtSize: val })}
                    onPointerUp={(e) =>
                      commitPatch(
                        { pixelArtSize: Number(e.currentTarget.value) },
                        'Pixel art size'
                      )
                    }
                    onKeyUp={(e) =>
                      commitPatch(
                        { pixelArtSize: Number(e.currentTarget.value) },
                        'Pixel art size'
                      )
                    }
                    className="w-full"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between font-mono tabular-nums text-[var(--stator-fg-muted)]">
                    <span>Halftone Dot Matrix</span>
                    <span className={effects.halftoneSize > 0 ? 'text-[var(--stator-fg)] font-medium' : ''}>
                      {effects.halftoneSize > 0 ? `${effects.halftoneSize}px` : 'Off'}
                    </span>
                  </div>
                  <PrecisionSlider
                    aria-label="Halftone dot size"
                    min={0}
                    max={16}
                    step={1}
                    value={effects.halftoneSize}
                    defaultValueForReset={0}
                    onChange={(val) => previewPatch({ halftoneSize: val })}
                    onPointerUp={(e) =>
                      commitPatch(
                        { halftoneSize: Number(e.currentTarget.value) },
                        'Halftone dot size'
                      )
                    }
                    onKeyUp={(e) =>
                      commitPatch(
                        { halftoneSize: Number(e.currentTarget.value) },
                        'Halftone dot size'
                      )
                    }
                    className="w-full"
                  />
                </div>
              </>
            )}

            <div className="space-y-1">
              <div className="flex justify-between font-mono tabular-nums text-[var(--stator-fg-muted)]">
                <span>Film Grain / Noise</span>
                <span className={effects.noiseAmount > 0 ? 'text-[var(--stator-fg)] font-medium' : ''}>
                  {effects.noiseAmount}
                </span>
              </div>
              <PrecisionSlider
                aria-label="Film grain noise amount"
                min={0}
                max={100}
                step={1}
                value={effects.noiseAmount}
                defaultValueForReset={0}
                onChange={(val) => previewPatch({ noiseAmount: val })}
                onPointerUp={(e) =>
                  commitPatch({ noiseAmount: Number(e.currentTarget.value) }, 'Noise amount')
                }
                onKeyUp={(e) =>
                  commitPatch({ noiseAmount: Number(e.currentTarget.value) }, 'Noise amount')
                }
                className="w-full"
              />
            </div>
          </div>

          {/* Image-Only Distortions */}
          {isImage && (
            <div className="space-y-2 pt-2.5 border-t border-[var(--stator-border)]">
              <label className="block font-medium text-[var(--stator-fg-muted)]">
                Geometric Distortion
              </label>
              <SegmentedControl
                layoutId="stator-effect-distortion-mode"
                ariaLabel="Geometric distortion"
                size="xs"
                fullWidth
                value={effects.distortion}
                onChange={(distortion) =>
                  patchEffects(
                    {
                      distortion: distortion as EffectDistortionMode,
                      distortionStrength:
                        distortion === 'none'
                          ? 0
                          : effects.distortionStrength || 45,
                    },
                    `Distortion: ${distortion}`
                  )
                }
                options={[
                  { value: 'none', label: 'Off' },
                  { value: 'swirl', label: 'Swirl' },
                  { value: 'wave', label: 'Wave' },
                  { value: 'implode', label: 'Implode' },
                ]}
              />

              {effects.distortion !== 'none' && (
                <div className="space-y-1 pt-0.5">
                  <div className="flex justify-between font-mono tabular-nums text-[var(--stator-fg-muted)]">
                    <span>Strength</span>
                    <span className="text-[var(--stator-fg)]">{effects.distortionStrength}%</span>
                  </div>
                  <PrecisionSlider
                    aria-label="Distortion strength"
                    min={5}
                    max={100}
                    step={1}
                    value={effects.distortionStrength}
                    defaultValueForReset={45}
                    onChange={(val) => previewPatch({ distortionStrength: val })}
                    onPointerUp={(e) =>
                      commitPatch(
                        { distortionStrength: Number(e.currentTarget.value) },
                        'Distortion strength'
                      )
                    }
                    onKeyUp={(e) =>
                      commitPatch(
                        { distortionStrength: Number(e.currentTarget.value) },
                        'Distortion strength'
                      )
                    }
                    className="w-full"
                  />
                </div>
              )}
            </div>
          )}

          {/* Borders, Rounded Corners & Reflection */}
          <div className="space-y-2.5 pt-2.5 border-t border-[var(--stator-border)]">
            <span className="block font-medium text-[var(--stator-fg-muted)]">
              Frame, Corners &amp; Border
            </span>

            {isImage && (
              <div className="space-y-1">
                <div className="flex justify-between font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>Round Corners</span>
                  <span className={effects.borderRadiusPx > 0 ? 'text-[var(--stator-fg)] font-medium' : ''}>
                    {effects.borderRadiusPx}px
                  </span>
                </div>
                <PrecisionSlider
                  aria-label="Round corners radius"
                  min={0}
                  max={200}
                  step={2}
                  value={effects.borderRadiusPx}
                  defaultValueForReset={0}
                  onChange={(val) => previewPatch({ borderRadiusPx: val })}
                  onPointerUp={(e) =>
                    commitPatch(
                      { borderRadiusPx: Number(e.currentTarget.value) },
                      'Round corners'
                    )
                  }
                  onKeyUp={(e) =>
                    commitPatch(
                      { borderRadiusPx: Number(e.currentTarget.value) },
                      'Round corners'
                    )
                  }
                  className="w-full"
                />
              </div>
            )}

            <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
              <div className="space-y-1">
                <div className="flex justify-between font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>Border Width</span>
                  <span className={effects.borderWidthPx > 0 ? 'text-[var(--stator-fg)] font-medium' : ''}>
                    {effects.borderWidthPx}px
                  </span>
                </div>
                <PrecisionSlider
                  aria-label="Border width pixels"
                  min={0}
                  max={80}
                  step={1}
                  value={effects.borderWidthPx}
                  defaultValueForReset={0}
                  onChange={(val) => previewPatch({ borderWidthPx: val })}
                  onPointerUp={(e) =>
                    commitPatch(
                      { borderWidthPx: Number(e.currentTarget.value) },
                      'Border width'
                    )
                  }
                  onKeyUp={(e) =>
                    commitPatch(
                      { borderWidthPx: Number(e.currentTarget.value) },
                      'Border width'
                    )
                  }
                  className="w-full"
                />
              </div>
              <input
                type="color"
                value={effects.borderColor || '#FFFFFF'}
                onChange={(e) => patchEffects({ borderColor: e.target.value }, 'Border color')}
                aria-label="Border color"
                title="Border color"
                className="w-8 h-7 p-0.5 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] cursor-pointer"
              />
            </div>

            {isImage && (
              <div className="flex items-center justify-between pt-0.5">
                <span className="text-[var(--stator-fg-muted)]">Bottom Mirror Reflection</span>
                <ToggleSwitch
                  checked={Boolean(effects.reflectionEnabled)}
                  onChange={(reflectionEnabled) =>
                    patchEffects({ reflectionEnabled }, 'Toggle reflection')
                  }
                  ariaLabel="Toggle bottom mirror reflection"
                />
              </div>
            )}
          </div>

          {/* Smart Subject & Chroma Background Removal (Image) */}
          {isImage && (
            <div className="space-y-2.5 pt-2.5 border-t border-[var(--stator-border)]">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[var(--stator-fg-muted)]">
                  Background Removal
                </span>
                <ToggleSwitch
                  checked={Boolean(bgRemoval.enabled)}
                  onChange={(enabled) =>
                    patchEffects(
                      {
                        bgRemoval: {
                          ...bgRemoval,
                          mode: bgRemoval.mode || 'smart',
                          edgeProtect: bgRemoval.edgeProtect ?? 55,
                          enabled,
                        },
                      },
                      'Toggle background removal'
                    )
                  }
                  ariaLabel="Enable background removal"
                />
              </div>

              {bgRemoval.enabled && (
                <div className="space-y-2.5">
                  <SegmentedControl
                    layoutId="stator-core-bg-removal-mode"
                    ariaLabel="Core studio background removal mode"
                    size="xs"
                    fullWidth
                    value={bgRemoval.mode || 'smart'}
                    onChange={(mode) =>
                      patchEffects(
                        { bgRemoval: { ...bgRemoval, mode: mode as 'smart' | 'chroma' } },
                        `Background removal: ${mode}`
                      )
                    }
                    options={[
                      { value: 'smart', label: 'Smart Subject' },
                      { value: 'chroma', label: 'Color Key' },
                    ]}
                  />

                  {(bgRemoval.mode || 'smart') === 'chroma' && (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="color"
                        value={bgRemoval.targetColor || '#FFFFFF'}
                        onChange={(e) =>
                          patchEffects(
                            { bgRemoval: { ...bgRemoval, targetColor: e.target.value } },
                            'Background chroma color'
                          )
                        }
                        aria-label="Target background color"
                        className="w-8 h-7 p-0.5 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] cursor-pointer shrink-0"
                      />
                      <span className="font-mono text-[11px] text-[var(--stator-fg-muted)]">
                        {bgRemoval.targetColor}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          playUiSound('tick');
                          onToggleEyedropper();
                        }}
                        className={`ml-auto h-8 px-2.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          eyedropperActive
                            ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-transparent'
                            : 'bg-[var(--stator-surface-2)] text-[var(--stator-fg)] border-[var(--stator-border-control)] hover:bg-[var(--stator-border)]'
                        }`}
                      >
                        <Pipette className="w-3.5 h-3.5" />
                        <span>{eyedropperActive ? 'Click Image…' : 'Pick Color'}</span>
                      </button>
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex justify-between font-mono tabular-nums text-[var(--stator-fg-muted)]">
                      <span>{(bgRemoval.mode || 'smart') === 'smart' ? 'Sensitivity' : 'Tolerance'}</span>
                      <span>{bgRemoval.tolerance}</span>
                    </div>
                    <PrecisionSlider
                      aria-label="Background removal tolerance"
                      min={5}
                      max={95}
                      step={1}
                      value={bgRemoval.tolerance}
                      defaultValueForReset={36}
                      onChange={(val) =>
                        previewPatch({ bgRemoval: { ...bgRemoval, tolerance: val } })
                      }
                      onPointerUp={(e) =>
                        commitPatch(
                          {
                            bgRemoval: {
                              ...bgRemoval,
                              tolerance: Number(e.currentTarget.value),
                            },
                          },
                          'Background tolerance'
                        )
                      }
                      onKeyUp={(e) =>
                        commitPatch(
                          {
                            bgRemoval: {
                              ...bgRemoval,
                              tolerance: Number(e.currentTarget.value),
                            },
                          },
                          'Background tolerance'
                        )
                      }
                      className="w-full"
                    />
                  </div>

                  {(bgRemoval.mode || 'smart') === 'smart' && (
                    <div className="space-y-1">
                      <div className="flex justify-between font-mono tabular-nums text-[var(--stator-fg-muted)]">
                        <span>Edge Protection</span>
                        <span>{bgRemoval.edgeProtect ?? 55}%</span>
                      </div>
                      <PrecisionSlider
                        aria-label="Background edge protection"
                        min={0}
                        max={100}
                        step={5}
                        value={bgRemoval.edgeProtect ?? 55}
                        defaultValueForReset={55}
                        onChange={(val) =>
                          previewPatch({ bgRemoval: { ...bgRemoval, edgeProtect: val } })
                        }
                        onPointerUp={(e) =>
                          commitPatch(
                            {
                              bgRemoval: {
                                ...bgRemoval,
                                edgeProtect: Number(e.currentTarget.value),
                              },
                            },
                            'Background edge protection'
                          )
                        }
                        onKeyUp={(e) =>
                          commitPatch(
                            {
                              bgRemoval: {
                                ...bgRemoval,
                                edgeProtect: Number(e.currentTarget.value),
                              },
                            },
                            'Background edge protection'
                          )
                        }
                        className="w-full"
                      />
                    </div>
                  )}

                  <div className="space-y-1">
                    <div className="flex justify-between font-mono tabular-nums text-[var(--stator-fg-muted)]">
                      <span>Edge Feather</span>
                      <span>{bgRemoval.feather}</span>
                    </div>
                    <PrecisionSlider
                      aria-label="Background edge feather"
                      min={0}
                      max={30}
                      step={1}
                      value={bgRemoval.feather}
                      defaultValueForReset={4}
                      onChange={(val) =>
                        previewPatch({ bgRemoval: { ...bgRemoval, feather: val } })
                      }
                      onPointerUp={(e) =>
                        commitPatch(
                          {
                            bgRemoval: {
                              ...bgRemoval,
                              feather: Number(e.currentTarget.value),
                            },
                          },
                          'Background feather'
                        )
                      }
                      onKeyUp={(e) =>
                        commitPatch(
                          {
                            bgRemoval: {
                              ...bgRemoval,
                              feather: Number(e.currentTarget.value),
                            },
                          },
                          'Background feather'
                        )
                      }
                      className="w-full"
                    />
                  </div>
                  <p className="text-[11px] text-[var(--stator-fg-subtle)] leading-snug">
                    Live preview updates on stage. For manual Erase/Restore brush refinement, open Design Lab → BG Remover. Export PNG, WebP, or AVIF to keep transparency.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Selective Blur & Pixelate Censor Regions (Image) */}
          {isImage && (
            <div className="space-y-2 pt-2.5 border-t border-[var(--stator-border)]">
              <span className="block font-medium text-[var(--stator-fg-muted)]">
                Privacy Censor Regions ({censorRegions.length})
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => addCensorRegion('blur')}
                  className="h-7 px-2 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <EyeOff className="w-3 h-3" />
                  <span>+ Blur Box</span>
                </button>
                <button
                  type="button"
                  onClick={() => addCensorRegion('pixelate')}
                  className="h-7 px-2 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Grid2x2 className="w-3 h-3" />
                  <span>+ Pixelate Box</span>
                </button>
              </div>

              {censorRegions.length > 0 && (
                <div className="space-y-1.5">
                  {censorRegions.map((region, idx) => (
                    <div
                      key={region.id}
                      className="p-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border)] space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-mono text-[11px] text-[var(--stator-fg)]">
                          Box #{idx + 1} · {region.mode === 'blur' ? 'Blur' : 'Pixelate'}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              updateRegion(
                                region.id,
                                { mode: region.mode === 'blur' ? 'pixelate' : 'blur' },
                                'Toggle censor mode'
                              )
                            }
                            className="px-2 py-0.5 rounded bg-[var(--stator-surface)] border border-[var(--stator-border)] text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
                          >
                            Switch
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove censor box ${idx + 1}`}
                            onClick={() => removeRegion(region.id)}
                            className="p-1 text-[var(--stator-fg-subtle)] hover:text-[var(--stator-danger)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-16 font-mono tabular-nums text-[11px] text-[var(--stator-fg-subtle)]">
                          Level {region.strength}
                        </span>
                        <PrecisionSlider
                          aria-label={`Censor box ${idx + 1} strength`}
                          min={4}
                          max={40}
                          step={1}
                          value={region.strength}
                          defaultValueForReset={16}
                          onChange={(val) =>
                            onPreviewEffects({
                              ...effects,
                              censorRegions: censorRegions.map((r) =>
                                r.id === region.id ? { ...r, strength: val } : r
                              ),
                            })
                          }
                          onPointerUp={(e) =>
                            updateRegion(
                              region.id,
                              { strength: Number(e.currentTarget.value) },
                              'Censor strength'
                            )
                          }
                          onKeyUp={(e) =>
                            updateRegion(
                              region.id,
                              { strength: Number(e.currentTarget.value) },
                              'Censor strength'
                            )
                          }
                          className="flex-1"
                        />
                      </div>
                    </div>
                  ))}
                  <p className="text-[11px] text-[var(--stator-fg-subtle)]">
                    Drag, resize, or use arrow keys on censor boxes directly on the stage canvas.
                  </p>
                </div>
              )}
            </div>
          )}

          {active && (
            <button
              type="button"
              onClick={() => {
                playUiSound('click');
                onUpdateEffects({ ...DEFAULT_MEDIA_EFFECTS, censorRegions: [] }, 'Reset effects');
              }}
              className="w-full h-8 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border)] text-[11px] font-mono text-[var(--stator-fg-muted)] inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset All Effects</span>
            </button>
          )}
        </div>
      </AccordionPanel>
    </div>
  );
};
