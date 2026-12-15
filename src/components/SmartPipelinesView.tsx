import React, { useState, useRef } from 'react';
import { LayoutGroup, Reorder, motion } from 'motion/react';
import {
  Workflow,
  Play,
  ArrowUp,
  ArrowDown,
  GripVertical,
  RotateCcw,
  Plus,
  Trash2,
  Download,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Copy,
  SlidersHorizontal,
  Share2,
} from 'lucide-react';
import { SmartPipelineRecipe, PipelineStep, PipelineStepKind } from '../types/pipeline.ts';
import {
  DEFAULT_ADJUSTMENTS,
  FileTypeCategory,
  PresetSettings,
  QueueItem,
  TARGET_FORMAT_OPTIONS,
} from '../types/queue.ts';
import {
  loadSmartPipelines,
  saveSmartPipelines,
  compilePipelineToPreset,
  isPipelineCompatibleWithCategory,
  PIPELINE_STEP_CATALOG,
  createPipelineStepFromKind,
  summarizePipelineStepPatch,
} from '../lib/pipelineRecipes.ts';
import { encodePresetRecipeUrl } from '../lib/presets.ts';
import { STATOR_SPRING, useStatorReducedMotion } from '../lib/motion.ts';
import { playUiSound } from '../lib/uiSound.ts';
import {
  AccordionPanel,
  PrecisionSlider,
  ToggleSwitch,
  TwoStepConfirmButton,
} from './ui/Primitives.tsx';

export interface SmartPipelinesViewProps {
  queue: QueueItem[];
  onApplyPipelineToQueue: (
    recipe: SmartPipelineRecipe,
    compiledPreset: PresetSettings
  ) => void;
  onToast: (msg: string) => void;
  onShowUndoToast?: (message: string, onUndo: () => void, undoLabel?: string) => void;
}

const ALL_FORMATS = Array.from(
  new Set([
    ...TARGET_FORMAT_OPTIONS.image,
    ...TARGET_FORMAT_OPTIONS.video,
    ...TARGET_FORMAT_OPTIONS.audio,
  ])
);

export const SmartPipelinesView: React.FC<SmartPipelinesViewProps> = ({
  queue,
  onApplyPipelineToQueue,
  onToast,
  onShowUndoToast,
}) => {
  const reducedMotion = useStatorReducedMotion();
  const [pipelines, setPipelines] = useState<SmartPipelineRecipe[]>(() => loadSmartPipelines());
  const [activeId, setActiveId] = useState<string>(pipelines[0]?.id || '');
  const [expandedStepId, setExpandedStepId] = useState<string | null>(null);
  const [newStepKind, setNewStepKind] = useState<PipelineStepKind>('resize');
  const importRef = useRef<HTMLInputElement>(null);

  const activePipeline = pipelines.find((p) => p.id === activeId) || pipelines[0] || null;

  const persist = (next: SmartPipelineRecipe[]) => {
    setPipelines(next);
    saveSmartPipelines(next);
  };

  const updateActiveRecipe = (updater: (recipe: SmartPipelineRecipe) => SmartPipelineRecipe) => {
    if (!activePipeline) return;
    persist(pipelines.map((p) => (p.id === activePipeline.id ? updater(p) : p)));
  };

  const toggleStep = (stepId: string) => {
    updateActiveRecipe((p) => ({
      ...p,
      steps: p.steps.map((s) => (s.id === stepId ? { ...s, enabled: !s.enabled } : s)),
    }));
  };

  const moveStep = (idx: number, delta: -1 | 1) => {
    if (!activePipeline) return;
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= activePipeline.steps.length) return;
    playUiSound('tick');
    const nextSteps = [...activePipeline.steps];
    const [moved] = nextSteps.splice(idx, 1);
    nextSteps.splice(targetIdx, 0, moved);
    updateActiveRecipe((p) => ({ ...p, steps: nextSteps }));
  };

  const handleReorderSteps = (nextSteps: PipelineStep[]) => {
    updateActiveRecipe((p) => ({ ...p, steps: nextSteps }));
  };

  const handleResetPipeline = () => {
    if (!activePipeline) return;
    const prevRecipe = structuredClone(activePipeline);
    const resetSteps = activePipeline.steps.map((s) => ({ ...s, enabled: true }));
    updateActiveRecipe((p) => ({ ...p, steps: resetSteps }));
    setExpandedStepId(null);
    onShowUndoToast?.(`Reset steps for "${activePipeline.name}"`, () => {
      persist(pipelines.map((p) => (p.id === prevRecipe.id ? prevRecipe : p)));
    });
  };

  const updateStepPatch = (stepId: string, patchUpdate: Partial<PresetSettings>) => {
    updateActiveRecipe((p) => ({
      ...p,
      steps: p.steps.map((s) => {
        if (s.id !== stepId) return s;
        const nextPatch: Partial<PresetSettings> = {
          ...s.patch,
          ...patchUpdate,
        };
        return {
          ...s,
          patch: nextPatch,
          summary: summarizePipelineStepPatch(s.kind, nextPatch),
        };
      }),
    }));
  };

  const removeStep = (stepId: string) => {
    updateActiveRecipe((p) => ({
      ...p,
      steps: p.steps.filter((s) => s.id !== stepId),
    }));
    if (expandedStepId === stepId) setExpandedStepId(null);
  };

  const handleAddStep = () => {
    if (!activePipeline) return;
    playUiSound('click');
    const step = createPipelineStepFromKind(newStepKind);
    updateActiveRecipe((p) => ({
      ...p,
      steps: [...p.steps, step],
    }));
    setExpandedStepId(step.id);
    onToast(`Added "${step.label}" step`);
  };

  const handleDuplicateRecipe = (source: SmartPipelineRecipe) => {
    const id = `pipe-custom-${Date.now()}`;
    const copy: SmartPipelineRecipe = {
      ...structuredClone(source),
      id,
      name: `${source.name} (Copy)`,
      isBuiltIn: false,
      createdAt: Date.now(),
    };
    persist([copy, ...pipelines]);
    setActiveId(id);
    onToast(`Duplicated "${source.name}" for editing`);
  };

  const handleCreateCustom = () => {
    const id = `pipe-custom-${Date.now()}`;
    const newRecipe: SmartPipelineRecipe = {
      id,
      name: 'Custom Web Compression Recipe',
      category: 'batch',
      targetFormat: 'WEBP',
      description: 'Single-pass resize + strip metadata + balanced quality compression.',
      createdAt: Date.now(),
      isBuiltIn: false,
      steps: [
        createPipelineStepFromKind('resize'),
        createPipelineStepFromKind('compress-encode'),
      ],
    };
    persist([newRecipe, ...pipelines]);
    setActiveId(id);
    onToast('Created new Smart Pipeline');
  };

  const handleDeleteCustom = (id: string) => {
    const next = pipelines.filter((p) => p.id !== id);
    persist(next);
    if (activeId === id) setActiveId(next[0]?.id || '');
    onToast('Pipeline removed');
  };

  const handleExportRecipe = (recipe: SmartPipelineRecipe) => {
    const blob = new Blob([JSON.stringify(recipe, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${recipe.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.pipeline.json`;
    a.click();
    URL.revokeObjectURL(url);
    onToast('Exported pipeline JSON');
  };

  const handleCopyShareUrl = async (recipe: SmartPipelineRecipe) => {
    try {
      const compiled = compilePipelineToPreset(recipe);
      const shareUrl = encodePresetRecipeUrl({
        name: recipe.name,
        targetFormat: recipe.targetFormat,
        settings: compiled,
      });
      await navigator.clipboard.writeText(shareUrl);
      onToast('Copied shareable preset URL to clipboard');
    } catch {
      onToast('Could not copy share URL');
    }
  };

  const handleImportRecipe = async (file: File) => {
    try {
      const raw = JSON.parse(await file.text());
      if (!raw || typeof raw.name !== 'string' || !Array.isArray(raw.steps)) {
        onToast('Invalid pipeline JSON format.');
        return;
      }
      const imported: SmartPipelineRecipe = {
        ...raw,
        id: `pipe-${Date.now()}`,
        isBuiltIn: false,
        createdAt: Date.now(),
      };
      persist([imported, ...pipelines]);
      setActiveId(imported.id);
      onToast(`Imported pipeline "${imported.name}"`);
    } catch {
      onToast('Could not parse pipeline JSON.');
    }
  };

  const compatibleCount = activePipeline
    ? queue.filter((q) => isPipelineCompatibleWithCategory(activePipeline, q.typeCategory)).length
    : 0;

  const formatOptionsForRecipe = (cat: FileTypeCategory | 'batch') =>
    cat === 'batch' ? ALL_FORMATS : TARGET_FORMAT_OPTIONS[cat] || ALL_FORMATS;

  const renderStepEditor = (step: PipelineStep) => {
    const patch = step.patch || {};
    switch (step.kind) {
      case 'resize':
        return (
          <div className="grid grid-cols-2 gap-2 pt-2">
            <div>
              <label className="block text-[10px] font-mono text-[var(--stator-fg-subtle)] mb-1">
                Resolution Bound
              </label>
              <select
                value={patch.imageResize || patch.videoResolution || '1080p'}
                onChange={(e) =>
                  updateStepPatch(step.id, {
                    imageResize: e.target.value as any,
                    videoResolution: e.target.value as any,
                  })
                }
                className="w-full h-8 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
              >
                <option value="original">Original</option>
                <option value="4K">4K (2160p)</option>
                <option value="2K">2K (1440p)</option>
                <option value="1080p">1080p HD</option>
                <option value="720p">720p Web</option>
                <option value="480p">480p</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-mono text-[var(--stator-fg-subtle)] mb-1">
                Video FPS Cap
              </label>
              <select
                value={patch.fpsLimiter || 'original'}
                onChange={(e) => updateStepPatch(step.id, { fpsLimiter: e.target.value as any })}
                className="w-full h-8 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
              >
                <option value="original">Original FPS</option>
                <option value="60">60 fps</option>
                <option value="30">30 fps</option>
                <option value="24">24 fps</option>
              </select>
            </div>
          </div>
        );

      case 'crop-rotate':
        return (
          <div className="grid grid-cols-3 gap-2 pt-2">
            <div>
              <label className="block text-[10px] font-mono text-[var(--stator-fg-subtle)] mb-1">
                Aspect Ratio
              </label>
              <select
                value={patch.aspectCrop || 'original'}
                onChange={(e) => updateStepPatch(step.id, { aspectCrop: e.target.value as any })}
                className="w-full h-8 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
              >
                <option value="original">Original</option>
                <option value="16:9">16:9 Wide</option>
                <option value="9:16">9:16 Vertical</option>
                <option value="1:1">1:1 Square</option>
                <option value="4:5">4:5 Portrait</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-mono text-[var(--stator-fg-subtle)] mb-1">
                Rotation
              </label>
              <select
                value={String(patch.rotation || 0)}
                onChange={(e) =>
                  updateStepPatch(step.id, { rotation: Number(e.target.value) as any })
                }
                className="w-full h-8 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
              >
                <option value="0">0°</option>
                <option value="90">90° CW</option>
                <option value="180">180°</option>
                <option value="270">270° CCW</option>
              </select>
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2 h-8 text-xs text-[var(--stator-fg)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(patch.flipH)}
                  onChange={(e) => updateStepPatch(step.id, { flipH: e.target.checked })}
                />
                Flip Horizontal
              </label>
            </div>
          </div>
        );

      case 'tone-adjust': {
        const adj = { ...DEFAULT_ADJUSTMENTS, ...(patch.adjustments || {}) };
        return (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
            {(
              [
                { k: 'exposure', label: 'Exposure', min: -50, max: 50 },
                { k: 'contrast', label: 'Contrast', min: -50, max: 50 },
                { k: 'saturation', label: 'Saturation', min: -100, max: 100 },
                { k: 'sharpen', label: 'Sharpen', min: 0, max: 100 },
              ] as const
            ).map((f) => (
              <div key={f.k}>
                <label className="block text-[10px] font-mono text-[var(--stator-fg-subtle)] mb-1">
                  {f.label}: {adj[f.k]}
                </label>
                <PrecisionSlider
                  min={f.min}
                  max={f.max}
                  value={adj[f.k]}
                  defaultValueForReset={0}
                  onChange={(nextVal) =>
                    updateStepPatch(step.id, {
                      adjustments: { ...adj, [f.k]: nextVal },
                    })
                  }
                  className="w-full"
                />
              </div>
            ))}
          </div>
        );
      }

      case 'watermark': {
        const wm = patch.watermark || {
          enabled: true,
          mode: 'text' as const,
          text: '© Stator Studio',
          position: 'bottom-right' as const,
          opacity: 0.7,
        };
        return (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
            <input
              type="text"
              value={wm.text}
              onChange={(e) =>
                updateStepPatch(step.id, {
                  watermark: { ...wm, enabled: true, text: e.target.value },
                })
              }
              placeholder="Watermark text"
              className="h-8 px-2.5 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
            />
            <select
              value={wm.mode || 'text'}
              onChange={(e) =>
                updateStepPatch(step.id, {
                  watermark: { ...wm, enabled: true, mode: e.target.value as any },
                })
              }
              className="h-8 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
            >
              <option value="text">Corner Text</option>
              <option value="tiled">Diagonal Tiled</option>
            </select>
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono text-[var(--stator-fg-subtle)]">
                {Math.round((wm.opacity ?? 0.7) * 100)}%
              </span>
              <PrecisionSlider
                min={0.15}
                max={1}
                step={0.05}
                value={wm.opacity}
                defaultValueForReset={0.7}
                onChange={(nextVal) =>
                  updateStepPatch(step.id, {
                    watermark: { ...wm, opacity: nextVal },
                  })
                }
                className="flex-1"
              />
            </div>
          </div>
        );
      }

      case 'trim':
        return (
          <div className="grid grid-cols-2 gap-2 pt-2">
            <div>
              <label className="block text-[10px] font-mono text-[var(--stator-fg-subtle)] mb-1">
                Start (sec)
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={patch.trimStart ?? 0}
                onChange={(e) =>
                  updateStepPatch(step.id, { trimStart: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full h-8 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono text-[var(--stator-fg-subtle)] mb-1">
                End (sec)
              </label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={patch.trimEnd ?? 10}
                onChange={(e) =>
                  updateStepPatch(step.id, { trimEnd: Math.max(0.5, Number(e.target.value) || 10) })
                }
                className="w-full h-8 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
              />
            </div>
          </div>
        );

      case 'speed':
        return (
          <div className="pt-2">
            <select
              value={String(patch.playbackSpeed ?? 1)}
              onChange={(e) => updateStepPatch(step.id, { playbackSpeed: Number(e.target.value) })}
              className="h-8 px-2.5 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
            >
              <option value="0.5">0.5× Half Speed</option>
              <option value="0.75">0.75×</option>
              <option value="1">1.0× Normal</option>
              <option value="1.25">1.25×</option>
              <option value="1.5">1.5×</option>
              <option value="2">2.0× Double Speed</option>
            </select>
          </div>
        );

      case 'audio-cleanup':
        return (
          <div className="flex flex-wrap items-center gap-3 pt-2 text-xs text-[var(--stator-fg)]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(patch.noiseReduce)}
                onChange={(e) => updateStepPatch(step.id, { noiseReduce: e.target.checked })}
              />
              High-pass filter
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(patch.dynamicCompress)}
                onChange={(e) => updateStepPatch(step.id, { dynamicCompress: e.target.checked })}
              />
              Compressor
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(patch.removeSilence)}
                onChange={(e) => updateStepPatch(step.id, { removeSilence: e.target.checked })}
              />
              Remove silence
            </label>
            <select
              value={patch.eqPreset || 'flat'}
              onChange={(e) => updateStepPatch(step.id, { eqPreset: e.target.value as any })}
              className="h-7 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs"
            >
              <option value="flat">EQ: Flat</option>
              <option value="voice">EQ: Voice</option>
              <option value="bass">EQ: Bass</option>
              <option value="treble">EQ: Treble</option>
            </select>
          </div>
        );

      case 'audio-fade':
        return (
          <div className="grid grid-cols-2 gap-2 pt-2">
            <div>
              <label className="block text-[10px] font-mono text-[var(--stator-fg-subtle)] mb-1">
                Fade In (s)
              </label>
              <input
                type="number"
                min={0}
                max={15}
                step={0.5}
                value={patch.audioFadeInSec ?? 0}
                onChange={(e) =>
                  updateStepPatch(step.id, { audioFadeInSec: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full h-8 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono text-[var(--stator-fg-subtle)] mb-1">
                Fade Out (s)
              </label>
              <input
                type="number"
                min={0}
                max={15}
                step={0.5}
                value={patch.audioFadeOutSec ?? 0}
                onChange={(e) =>
                  updateStepPatch(step.id, { audioFadeOutSec: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-full h-8 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
              />
            </div>
          </div>
        );

      case 'compress-encode':
        return (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
            <div>
              <label className="block text-[10px] font-mono text-[var(--stator-fg-subtle)] mb-1">
                Image Quality ({patch.imageQuality ?? 84}%)
              </label>
              <PrecisionSlider
                min={20}
                max={100}
                value={patch.imageQuality ?? 84}
                defaultValueForReset={84}
                onChange={(nextVal) => updateStepPatch(step.id, { imageQuality: nextVal })}
                className="w-full"
              />
            </div>
            <div>
              <label className="block text-[10px] font-mono text-[var(--stator-fg-subtle)] mb-1">
                Video Quality
              </label>
              <select
                value={patch.videoBitrate || 'balanced'}
                onChange={(e) => updateStepPatch(step.id, { videoBitrate: e.target.value as any })}
                className="w-full h-8 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
              >
                <option value="high">High (CRF 18)</option>
                <option value="balanced">Balanced (CRF 23)</option>
                <option value="compact">Compact (CRF 28)</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-mono text-[var(--stator-fg-subtle)] mb-1">
                Audio Bitrate
              </label>
              <select
                value={patch.audioBitrate || '192k'}
                onChange={(e) => updateStepPatch(step.id, { audioBitrate: e.target.value as any })}
                className="w-full h-8 px-2 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
              >
                <option value="320k">320k</option>
                <option value="256k">256k</option>
                <option value="192k">192k</option>
                <option value="128k">128k</option>
                <option value="64k">64k</option>
              </select>
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-1.5 h-8 text-xs text-[var(--stator-fg)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(patch.stripMetadata)}
                  onChange={(e) => updateStepPatch(step.id, { stripMetadata: e.target.checked })}
                />
                Strip EXIF
              </label>
            </div>
          </div>
        );

      case 'normalize-lufs':
        return (
          <div className="pt-2 text-xs text-[var(--stator-fg-muted)]">
            Applies broadcast EBU R128 loudness leveling (<span className="font-mono">-16 LUFS</span>, true-peak <span className="font-mono">-1.5 dBTP</span>).
          </div>
        );
    }
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <input
        ref={importRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportRecipe(f);
          e.target.value = '';
        }}
      />

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-[var(--stator-border)]">
        <div>
          <p className="text-xs font-medium text-[var(--stator-fg-muted)] mb-1 inline-flex items-center gap-1.5">
            <Workflow className="w-3.5 h-3.5" />
            <span>Single-pass compiled recipes</span>
          </p>
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--stator-fg)]">
            Smart Pipelines
          </h2>
          <p className="text-xs sm:text-sm text-[var(--stator-fg-muted)] mt-1">
            Compose, customize, and share multi-step media recipes that compile into a single lossless-stage pass.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => importRef.current?.click()}
            className="h-9 px-3 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import JSON</span>
          </button>
          <button
            type="button"
            onClick={handleCreateCustom}
            className="h-9 px-3.5 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Pipeline</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left List */}
        <LayoutGroup id="stator-pipelines-rail">
        <div className="lg:col-span-4 rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] divide-y divide-[var(--stator-border)] overflow-hidden stator-surface-elevated">
          {pipelines.map((p) => {
            const isSelected = p.id === activePipeline?.id;
            return (
              <motion.button
                key={p.id}
                type="button"
                whileTap={reducedMotion ? undefined : { scale: 0.99 }}
                transition={STATOR_SPRING.tap}
                onClick={() => {
                  if (!isSelected) playUiSound('tick');
                  setActiveId(p.id);
                  setExpandedStepId(null);
                }}
                className={`relative w-full p-4 text-left transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[var(--stator-surface-2)]'
                    : 'hover:bg-[var(--stator-surface-2)]/60'
                }`}
              >
                {isSelected && (
                  <motion.span
                    layoutId="stator-pipeline-active-bar"
                    transition={STATOR_SPRING.snappy}
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--stator-cta-bg)]"
                  />
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--stator-fg)] truncate">
                    {p.name}
                  </span>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border)] text-[var(--stator-fg-muted)] shrink-0">
                    {p.category} → {p.targetFormat}
                  </span>
                </div>
                <p className="text-[11px] text-[var(--stator-fg-muted)] mt-1 line-clamp-2">
                  {p.description}
                </p>
              </motion.button>
            );
          })}
        </div>
        </LayoutGroup>

        {/* Right Visual Pipeline Builder */}
        {activePipeline && (
          <div className="lg:col-span-8 rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] overflow-hidden stator-surface-elevated">
            {/* Editable Recipe Metadata Header */}
            <div className="px-5 py-4 border-b border-[var(--stator-border)] space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex-1 min-w-[220px] space-y-2">
                  {activePipeline.isBuiltIn ? (
                    <>
                      <h3 className="text-base font-semibold text-[var(--stator-fg)]">
                        {activePipeline.name}
                      </h3>
                      <p className="text-xs text-[var(--stator-fg-muted)]">
                        {activePipeline.description}
                      </p>
                    </>
                  ) : (
                    <>
                      <input
                        type="text"
                        value={activePipeline.name}
                        onChange={(e) =>
                          updateActiveRecipe((p) => ({ ...p, name: e.target.value }))
                        }
                        aria-label="Pipeline name"
                        className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-sm font-semibold text-[var(--stator-fg)]"
                      />
                      <input
                        type="text"
                        value={activePipeline.description}
                        onChange={(e) =>
                          updateActiveRecipe((p) => ({ ...p, description: e.target.value }))
                        }
                        aria-label="Pipeline description"
                        placeholder="Short summary of what this pipeline automates"
                        className="w-full h-7 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg-muted)]"
                      />
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDuplicateRecipe(activePipeline)}
                    className="h-8 px-2.5 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{activePipeline.isBuiltIn ? 'Duplicate & Edit' : 'Duplicate'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyShareUrl(activePipeline)}
                    className="h-8 px-2.5 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Share URL</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportRecipe(activePipeline)}
                    className="h-8 px-2.5 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>JSON</span>
                  </button>
                  <TwoStepConfirmButton
                    defaultLabel="Reset Pipeline"
                    confirmLabel="Confirm Reset"
                    size="sm"
                    icon={<RotateCcw className="w-3.5 h-3.5" />}
                    onConfirm={handleResetPipeline}
                  />
                  {!activePipeline.isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => handleDeleteCustom(activePipeline.id)}
                      className="h-8 w-8 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-danger)] cursor-pointer"
                      aria-label="Delete pipeline"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[var(--stator-fg-subtle)]">Applies to:</span>
                  <select
                    disabled={Boolean(activePipeline.isBuiltIn)}
                    value={activePipeline.category}
                    onChange={(e) => {
                      const nextCat = e.target.value as FileTypeCategory | 'batch';
                      const validFormats = formatOptionsForRecipe(nextCat);
                      const nextFormat = validFormats.includes(activePipeline.targetFormat)
                        ? activePipeline.targetFormat
                        : validFormats[0];
                      updateActiveRecipe((p) => ({
                        ...p,
                        category: nextCat,
                        targetFormat: nextFormat,
                      }));
                    }}
                    className="h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] disabled:opacity-60"
                  >
                    <option value="batch">All Media (Batch)</option>
                    <option value="image">Image</option>
                    <option value="video">Video</option>
                    <option value="audio">Audio</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[var(--stator-fg-subtle)]">Target Format:</span>
                  <select
                    disabled={Boolean(activePipeline.isBuiltIn)}
                    value={activePipeline.targetFormat}
                    onChange={(e) =>
                      updateActiveRecipe((p) => ({ ...p, targetFormat: e.target.value }))
                    }
                    className="h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] disabled:opacity-60"
                  >
                    {formatOptionsForRecipe(activePipeline.category).map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {fmt}
                      </option>
                    ))}
                  </select>
                </div>

                <span className="font-mono text-[11px] text-[var(--stator-fg-subtle)] ml-auto">
                  {activePipeline.steps.filter((s) => s.enabled).length} active steps → 1 pass
                </span>
              </div>
            </div>

            {/* Pipeline Steps List with Inline Parameter Editor & Drag-to-Reorder */}
            <div>
              <Reorder.Group
                axis="y"
                values={activePipeline.steps}
                onReorder={handleReorderSteps}
                className="divide-y divide-[var(--stator-border)]"
              >
              {activePipeline.steps.map((step: PipelineStep, idx: number) => {
                const isExpanded = expandedStepId === step.id;
                return (
                  <Reorder.Item
                    key={step.id}
                    value={step}
                    dragListener={activePipeline.steps.length > 1 && !reducedMotion}
                    layout={reducedMotion ? undefined : 'position'}
                    transition={STATOR_SPRING.reorder}
                    className="px-5 py-3.5 space-y-2 bg-[var(--stator-surface)]"
                  >
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {activePipeline.steps.length > 1 && (
                          <span
                            aria-hidden="true"
                            title="Drag to reorder pipeline step"
                            className="text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] cursor-grab active:cursor-grabbing shrink-0"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                        )}
                        <span className="w-6 h-6 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border)] font-mono text-[11px] flex items-center justify-center text-[var(--stator-fg-muted)] shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <p
                            className={`text-xs font-semibold ${
                              step.enabled
                                ? 'text-[var(--stator-fg)]'
                                : 'text-[var(--stator-fg-subtle)] line-through'
                            }`}
                          >
                            {step.label}
                          </p>
                          <p className="text-[11px] font-mono text-[var(--stator-fg-subtle)]">
                            {step.summary}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!activePipeline.isBuiltIn && (
                          <button
                            type="button"
                            aria-expanded={isExpanded}
                            onClick={() => {
                              playUiSound('tick');
                              setExpandedStepId(isExpanded ? null : step.id);
                            }}
                            className={`h-7 px-2 rounded border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              isExpanded
                                ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-transparent'
                                : 'bg-[var(--stator-surface-2)] border-[var(--stator-border-control)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                            }`}
                          >
                            <SlidersHorizontal className="w-3 h-3" />
                            <span>Configure</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveStep(idx, -1)}
                          aria-label="Move step up"
                          className="p-1.5 rounded text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === activePipeline.steps.length - 1}
                          onClick={() => moveStep(idx, 1)}
                          aria-label="Move step down"
                          className="p-1.5 rounded text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] disabled:opacity-30 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <ToggleSwitch
                          checked={step.enabled}
                          onChange={() => toggleStep(step.id)}
                          ariaLabel={`Toggle ${step.label}`}
                        />
                        {!activePipeline.isBuiltIn && (
                          <button
                            type="button"
                            onClick={() => {
                              playUiSound('tick');
                              removeStep(step.id);
                            }}
                            aria-label={`Remove ${step.label}`}
                            className="p-1.5 rounded text-[var(--stator-fg-subtle)] hover:text-[var(--stator-danger)] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <AccordionPanel open={isExpanded && !activePipeline.isBuiltIn}>
                      <div className="ml-9 mt-1 p-3 rounded-lg bg-[var(--stator-surface-2)]/60 border border-[var(--stator-border)]">
                        {renderStepEditor(step)}
                      </div>
                    </AccordionPanel>
                  </Reorder.Item>
                );
              })}
              </Reorder.Group>

              {/* Add Step Row for custom pipelines */}
              {!activePipeline.isBuiltIn && (
                <div className="px-5 py-3 bg-[var(--stator-surface-2)]/25 flex flex-wrap items-center gap-2">
                  <select
                    value={newStepKind}
                    onChange={(e) => setNewStepKind(e.target.value as PipelineStepKind)}
                    aria-label="Choose step type to add"
                    className="h-8 px-2.5 rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                  >
                    {PIPELINE_STEP_CATALOG.map((tpl) => (
                      <option key={tpl.kind} value={tpl.kind}>
                        {tpl.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddStep}
                    className="h-8 px-3 rounded-md bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Step</span>
                  </button>
                </div>
              )}
            </div>

            <div className="px-5 py-4 border-t border-[var(--stator-border)] bg-[var(--stator-surface-2)]/40 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs flex items-center gap-2">
                {queue.length === 0 ? (
                  <span className="text-[var(--stator-fg-muted)]">
                    Stage files in Studio first to run this pipeline.
                  </span>
                ) : compatibleCount > 0 ? (
                  <span className="text-[var(--stator-success)] inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Ready for {compatibleCount} compatible file{compatibleCount === 1 ? '' : 's'} in Studio
                  </span>
                ) : (
                  <span className="text-[var(--stator-warning)] inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    No {activePipeline.category} files currently staged in Studio
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={compatibleCount === 0}
                onClick={() => {
                  playUiSound('click');
                  const compiled = compilePipelineToPreset(activePipeline);
                  onApplyPipelineToQueue(activePipeline, compiled);
                }}
                className="h-9 px-4 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] disabled:opacity-45 text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-all duration-150 active:scale-[0.985] stator-surface-elevated"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Apply &amp; Stage in Studio</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
