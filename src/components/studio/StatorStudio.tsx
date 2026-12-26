import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LayoutGroup, Reorder, motion } from 'motion/react';
import {
  Plus,
  Trash2,
  FolderOpen,
  PanelLeft,
  PanelRight,
  Scissors,
  Grid,
  Combine,
  AlertTriangle,
  CheckSquare,
  Square,
  Play,
  Pause,
  Zap,
  History,
  ArrowUp,
  ArrowDown,
  GripVertical,
  SplitSquareHorizontal,
  Image as ImageIcon,
  Video as VideoIcon,
  Music,
  Minimize2,
  FileText,
  X,
  RotateCcw,
  ArrowUpRight,
  ChevronDown,
  Keyboard,
  LayoutGrid,
  List,
  Tag,
  Undo2,
  Redo2,
  SlidersHorizontal,
  Loader2,
  Check,
} from 'lucide-react';
import { useDialogFocusTrap } from '../../hooks/useDialogFocusTrap.ts';
import {
  CompressionGoal,
  DEFAULT_MEDIA_EFFECTS,
  DEFAULT_PRESET_SETTINGS,
  FileTypeCategory,
  PresetSettings,
  QueueItem,
  TARGET_FORMAT_OPTIONS,
  formatFileSize,
} from '../../types/queue.ts';
import { ProjectRecord } from '../../types/project.ts';
import { NavToolId } from '../../types/settings.ts';
import { STATOR_SPRING, STATOR_TRANSITION, useStatorReducedMotion } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { applyCompressionGoalToPreset } from '../../utils/compressionEngine.ts';
import { ffmpegManager } from '../../utils/ffmpegManager.ts';
import { generateIconPackZip, generateSpriteSheet } from '../../utils/converter.ts';
import { buildEffectsCssFilter } from '../../utils/pixelEffects.ts';
import { hasActiveWatermark } from '../../utils/watermarkRenderer.ts';
import { GifStudioTabId } from '../gif-studio/types.ts';
import { BeforeAfterSlider } from '../inspector/BeforeAfterSlider.tsx';
import {
  AccordionPanel,
  AnimatedCheckmark,
  AnimatedNumber,
  MorphIcon,
  ProgressBar,
  SegmentedControl,
} from '../ui/Primitives.tsx';
import { TabPanelTransition } from '../ui/MotionPrimitives.tsx';
import { CanvasHudFeedback, CropOverlayCanvas } from './CropOverlayCanvas.tsx';
import { AudioWaveformBar } from './AudioWaveformBar.tsx';
import { StudioInspector } from './StudioInspector.tsx';
import { VideoTrimTimeline } from './VideoTrimTimeline.tsx';
const ImagesToPdfModal = lazy(() =>
  import('./ImagesToPdfModal.tsx').then((m) => ({ default: m.ImagesToPdfModal }))
);
import { BatchContactSheet } from './BatchContactSheet.tsx';
import { BatchRenamePanel } from './BatchRenamePanel.tsx';
import { BatchRenameRule, DEFAULT_BATCH_RENAME_RULE } from '../../utils/batchRename.ts';
import {
  InspectorTabId,
  buildPresetSignature,
  extractActiveEdits,
} from '../../lib/studioFeedback.ts';
import type { LandingLaunchTarget } from '../landing/landingData.ts';

import { DroppedMediaFile, extractFilesFromDataTransfer } from '../../utils/folderDrop.ts';
import {
  AgentHandoffPayload,
  completeAgentHandoff,
  isDesktopRuntime,
  openAgentHandoffFile,
} from '../../lib/runtimeAdapter.ts';

export interface StatorStudioProps {
  activeTool: NavToolId;
  project: ProjectRecord | null;
  queue: QueueItem[];
  activeItemId: string | null;
  onSelectActiveItem: (id: string) => void;
  onFilesDropped: (files: Array<File | DroppedMediaFile>) => void;
  onAddFilesClick: () => void;
  onLoadSamples: () => void;
  onRemoveItem: (id: string) => void;
  onReorderItem: (id: string, dir: 'up' | 'down') => void;
  onReorderQueue?: (nextQueue: QueueItem[]) => void;
  onUpdateTargetFormat: (id: string, fmt: string) => void;
  onBatchUpdateFormat: (category: FileTypeCategory, fmt: string) => void;
  onUpdatePresetSettings: (id: string, settings: PresetSettings, label?: string) => void;
  onPreviewPresetSettings?: (id: string, settings: PresetSettings) => void;
  onCommitPresetGesture?: (id: string, settings: PresetSettings, label?: string) => void;
  onApplyPresetToCategory?: (sourceItemId: string) => void;
  onStartConversion: (id: string) => void;
  onCancelConversion: (id: string) => void;
  onConvertAll: () => void;
  onTogglePause: () => void;
  isPaused: boolean;
  onReconnectFile: (id: string, file: File) => void;
  onSplitClip: (id: string, splitSec: number) => void;
  onMergeClips: (ids: string[], mode: 'video' | 'audio', targetFormat: string) => void;
  onReplaceVideoAudio: (id: string, audioFile: File) => void;
  onRestoreSnapshot: (snapshotId: string) => void;
  leftWidth: number;
  rightWidth: number;
  onResizeLeft: (w: number) => void;
  onResizeRight: (w: number) => void;
  showCheckerboardDefault: boolean;
  wasmLoadProgress: string | null;
  exportedSignatures?: Record<string, string>;
  externalHudEvent?: CanvasHudFeedback | null;
  onOpenInGifStudio?: (tab: GifStudioTabId) => void;
  onSendToLab?: (target: LandingLaunchTarget, label: string) => void;
  onOpenShortcuts?: () => void;
  batchRenameRule?: BatchRenameRule;
  onChangeBatchRenameRule?: (rule: BatchRenameRule) => void;
  onApplyBatchRename?: (rule: BatchRenameRule) => void;
  onBulkSetFormatForItems?: (ids: string[], fmt: string) => void;
  onApplyPresetToSelectedItems?: (sourceItemId: string, targetIds: string[]) => void;
  onConvertSelected?: (ids: string[]) => void;
  onRemoveSelected?: (ids: string[]) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  undoLabel?: string;
  redoLabel?: string;
  onUndo?: () => void;
  onRedo?: () => void;
  onToast: (msg: string) => void;
  onShowUndoToast?: (message: string, onUndo: () => void, undoLabel?: string) => void;
}

export const StatorStudio: React.FC<StatorStudioProps> = ({
  activeTool,
  project,
  queue,
  activeItemId,
  onSelectActiveItem,
  onFilesDropped,
  onAddFilesClick,
  onLoadSamples,
  onRemoveItem,
  onReorderItem,
  onReorderQueue,
  onUpdateTargetFormat,
  onBatchUpdateFormat,
  onUpdatePresetSettings,
  onPreviewPresetSettings,
  onCommitPresetGesture,
  onApplyPresetToCategory,
  onStartConversion,
  onCancelConversion,
  onConvertAll,
  onTogglePause,
  isPaused,
  onReconnectFile,
  onSplitClip,
  onMergeClips,
  onReplaceVideoAudio,
  onRestoreSnapshot,
  leftWidth,
  rightWidth,
  onResizeLeft,
  onResizeRight,
  showCheckerboardDefault,
  wasmLoadProgress,
  exportedSignatures = {},
  externalHudEvent,
  onOpenInGifStudio,
  onSendToLab,
  onOpenShortcuts,
  batchRenameRule,
  onChangeBatchRenameRule,
  onApplyBatchRename,
  onBulkSetFormatForItems,
  onApplyPresetToSelectedItems,
  onConvertSelected,
  onRemoveSelected,
  canUndo = false,
  canRedo = false,
  undoLabel,
  redoLabel,
  onUndo,
  onRedo,
  onToast,
  onShowUndoToast,
}) => {
  const reducedMotion = useStatorReducedMotion();
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [mobileBinOpen, setMobileBinOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const mobileBinDialogRef = useRef<HTMLDivElement>(null);
  const mobileInspectorDialogRef = useRef<HTMLDivElement>(null);
  const [showCheckerboard, setShowCheckerboard] = useState(showCheckerboardDefault);
  const [compareMode, setCompareMode] = useState<'edit' | 'split'>('split');
  const [inspectorTab, setInspectorTab] = useState<InspectorTabId>('output');
  const [hudFeedback, setHudFeedback] = useState<CanvasHudFeedback | null>(null);
  const hudTimerRef = useRef<number | null>(null);
  const [sendToMenuOpen, setSendToMenuOpen] = useState(false);
  const sendToMenuRef = useRef<HTMLDivElement>(null);
  const [activeHandoff, setActiveHandoff] = useState<AgentHandoffPayload | null>(null);
  const [handoffReturning, setHandoffReturning] = useState(false);
  const desktopMode = isDesktopRuntime();

  const handleLoadDesktopHandoff = async () => {
    try {
      const payload = await openAgentHandoffFile();
      if (!payload) return;
      setActiveHandoff(payload);
      if (payload.imageBytes && payload.imageBytes.length > 0) {
        const name = payload.pending.imagePath.split(/[\\/]/).pop() || 'handoff.png';
        const ext = name.split('.').pop()?.toLowerCase() || 'png';
        const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
        const file = new File([new Uint8Array(payload.imageBytes)], name, { type: mime });
        onFilesDropped([file]);
      }
      onToast(`Loaded agent handoff: ${payload.pending.instruction}`);
    } catch (err: any) {
      onToast(err?.message || 'Could not load .stator/handoff folder.');
    }
  };

  const handleReturnToAgent = async () => {
    if (!activeHandoff) return;
    setHandoffReturning(true);
    try {
      const sourceBlob = activeItem?.outputBlob || activeItem?.file;
      const outputFilename = activeItem?.outputName || activeItem?.name || undefined;
      const outputBytes = sourceBlob ? new Uint8Array(await sourceBlob.arrayBuffer()) : undefined;
      await completeAgentHandoff({
        handoffDir: activeHandoff.handoffDir,
        id: activeHandoff.pending.id,
        note: `Completed in Stator Desktop Studio (${activeHandoff.pending.mode})`,
        outputFilename,
        outputBytes,
      });
      setActiveHandoff(null);
      playUiSound('success');
      onToast('Returned refined asset to agent handoff folder.');
    } catch (err: any) {
      onToast(err?.message || 'Failed writing result.json to handoff folder.');
    } finally {
      setHandoffReturning(false);
    }
  };
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [batchViewMode, setBatchViewMode] = useState<'contact-sheet' | 'table'>(() =>
    activeTool === 'batch' ? 'contact-sheet' : 'table'
  );
  const [showRenamePanel, setShowRenamePanel] = useState(false);
  const [localRenameRule, setLocalRenameRule] = useState<BatchRenameRule>(DEFAULT_BATCH_RENAME_RULE);
  const [mediaCurrentSec, setMediaCurrentSec] = useState(0);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [showSnapshots, setShowSnapshots] = useState(false);
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [eyedropperActive, setEyedropperActive] = useState(false);

  useDialogFocusTrap({
    isOpen: mobileBinOpen,
    containerRef: mobileBinDialogRef,
    onClose: () => setMobileBinOpen(false),
    disabled: showPdfModal,
  });

  useDialogFocusTrap({
    isOpen: mobileInspectorOpen,
    containerRef: mobileInspectorDialogRef,
    onClose: () => setMobileInspectorOpen(false),
    disabled: showPdfModal,
  });

  const effectiveRenameRule = batchRenameRule || localRenameRule;
  const handleRenameRuleChange = onChangeBatchRenameRule || setLocalRenameRule;

  useEffect(() => {
    if (activeTool === 'batch') {
      setBatchViewMode('contact-sheet');
    }
  }, [activeTool]);

  const triggerHud = React.useCallback((label: string, detail?: string) => {
    if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    setHudFeedback({ key: Date.now() + Math.random(), label, detail });
    hudTimerRef.current = window.setTimeout(() => {
      setHudFeedback(null);
    }, 1850);
  }, []);

  useEffect(() => {
    if (!externalHudEvent) return;
    triggerHud(externalHudEvent.label, externalHudEvent.detail);
  }, [externalHudEvent, triggerHud]);

  useEffect(() => {
    return () => {
      if (hudTimerRef.current) window.clearTimeout(hudTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!sendToMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (sendToMenuRef.current && !sendToMenuRef.current.contains(e.target as Node)) {
        setSendToMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [sendToMenuOpen]);

  useEffect(() => {
    setShowCheckerboard(showCheckerboardDefault);
  }, [showCheckerboardDefault]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);

  const activeItem = useMemo(
    () => queue.find((q) => q.id === activeItemId) || queue[0] || null,
    [queue, activeItemId]
  );

  // Create safe item-scoped ObjectURLs for active video/audio files so a newly selected
  // item never mounts <video>/<audio> with the previous item's about-to-be-revoked blob URL.
  const [mediaObjectState, setMediaObjectState] = useState<{
    itemId: string;
    file: File;
    url: string;
  } | null>(null);

  const mediaObjectUrl =
    activeItem?.file &&
    (activeItem.typeCategory === 'video' || activeItem.typeCategory === 'audio') &&
    mediaObjectState &&
    mediaObjectState.itemId === activeItem.id &&
    mediaObjectState.file === activeItem.file
      ? mediaObjectState.url
      : null;

  useEffect(() => {
    setMediaCurrentSec(0);
    setVideoPlaying(false);
    if (
      !activeItem?.file ||
      (activeItem.typeCategory !== 'video' && activeItem.typeCategory !== 'audio')
    ) {
      setMediaObjectState(null);
      return;
    }
    const url = URL.createObjectURL(activeItem.file);
    setMediaObjectState({ itemId: activeItem.id, file: activeItem.file, url });
    return () => {
      if (videoRef.current && videoRef.current.src === url) {
        try {
          videoRef.current.pause();
          videoRef.current.removeAttribute('src');
          videoRef.current.load();
        } catch {}
      }
      if (audioRef.current && audioRef.current.src === url) {
        try {
          audioRef.current.pause();
          audioRef.current.removeAttribute('src');
          audioRef.current.load();
        } catch {}
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 100);
    };
  }, [activeItem?.id, activeItem?.file, activeItem?.typeCategory]);

  // Switch back to split compare automatically when a newly converted image finishes
  useEffect(() => {
    if (activeItem?.typeCategory === 'image' && activeItem.status === 'completed' && activeItem.outputUrl) {
      setCompareMode('split');
    } else {
      setCompareMode('edit');
    }
  }, [activeItem?.id, activeItem?.status, activeItem?.outputUrl, activeItem?.typeCategory]);

  const activePreset = activeItem?.presetSettings || DEFAULT_PRESET_SETTINGS;

  // Sync HTML5 video playbackRate with active preset playbackSpeed
  useEffect(() => {
    setEyedropperActive(false);
  }, [activeItem?.id]);

  useEffect(() => {
    if (videoRef.current && activeItem?.typeCategory === 'video') {
      const rate = Math.max(0.25, Math.min(4, activePreset.playbackSpeed || 1));
      if (Math.abs(videoRef.current.playbackRate - rate) > 0.01) {
        videoRef.current.playbackRate = rate;
      }
    }
  }, [activePreset.playbackSpeed, activeItem?.id, activeItem?.typeCategory]);

  // Scoped video editor hotkeys (Space, J/K/L, I/O, S) when no text input is focused
  useEffect(() => {
    if (activeItem?.typeCategory !== 'video' || !mediaObjectUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const vid = videoRef.current;
      if (!vid) return;

      const key = e.key.toLowerCase();
      if (key === ' ' || key === 'k') {
        e.preventDefault();
        if (vid.paused) void vid.play();
        else vid.pause();
      } else if (key === 'j') {
        e.preventDefault();
        const nextSec = Math.max(0, vid.currentTime - 2);
        vid.currentTime = nextSec;
        triggerHud('Seek -2s', `${nextSec.toFixed(1)}s`);
      } else if (key === 'l') {
        e.preventDefault();
        const nextSec = Math.min(vid.duration || activeItem.durationSeconds || 0, vid.currentTime + 2);
        vid.currentTime = nextSec;
        triggerHud('Seek +2s', `${nextSec.toFixed(1)}s`);
      } else if (key === 'i') {
        e.preventDefault();
        const cur = Number(vid.currentTime.toFixed(2));
        const end = activePreset.trimEnd || activeItem.durationSeconds || cur + 1;
        const clampedStart = Math.min(cur, Math.max(0, end - 0.2));
        onUpdatePresetSettings(
          activeItem.id,
          { ...activePreset, trimStart: clampedStart },
          'Set In trim (I)'
        );
        triggerHud('Trim In (I)', `${clampedStart.toFixed(2)}s`);
      } else if (key === 'o') {
        e.preventDefault();
        const cur = Number(vid.currentTime.toFixed(2));
        const start = activePreset.trimStart || 0;
        const clampedEnd = Math.max(cur, start + 0.2);
        onUpdatePresetSettings(
          activeItem.id,
          { ...activePreset, trimEnd: clampedEnd },
          'Set Out trim (O)'
        );
        triggerHud('Trim Out (O)', `${clampedEnd.toFixed(2)}s`);
      } else if (key === 's') {
        e.preventDefault();
        onSplitClip(activeItem.id, vid.currentTime);
        triggerHud('Split Clip (S)', `${vid.currentTime.toFixed(2)}s`);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeItem, activePreset, mediaObjectUrl, onUpdatePresetSettings, onSplitClip, triggerHud]);

  // Compute active subtitle cue matching video playhead
  const activeSubtitleCue = useMemo(() => {
    if (!activePreset.subtitleCues?.length) return null;
    return (
      activePreset.subtitleCues.find(
        (c) => mediaCurrentSec >= c.startSec && mediaCurrentSec <= c.endSec
      ) || null
    );
  }, [activePreset.subtitleCues, mediaCurrentSec]);

  const queuedImageItems = useMemo(
    () => queue.filter((i) => i.typeCategory === 'image' && i.file),
    [queue]
  );

  const handleDragResizeLeft = (e: React.PointerEvent<HTMLDivElement>) => {
    if (leftCollapsed) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = leftWidth;
    const onMove = (ev: PointerEvent) =>
      onResizeLeft(Math.min(340, Math.max(220, startW + (ev.clientX - startX))));
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleDragResizeRight = (e: React.PointerEvent<HTMLDivElement>) => {
    if (rightCollapsed) return;
    e.preventDefault();
    const startX = e.clientX;
    const startW = rightWidth;
    const onMove = (ev: PointerEvent) =>
      onResizeRight(Math.min(400, Math.max(280, startW - (ev.clientX - startX))));
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const selectedItems = queue.filter((i) => selectedIds.includes(i.id) && i.file);
  const canMergeSelected =
    selectedItems.length >= 2 &&
    (selectedItems.every((i) => i.typeCategory === 'video') ||
      selectedItems.every((i) => i.typeCategory === 'audio'));
  const canSpriteSheet =
    selectedItems.length >= 2 && selectedItems.every((i) => i.typeCategory === 'image');

  const [busyToolAction, setBusyToolAction] = useState<'sprite' | 'icon-pack' | 'extract-frame' | null>(null);
  const [doneToolAction, setDoneToolAction] = useState<'sprite' | 'icon-pack' | 'extract-frame' | null>(null);
  const [bulkFeedback, setBulkFeedback] = useState<{ note: string; category: FileTypeCategory } | null>(null);
  const doneToolTimerRef = useRef<number | null>(null);
  const bulkTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (doneToolTimerRef.current) window.clearTimeout(doneToolTimerRef.current);
      if (bulkTimerRef.current) window.clearTimeout(bulkTimerRef.current);
    };
  }, []);

  const flashToolDone = (action: 'sprite' | 'icon-pack' | 'extract-frame') => {
    setDoneToolAction(action);
    if (doneToolTimerRef.current) window.clearTimeout(doneToolTimerRef.current);
    doneToolTimerRef.current = window.setTimeout(() => setDoneToolAction(null), 1300);
  };

  const triggerBulkFormatUpdate = (category: FileTypeCategory, fmt: string) => {
    onBatchUpdateFormat(category, fmt);
    const affectedCount = queue.filter((i) => i.typeCategory === category).length;
    const noun = category === 'audio' ? 'audio' : affectedCount === 1 ? category : `${category}s`;
    setBulkFeedback({ note: `Updated ${affectedCount} ${noun} → ${fmt}`, category });
    if (bulkTimerRef.current) window.clearTimeout(bulkTimerRef.current);
    bulkTimerRef.current = window.setTimeout(() => setBulkFeedback(null), 2500);
  };

  const handleCreateSpriteSheet = async () => {
    if (busyToolAction) return;
    setBusyToolAction('sprite');
    try {
      const files = selectedItems.map((i) => i.file!).filter(Boolean);
      const sheet = await generateSpriteSheet(files, Math.min(4, files.length), 256, 8);
      const a = document.createElement('a');
      a.href = sheet.url;
      a.download = sheet.filename;
      a.click();
      URL.revokeObjectURL(sheet.url);
      flashToolDone('sprite');
      onToast(`Generated ${sheet.width}×${sheet.height} sprite sheet PNG`);
    } catch (err: any) {
      onToast(err?.message || 'Failed to generate sprite sheet');
    } finally {
      setBusyToolAction(null);
    }
  };

  const handleGenerateIconPack = async (item: QueueItem) => {
    if (!item.file || busyToolAction) return;
    setBusyToolAction('icon-pack');
    try {
      const pack = await generateIconPackZip(item.file);
      const a = document.createElement('a');
      a.href = pack.url;
      a.download = pack.filename;
      a.click();
      URL.revokeObjectURL(pack.url);
      flashToolDone('icon-pack');
      onToast(`Downloaded ${pack.filename}`);
    } catch (err: any) {
      onToast(err?.message || 'Failed to build Icon Pack ZIP');
    } finally {
      setBusyToolAction(null);
    }
  };

  const handleExtractFrame = async (item: QueueItem) => {
    if (!item.file || busyToolAction) return;
    setBusyToolAction('extract-frame');
    try {
      onToast('Capturing PNG frame locally…');
      const res = await ffmpegManager.extractVideoFramePng(item.file, mediaCurrentSec);
      onFilesDropped([res.file]);
      flashToolDone('extract-frame');
      onToast(`Captured frame ${res.file.name} into studio`);
    } catch (err: any) {
      onToast(err?.message || 'Frame capture failed');
    } finally {
      setBusyToolAction(null);
    }
  };

  const readyCount = queue.filter((i) => (i.status === 'ready' || i.status === 'error') && !i.needsReconnect).length;
  const convertingCount = queue.filter((i) => i.status === 'converting').length;
  const completedCount = queue.filter((i) => i.status === 'completed').length;
  const aggregateBatchPercent = useMemo(() => {
    if (queue.length === 0) return 0;
    const sum = queue.reduce((acc, item) => {
      if (item.status === 'completed') return acc + 100;
      if (item.status === 'converting') return acc + (item.progress || 0);
      return acc;
    }, 0);
    return Math.round(sum / queue.length);
  }, [queue]);
  const showBatchTable = activeTool === 'batch' || queue.length > 1;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        const rel = e.relatedTarget as Node | null;
        if (rel && e.currentTarget.contains(rel)) return;
        setIsDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        void extractFilesFromDataTransfer(e.dataTransfer).then((dropped) => {
          if (dropped.length > 0) {
            playUiSound('click');
            onFilesDropped(dropped);
          }
        });
      }}
      className="flex-1 min-h-0 flex flex-col lg:flex-row w-full lg:overflow-hidden relative"
    >
      <h1 className="sr-only">{project?.name || 'Stator Studio'}</h1>
      <AnimatePresence>
        {isDragOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={STATOR_TRANSITION.micro}
            className="absolute inset-0 z-40 bg-[var(--stator-bg)]/70 backdrop-blur-[4px] border-2 border-dashed border-[var(--stator-cta-bg)] pointer-events-none flex items-center justify-center p-6"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 4 }}
              transition={STATOR_SPRING.editorial}
              className="px-6 py-4 rounded-2xl bg-[var(--stator-surface)] border border-[var(--stator-border-strong)] stator-modal-sheet text-center space-y-1"
            >
              <p className="text-sm font-semibold text-[var(--stator-fg)]">
                Drop files into {project?.name || 'Stator Studio'}
              </p>
              <p className="text-xs text-[var(--stator-fg-muted)]">
                Staged locally in your Media Bin with zero uploads
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* LEFT ASSET & TOOL RAIL */}
      <AnimatePresence initial={false}>
      {!leftCollapsed && (
        <motion.aside
          key="stator-left-bin"
          initial={{ width: 0, opacity: 0, x: -16 }}
          animate={{ width: leftWidth, opacity: 1, x: 0 }}
          exit={{ width: 0, opacity: 0, x: -16 }}
          transition={{ duration: 0.21, ease: [0.22, 1, 0.36, 1] }}
          className="hidden xl:flex flex-col shrink-0 bg-[var(--stator-surface)] border-r border-[var(--stator-border)] relative overflow-hidden"
        >
          <div className="px-3.5 py-2.5 border-b border-[var(--stator-border)] flex items-center justify-between">
            <span className="text-xs font-medium text-[var(--stator-fg-muted)]">
              Media Bin ({queue.length})
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onAddFilesClick}
                title="Add media files"
                aria-label="Add media files"
                className="p-1 rounded hover:bg-[var(--stator-surface-2)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer transition-all active:scale-[0.95]"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setLeftCollapsed(true)}
                title="Collapse Media Bin"
                aria-label="Collapse Media Bin"
                className="p-1 rounded hover:bg-[var(--stator-surface-2)] text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] cursor-pointer"
              >
                <PanelLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {queue.length === 0 ? (
              <div className="py-10 px-3 text-center space-y-2.5">
                <p className="text-xs text-[var(--stator-fg-muted)]">
                  Drop media here or add files to begin editing.
                </p>
                <button
                  type="button"
                  onClick={onAddFilesClick}
                  className="w-full h-8 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium cursor-pointer transition-colors"
                >
                  Choose Files
                </button>
                <button
                  type="button"
                  onClick={onLoadSamples}
                  className="w-full h-8 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FolderOpen className="w-3 h-3 text-[var(--stator-fg)]" />
                  <span>Load Samples</span>
                </button>
              </div>
            ) : (
              <LayoutGroup id="stator-media-bin">
              <AnimatePresence initial={false}>
                {queue.map((item) => {
                  const isSelected = selectedIds.includes(item.id);
                  const isActive = activeItem?.id === item.id;
                  return (
                    <motion.div
                      key={item.id}
                      layout={reducedMotion ? false : 'position'}
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, height: 0, overflow: 'hidden' }}
                      transition={reducedMotion ? STATOR_TRANSITION.micro : STATOR_SPRING.reorder}
                      className={`group relative rounded-lg p-2 border transition-colors ${
                        isActive
                          ? 'border-transparent'
                          : 'bg-transparent border-transparent hover:bg-[var(--stator-surface-2)]/70'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="stator-media-bin-active"
                          transition={STATOR_SPRING.snappy}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] stator-surface-elevated"
                        />
                      )}
                      <div className="relative z-10 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            playUiSound('tick');
                            toggleSelectId(item.id);
                          }}
                          aria-label={`Select ${item.name}`}
                          className="text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] cursor-pointer shrink-0"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
                          ) : (
                            <Square className="w-3.5 h-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (!isActive) playUiSound('tick');
                            onSelectActiveItem(item.id);
                          }}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded bg-[var(--stator-surface)] border border-[var(--stator-border)] overflow-hidden flex items-center justify-center shrink-0">
                            {item.previewUrl ? (
                              <img src={item.previewUrl} alt="" className="w-full h-full object-cover" />
                            ) : item.typeCategory === 'video' ? (
                              <VideoIcon className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
                            ) : item.typeCategory === 'audio' ? (
                              <Music className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              <p className="text-xs font-medium text-[var(--stator-fg)] truncate">
                                {item.name}
                              </p>
                              {item.status === 'completed' && (
                                <AnimatedCheckmark className="w-3 h-3 text-[var(--stator-success)] shrink-0" />
                              )}
                            </div>
                            <p className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-subtle)] truncate">
                              {item.needsReconnect ? (
                                <span className="text-[var(--stator-warning)]">Reconnect</span>
                              ) : item.status === 'converting' ? (
                                <span>Encoding · {item.progress}%</span>
                              ) : (
                                <>
                                  {item.formatBadge} → {item.targetFormat}
                                </>
                              )}
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            playUiSound('tick');
                            onRemoveItem(item.id);
                          }}
                          aria-label={`Remove ${item.name}`}
                          className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 stator-touch-visible p-1 rounded text-[var(--stator-fg-subtle)] hover:text-[var(--stator-danger)] transition-opacity cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {item.status === 'converting' && (
                        <div className="relative z-10 mt-1.5">
                          <ProgressBar percent={item.progress} active heightClass="h-1" />
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </AnimatePresence>
              </LayoutGroup>
            )}
          </div>

          {/* Multi-select contextual actions (Merge / Sprite Sheet / Images to PDF) */}
          {(canMergeSelected || canSpriteSheet || queuedImageItems.length >= 1 || (project?.snapshots.length || 0) > 0) && (
            <div className="p-2.5 border-t border-[var(--stator-border)] space-y-1.5">
              {canMergeSelected && (
                <button
                  type="button"
                  onClick={() => {
                    const mode = selectedItems[0].typeCategory === 'audio' ? 'audio' : 'video';
                    onMergeClips(
                      selectedItems.map((i) => i.id),
                      mode,
                      mode === 'audio' ? 'MP3' : 'MP4'
                    );
                  }}
                  className="w-full h-8 px-2.5 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Combine className="w-3.5 h-3.5" />
                  <span>Merge {selectedItems.length} Clips</span>
                </button>
              )}
              {canSpriteSheet && (
                <button
                  type="button"
                  disabled={busyToolAction === 'sprite'}
                  onClick={handleCreateSpriteSheet}
                  className="w-full h-8 px-2.5 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] disabled:opacity-55 border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-[0.98]"
                >
                  {busyToolAction === 'sprite' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : doneToolAction === 'sprite' ? (
                    <Check className="w-3.5 h-3.5 text-[var(--stator-success)]" />
                  ) : (
                    <Grid className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
                  )}
                  <span>
                    {busyToolAction === 'sprite'
                      ? 'Building…'
                      : doneToolAction === 'sprite'
                      ? 'Sprite Saved'
                      : `Sprite Sheet (${selectedItems.length})`}
                  </span>
                </button>
              )}
              {queuedImageItems.length >= 1 && (
                <button
                  type="button"
                  onClick={() => setShowPdfModal(true)}
                  className="w-full h-8 px-2.5 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
                  <span>Images → PDF ({queuedImageItems.length})</span>
                </button>
              )}
              {project && project.snapshots.length > 0 && (
                <div>
                  <button
                    type="button"
                    aria-expanded={showSnapshots}
                    onClick={() => {
                      playUiSound('tick');
                      setShowSnapshots((s) => !s);
                    }}
                    className="w-full h-7 px-2 rounded text-[11px] font-mono text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] flex items-center justify-between cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1">
                      <History className="w-3 h-3" />
                      Snapshots ({project.snapshots.length})
                    </span>
                  </button>
                  <AccordionPanel open={showSnapshots}>
                    <div className="mt-1 space-y-1 max-h-28 overflow-y-auto">
                      {project.snapshots.map((snap) => (
                        <button
                          key={snap.id}
                          type="button"
                          onClick={() => {
                            playUiSound('click');
                            onRestoreSnapshot(snap.id);
                          }}
                          className="w-full px-2 py-1 rounded bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] text-left text-[11px] text-[var(--stator-fg)] truncate transition-colors cursor-pointer"
                        >
                          Restore: {snap.label}
                        </button>
                      ))}
                    </div>
                  </AccordionPanel>
                </div>
              )}
            </div>
          )}

          <div
            role="separator"
            aria-orientation="vertical"
            onPointerDown={handleDragResizeLeft}
            className="absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-[var(--stator-border-control)]"
          />
        </motion.aside>
      )}
      </AnimatePresence>

      {/* CENTER WORKSPACE (CANVAS + CONTEXT-AWARE BOTTOM WORKSPACE) */}
      <div className="flex-1 min-h-0 flex flex-col min-w-0 bg-[var(--stator-bg)] overflow-y-auto">
        {/* Studio Canvas Toolbar */}
        <div className="px-4 py-2 border-b border-[var(--stator-border)] bg-[var(--stator-surface)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {leftCollapsed && (
              <button
                type="button"
                onClick={() => setLeftCollapsed(false)}
                className="hidden xl:inline-flex h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border)] text-xs text-[var(--stator-fg)] items-center gap-1 cursor-pointer"
              >
                <PanelLeft className="w-3.5 h-3.5" />
                <span>Bin</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setMobileBinOpen(true)}
              aria-label={`Open Media Bin (${queue.length} files)`}
              className="xl:hidden h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
            >
              <PanelLeft className="w-3.5 h-3.5" />
              <span>Bin ({queue.length})</span>
            </button>
            <button
              type="button"
              onClick={onAddFilesClick}
              className="xl:hidden h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Add Files</span>
              <span className="sm:hidden">Add</span>
            </button>
            {(onUndo || onRedo) && (
              <div className="sm:hidden inline-flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={onUndo}
                  aria-label="Undo edit"
                  title={undoLabel ? `Undo ${undoLabel}` : 'Nothing to undo'}
                  className="w-8 h-8 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] flex items-center justify-center text-[var(--stator-fg)] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={onRedo}
                  aria-label="Redo edit"
                  title={redoLabel ? `Redo ${redoLabel}` : 'Nothing to redo'}
                  className="w-8 h-8 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] flex items-center justify-center text-[var(--stator-fg)] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {activeItem && (
              <span className="text-xs font-mono text-[var(--stator-fg-muted)] truncate">
                {activeItem.name} · {activeItem.technicalTag || activeItem.sizeFormatted}
              </span>
            )}
            {wasmLoadProgress && (
              <span
                role="status"
                aria-live="polite"
                title="Preparing local video engine (cached on your device for offline reuse)"
                className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] font-mono text-[var(--stator-fg)]"
              >
                <span className="w-2 h-2 rounded-full bg-[var(--stator-info)] animate-pulse" aria-hidden="true" />
                <span>{wasmLoadProgress}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {desktopMode && (
              <button
                type="button"
                onClick={() => void handleLoadDesktopHandoff()}
                className="h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>Open Handoff</span>
              </button>
            )}
            {/* Mobile/Tablet Inspector Drawer Trigger */}
            <button
              type="button"
              onClick={() => {
                playUiSound('tick');
                setMobileInspectorOpen(true);
              }}
              className="lg:hidden h-8 px-2.5 rounded-md bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Inspector</span>
            </button>

            {/* One-Click Send Active File to Specialized Lab */}
            {activeItem && onSendToLab && (
              <div ref={sendToMenuRef} className="relative">
                <button
                  type="button"
                  aria-expanded={sendToMenuOpen}
                  onClick={() => {
                    playUiSound('tick');
                    setSendToMenuOpen((v) => !v);
                  }}
                  className="h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap transition-colors"
                >
                  <span>Send to Lab</span>
                  <ChevronDown className="w-3 h-3 text-[var(--stator-fg-muted)]" />
                </button>
                <AnimatePresence>
                  {sendToMenuOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 6, scale: 0.98 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.98 }}
                      transition={STATOR_SPRING.tactile}
                      className="absolute right-0 top-9 z-40 w-56 rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border-strong)] stator-surface-floating p-1.5 space-y-0.5"
                    >
                      <div className="px-2 py-1 text-[11px] font-mono text-[var(--stator-fg-muted)] truncate">
                        Open {activeItem.name} in…
                      </div>
                      {(activeItem.typeCategory === 'image'
                        ? ([
                            { label: 'Color Grade & Curves', target: { kind: 'design', tab: 'color-grade' } },
                            { label: 'Annotate & Markup', target: { kind: 'design', tab: 'annotate' } },
                            { label: 'Background Remover', target: { kind: 'design', tab: 'bg-remover' } },
                            { label: 'Bitmap → SVG Tracer', target: { kind: 'design', tab: 'svg-tracer' } },
                            { label: 'EXIF Privacy Scrubber', target: { kind: 'pdf-dev', tab: 'exif-privacy' } },
                            { label: 'Visual Image Diff', target: { kind: 'pdf-dev', tab: 'image-diff' } },
                          ] as Array<{ label: string; target: LandingLaunchTarget }>)
                        : activeItem.typeCategory === 'video'
                        ? ([
                            { label: 'SRT Subtitle Editor', target: { kind: 'motion', tab: 'srt-editor' } },
                            { label: 'Multi-Clip Merger', target: { kind: 'motion', tab: 'clip-merger' } },
                            { label: 'Timed Captions', target: { kind: 'motion', tab: 'timed-text' } },
                            { label: 'GIF / APNG Maker', target: { kind: 'gif', tab: 'video-to-anim' } },
                          ] as Array<{ label: string; target: LandingLaunchTarget }>)
                        : ([
                            { label: '10-Band EQ & Spectrogram', target: { kind: 'audio', tab: 'eq-spectrogram' } },
                            { label: 'Pitch & Tempo Workshop', target: { kind: 'audio', tab: 'pitch-tempo' } },
                            { label: 'Seamless Loop Maker', target: { kind: 'audio', tab: 'loop-maker' } },
                          ] as Array<{ label: string; target: LandingLaunchTarget }>)
                      ).map((opt) => (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => {
                            playUiSound('click');
                            setSendToMenuOpen(false);
                            onSendToLab(opt.target, opt.label);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] flex items-center justify-between gap-2 transition-colors cursor-pointer"
                        >
                          <span className="truncate">{opt.label}</span>
                          <ArrowUpRight className="w-3 h-3 text-[var(--stator-fg-muted)] shrink-0" />
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            )}

            {activeItem?.typeCategory === 'image' && activeItem.outputUrl && activeItem.previewUrl && (
              <button
                type="button"
                onClick={() => {
                  playUiSound('tick');
                  const next = compareMode === 'split' ? 'edit' : 'split';
                  setCompareMode(next);
                  triggerHud('Canvas View', next === 'split' ? 'Output Split Compare' : 'Live Edit Canvas');
                }}
                className={`h-7 px-2.5 rounded border text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  compareMode === 'split'
                    ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-transparent'
                    : 'bg-[var(--stator-surface-2)] border-[var(--stator-border-control)] text-[var(--stator-fg)]'
                }`}
              >
                <SplitSquareHorizontal className="w-3.5 h-3.5" />
                <span>{compareMode === 'split' ? 'Comparing Output' : 'Edit Canvas'}</span>
              </button>
            )}

            {onOpenShortcuts && (
              <button
                type="button"
                onClick={() => {
                  playUiSound('tick');
                  onOpenShortcuts();
                }}
                title="Keyboard Shortcuts (?)"
                aria-label="Open keyboard shortcuts"
                className="hidden md:inline-flex h-7 w-7 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] items-center justify-center cursor-pointer"
              >
                <Keyboard className="w-3.5 h-3.5" />
              </button>
            )}

            {rightCollapsed && (
              <button
                type="button"
                onClick={() => setRightCollapsed(false)}
                className="hidden lg:inline-flex h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border)] text-xs text-[var(--stator-fg)] items-center gap-1 cursor-pointer"
              >
                <PanelRight className="w-3.5 h-3.5" />
                <span>Inspector</span>
              </button>
            )}
          </div>
        </div>

        {/* Agent Handoff Return Bar (Desktop Studio only when pending.json is loaded) */}
        {desktopMode && activeHandoff && (
          <div className="px-4 py-2 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="min-w-0 flex items-center gap-2">
              <span className="font-mono text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-[var(--stator-fg)] shrink-0">
                Handoff
              </span>
              <span className="text-[var(--stator-fg)] truncate">{activeHandoff.pending.instruction}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={handoffReturning}
                onClick={() => void handleReturnToAgent()}
                className="h-7 px-3 rounded-md bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-[11px] font-medium cursor-pointer disabled:opacity-50 transition-colors"
              >
                {handoffReturning ? 'Returning...' : 'Return to Agent'}
              </button>
              <button
                type="button"
                onClick={() => setActiveHandoff(null)}
                aria-label="Dismiss handoff banner"
                className="h-7 w-7 rounded-md hover:bg-[var(--stator-border)] text-[var(--stator-fg-muted)] flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Live Active Edits Strip (Instant visual diff of every non-default edit with 1-click revert) */}
        {activeItem && (() => {
          const activeEdits = extractActiveEdits(activeItem, activePreset);
          const currentSig = buildPresetSignature(activeItem.targetFormat, activeItem.presetSettings);
          const exportedSig = exportedSignatures[activeItem.id];
          const dirtyExport = Boolean(
            activeItem.status === 'completed' && exportedSig && exportedSig !== currentSig
          );
          if (activeEdits.length === 0 && !dirtyExport) return null;
          return (
            <div
              data-studio-active-edits="true"
              className="px-4 py-2 border-b border-[var(--stator-border)] bg-[var(--stator-surface-2)]/45 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0"
            >
              <span className="text-[11px] font-medium text-[var(--stator-fg-muted)] whitespace-nowrap shrink-0 mr-1">
                Active Edits:
              </span>
              {activeEdits.map((chip) => (
                <div
                  key={chip.id}
                  className="inline-flex items-center rounded-md bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-[11px] shrink-0 overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => {
                      playUiSound('tick');
                      setRightCollapsed(false);
                      setMobileInspectorOpen(true);
                      setInspectorTab(chip.tab);
                      triggerHud('Focused Inspector', `${chip.label} (${chip.value})`);
                    }}
                    title={`Inspect ${chip.label} in ${chip.tab} tab`}
                    className="px-2 py-0.5 inline-flex items-center gap-1 text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer"
                  >
                    <span className="text-[var(--stator-fg-muted)]">{chip.label}</span>
                    <span className="font-mono tabular-nums font-medium">{chip.value}</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Revert ${chip.label}`}
                    title={`Revert ${chip.label}`}
                    onClick={() => {
                      playUiSound('tick');
                      onUpdatePresetSettings(
                        activeItem.id,
                        { ...activePreset, ...chip.revertPatch },
                        `Revert ${chip.label}`
                      );
                      triggerHud('Reverted', chip.label);
                    }}
                    className="px-1.5 py-0.5 border-l border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-danger)] hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}

              {activeEdits.length >= 2 && (
                <button
                  type="button"
                  onClick={() => {
                    playUiSound('click');
                    onUpdatePresetSettings(
                      activeItem.id,
                      { ...DEFAULT_PRESET_SETTINGS },
                      'Reset all edits'
                    );
                    triggerHud('Reset All Edits', activeItem.name);
                  }}
                  className="ml-auto px-2 py-0.5 rounded-md text-[11px] font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface)] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset All</span>
                </button>
              )}

              {dirtyExport && (
                <button
                  type="button"
                  onClick={() => {
                    playUiSound('click');
                    onStartConversion(activeItem.id);
                  }}
                  className="ml-1 px-2.5 py-0.5 rounded-md bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Zap className="w-3 h-3 fill-current" />
                  <span>Re-Encode Updated</span>
                </button>
              )}
            </div>
          );
        })()}

        {/* Compact Asset Strip (when Media Bin rail is collapsed below xl) */}
        {queue.length > 1 && (
          <div className="xl:hidden px-4 py-2 border-b border-[var(--stator-border)] bg-[var(--stator-surface)] flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
            {queue.map((item) => {
              const isActive = activeItem?.id === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectActiveItem(item.id)}
                  className={`h-7 px-2.5 rounded-md border text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    isActive
                      ? 'bg-[var(--stator-cta-bg)] border-transparent text-[var(--stator-cta-fg)]'
                      : 'bg-[var(--stator-surface-2)] border-[var(--stator-border)] text-[var(--stator-fg-muted)]'
                  }`}
                >
                  {item.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Central Media Viewport */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col p-3.5 sm:p-4 gap-3">
          {activeTool === 'compressor' && queue.length > 0 && (
            <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] stator-surface-elevated px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Minimize2 className="w-4 h-4 text-[var(--stator-fg)] shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[var(--stator-fg)]">
                    Batch Size Optimization ·{' '}
                    <span className="font-mono tabular-nums text-[var(--stator-fg-muted)]">
                      {formatFileSize(queue.reduce((sum, i) => sum + (i.sizeBytes || 0), 0))} source
                    </span>
                  </p>
                  <p className="text-[11px] text-[var(--stator-fg-subtle)]">
                    Apply a compression profile across {activeItem ? activeItem.name : 'queued items'} or set a Target MB cap in the Inspector.
                  </p>
                </div>
              </div>
              {activeItem && (
                <SegmentedControl
                  layoutId="stator-compressor-goal-bar"
                  ariaLabel="Quick compression goal"
                  size="sm"
                  value={
                    ((['smaller', 'balanced', 'highest'].includes(activePreset.compressionGoal || 'balanced')
                      ? activePreset.compressionGoal || 'balanced'
                      : 'balanced') as 'smaller' | 'balanced' | 'highest')
                  }
                  onChange={(goal) =>
                    onUpdatePresetSettings(
                      activeItem.id,
                      applyCompressionGoalToPreset(activePreset, goal as CompressionGoal, activeItem.typeCategory),
                      `Compressor: ${goal}`
                    )
                  }
                  options={[
                    { value: 'smaller', label: 'Smaller' },
                    { value: 'balanced', label: 'Balanced' },
                    { value: 'highest', label: 'Highest' },
                  ]}
                />
              )}
            </div>
          )}
          <motion.div
            key={activeItem ? `${activeItem.id}-${activeItem.needsReconnect ? 're' : 'ok'}-${compareMode}` : 'empty-stage'}
            initial={{ opacity: 0.85 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.14, ease: [0.22, 1, 0.36, 1] }}
            className={
              activeItem && !activeItem.needsReconnect && activeItem.typeCategory === 'image'
                ? queue.length > 1
                  ? 'shrink-0 h-[340px] sm:h-[390px] flex flex-col overflow-hidden'
                  : 'flex-1 min-h-0 flex flex-col'
                : 'shrink-0'
            }
          >
          {!activeItem ? (
            <div className="rounded-xl border border-dashed border-[var(--stator-border-control)] bg-[var(--stator-surface)] stator-surface-elevated py-16 px-6 text-center space-y-3">
              <p className="text-base font-semibold text-[var(--stator-fg)]">
                Studio Canvas Empty
              </p>
              <p className="text-xs text-[var(--stator-fg-muted)] max-w-md mx-auto">
                Drop video, audio, or image files anywhere here, or load local sample assets to start editing immediately.
              </p>
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={onAddFilesClick}
                  className="h-9 px-4 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] stator-surface-elevated text-xs font-medium cursor-pointer transition-all active:scale-[0.985]"
                >
                  Select Media Files
                </button>
                <button
                  type="button"
                  onClick={onLoadSamples}
                  className="h-9 px-3.5 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer transition-colors active:scale-[0.985]"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
                  <span>Load Samples</span>
                </button>
              </div>
            </div>
          ) : activeItem.needsReconnect ? (
            <div className="rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] stator-surface-elevated py-14 px-6 text-center space-y-3">
              <AlertTriangle className="w-8 h-8 text-[var(--stator-warning)] mx-auto" />
              <p className="text-sm font-semibold text-[var(--stator-fg)]">
                Reconnect “{activeItem.name}” to resume editing
              </p>
              <p className="text-xs text-[var(--stator-fg-muted)] max-w-md mx-auto">
                All your non-destructive crop, trim, and compression settings are preserved. Re-select the local file from disk to unlock live preview &amp; export.
              </p>
              <label
                data-stator-file-label="true"
                className="inline-flex h-9 px-4 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>Choose Local File</span>
                <input
                  type="file"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onReconnectFile(activeItem.id, f);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          ) : activeItem.typeCategory === 'image' && activeItem.previewUrl ? (
            <div className="relative flex-1 min-h-[300px] flex flex-col rounded-xl bg-[var(--stator-stage)] border border-[var(--stator-stage-border)] specular-card p-3.5 sm:p-4 overflow-hidden">
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 stator-micro-grain" />
              <div className="relative z-10 flex-1 min-h-0 flex flex-col">
              {compareMode === 'split' && activeItem.outputUrl ? (
                <BeforeAfterSlider
                  originalUrl={activeItem.previewUrl}
                  convertedUrl={activeItem.outputUrl}
                  originalLabel={`Original · ${activeItem.sizeFormatted}`}
                  convertedLabel={`${activeItem.targetFormat} · ${activeItem.outputSizeFormatted || ''}`}
                  heightClass="flex-1 min-h-[280px] h-full"
                />
              ) : (
                <CropOverlayCanvas
                  imageUrl={activeItem.previewUrl}
                  alt={activeItem.name}
                  cropRect={activePreset.cropRect}
                  onPreviewCropRect={
                    onPreviewPresetSettings
                      ? (cropRect) =>
                          onPreviewPresetSettings(activeItem.id, { ...activePreset, cropRect })
                      : undefined
                  }
                  onChangeCropRect={(cropRect) =>
                    (onCommitPresetGesture || onUpdatePresetSettings)(
                      activeItem.id,
                      { ...activePreset, cropRect },
                      'Crop framing'
                    )
                  }
                  rotation={activePreset.rotation}
                  customAngle={activePreset.customAngle}
                  flipH={activePreset.flipH}
                  flipV={activePreset.flipV}
                  adjustments={activePreset.adjustments}
                  effects={activePreset.effects}
                  watermark={activePreset.watermark}
                  eyedropperActive={eyedropperActive}
                  onPickBgColor={(hex) => {
                    const prevEffects = activePreset.effects || { ...DEFAULT_MEDIA_EFFECTS };
                    onUpdatePresetSettings(
                      activeItem.id,
                      {
                        ...activePreset,
                        effects: {
                          ...prevEffects,
                          bgRemoval: {
                            ...(prevEffects.bgRemoval || DEFAULT_MEDIA_EFFECTS.bgRemoval!),
                            enabled: true,
                            mode: 'chroma',
                            targetColor: hex,
                          },
                        },
                      },
                      'Sample background chroma color'
                    );
                    setEyedropperActive(false);
                    onToast(`Sampled chroma background color ${hex}`);
                  }}
                  onUpdateCensorRegions={(censorRegions, commit) => {
                    const prevEffects = activePreset.effects || { ...DEFAULT_MEDIA_EFFECTS };
                    const nextPreset = {
                      ...activePreset,
                      effects: { ...prevEffects, censorRegions },
                    };
                    if (commit) {
                      (onCommitPresetGesture || onUpdatePresetSettings)(
                        activeItem.id,
                        nextPreset,
                        'Move censor region'
                      );
                    } else if (onPreviewPresetSettings) {
                      onPreviewPresetSettings(activeItem.id, nextPreset);
                    } else {
                      onUpdatePresetSettings(activeItem.id, nextPreset);
                    }
                  }}
                  onUpdateWatermark={(watermark, commit) => {
                    const nextPreset = {
                      ...activePreset,
                      watermark,
                    };
                    if (commit) {
                      (onCommitPresetGesture || onUpdatePresetSettings)(
                        activeItem.id,
                        nextPreset,
                        'Reposition watermark'
                      );
                    } else if (onPreviewPresetSettings) {
                      onPreviewPresetSettings(activeItem.id, nextPreset);
                    } else {
                      onUpdatePresetSettings(activeItem.id, nextPreset);
                    }
                  }}
                  showCheckerboard={showCheckerboard}
                  onToggleCheckerboard={() => {
                    setShowCheckerboard((v) => {
                      triggerHud('Transparency Grid', !v ? 'On' : 'Off');
                      return !v;
                    });
                  }}
                  hudFeedback={hudFeedback}
                  onLocalHud={triggerHud}
                />
              )}
              </div>
            </div>
          ) : activeItem.typeCategory === 'video' && mediaObjectUrl ? (
            <div className="space-y-3">
              <div className="relative rounded-xl bg-[var(--stator-stage)] border border-[var(--stator-stage-border)] specular-card overflow-hidden flex items-center justify-center min-h-[260px]">
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 stator-micro-grain" />
                <div
                  className="relative w-full flex items-center justify-center overflow-hidden"
                  style={{
                    transform: `rotate(${(activePreset.rotation || 0) + (activePreset.customAngle || 0)}deg) scaleX(${
                      activePreset.flipH ? -1 : 1
                    }) scaleY(${activePreset.flipV ? -1 : 1})`,
                    transition: 'transform 160ms cubic-bezier(0.16, 1, 0.3, 1)',
                  }}
                >
                  <video
                    ref={videoRef}
                    src={activeItem.outputUrl || mediaObjectUrl}
                    controls
                    onPlay={() => setVideoPlaying(true)}
                    onPause={() => setVideoPlaying(false)}
                    onEnded={() => setVideoPlaying(false)}
                    onTimeUpdate={(e) => setMediaCurrentSec(e.currentTarget.currentTime)}
                    style={{
                      filter: buildEffectsCssFilter(activePreset.adjustments, activePreset.effects),
                    }}
                    className="w-full max-h-[380px] object-contain"
                  />
                </div>

                {/* Aspect crop guide indicator when non-original */}
                {activePreset.aspectCrop && activePreset.aspectCrop !== 'original' && (
                  <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[11px] font-mono text-white pointer-events-none">
                    Crop {activePreset.aspectCrop}
                  </span>
                )}

                {/* Live Watermark Overlay Preview on Video Stage */}
                {hasActiveWatermark(activePreset.watermark) && activePreset.watermark && (
                  (() => {
                    const wm = activePreset.watermark!;
                    const mode = wm.mode || 'text';
                    const safeColor =
                      wm.color && /^#[0-9a-fA-F]{3,8}$/.test(wm.color) ? wm.color : '#FFFFFF';
                    const scale = Math.min(2.5, Math.max(0.4, wm.scale ?? 1));
                    const posMap: Record<NonNullable<PresetSettings['watermark']>['position'], string> = {
                      'bottom-right': 'bottom-12 right-4 text-right',
                      'bottom-left': 'bottom-12 left-4 text-left',
                      'top-right': 'top-4 right-4 text-right',
                      'top-left': 'top-4 left-4 text-left',
                      center: 'inset-0 flex items-center justify-center text-center',
                    };
                    if (mode === 'tiled') {
                      return (
                        <div
                          style={{ opacity: wm.opacity }}
                          className="absolute inset-0 overflow-hidden pointer-events-none flex items-center justify-center"
                        >
                          <div
                            style={{ transform: `rotate(${wm.angle ?? -30}deg)` }}
                            className="grid grid-cols-3 gap-x-10 gap-y-8 w-[140%] h-[140%] place-items-center"
                          >
                            {Array.from({ length: 9 }).map((_, idx) =>
                              wm.logoDataUrl ? (
                                <img
                                  key={idx}
                                  src={wm.logoDataUrl}
                                  alt=""
                                  style={{ maxHeight: `${Math.round(28 * scale)}px` }}
                                  className="object-contain"
                                />
                              ) : (
                                <span
                                  key={idx}
                                  style={{ color: safeColor, fontSize: `${Math.round(13 * scale)}px` }}
                                  className="font-semibold whitespace-nowrap drop-shadow"
                                >
                                  {wm.text}
                                </span>
                              )
                            )}
                          </div>
                        </div>
                      );
                    }
                    if (mode === 'logo' && wm.logoDataUrl) {
                      return (
                        <div
                          style={{ opacity: wm.opacity }}
                          className={`absolute pointer-events-none ${posMap[wm.position]}`}
                        >
                          <img
                            src={wm.logoDataUrl}
                            alt="Watermark logo"
                            style={{ maxHeight: `${Math.round(44 * scale)}px` }}
                            className="object-contain drop-shadow"
                          />
                        </div>
                      );
                    }
                    return (
                      <div
                        style={{
                          opacity: wm.opacity,
                          color: safeColor,
                          fontSize: `${Math.round(13 * scale)}px`,
                        }}
                        className={`absolute pointer-events-none px-2.5 py-1 rounded bg-black/50 font-semibold ${posMap[wm.position]}`}
                      >
                        {wm.text}
                      </div>
                    );
                  })()
                )}

                {activeSubtitleCue && (
                  <div className="absolute bottom-12 left-1/2 -translate-x-1/2 max-w-[85%] px-3 py-1 rounded bg-black/80 text-white text-xs sm:text-sm font-medium text-center pointer-events-none">
                    {activeSubtitleCue.text}
                  </div>
                )}

                <AnimatePresence>
                  {hudFeedback && (
                    <motion.div
                      key={hudFeedback.key}
                      initial={{ opacity: 0, y: 8, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 4, scale: 0.97 }}
                      transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                      data-studio-hud="active"
                      role="status"
                      aria-live="polite"
                      className="absolute top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none px-3 py-1.5 rounded-lg bg-[#0d0e11]/92 border border-white/15 shadow-lg backdrop-blur-md flex items-center gap-2"
                    >
                      <span className="text-[11px] font-medium text-[#a3a6ad] whitespace-nowrap">
                        {hudFeedback.label}
                      </span>
                      {hudFeedback.detail && (
                        <>
                          <span aria-hidden="true" className="text-white/25 text-[10px]">
                            ·
                          </span>
                          <span className="text-[11px] font-mono tabular-nums font-semibold text-white whitespace-nowrap">
                            {hudFeedback.detail}
                          </span>
                        </>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Dual-Handle Filmstrip Video Trim Timeline */}
              <VideoTrimTimeline
                sourceUrl={mediaObjectUrl}
                durationSec={activeItem.durationSeconds || videoRef.current?.duration || 10}
                currentTimeSec={mediaCurrentSec}
                isPlaying={videoPlaying}
                trimStartSec={activePreset.trimStart || 0}
                trimEndSec={activePreset.trimEnd || activeItem.durationSeconds || 10}
                playbackSpeed={activePreset.playbackSpeed || 1}
                onSeek={(sec) => {
                  setMediaCurrentSec(sec);
                  if (videoRef.current) videoRef.current.currentTime = sec;
                }}
                onTogglePlay={() => {
                  const vid = videoRef.current;
                  if (!vid) return;
                  if (vid.paused) void vid.play();
                  else vid.pause();
                }}
                onPreviewTrim={(startSec, endSec) =>
                  (onPreviewPresetSettings || onUpdatePresetSettings)(activeItem.id, {
                    ...activePreset,
                    trimStart: startSec,
                    trimEnd: endSec,
                  })
                }
                onCommitTrim={(startSec, endSec) =>
                  (onCommitPresetGesture || onUpdatePresetSettings)(
                    activeItem.id,
                    { ...activePreset, trimStart: startSec, trimEnd: endSec },
                    'Trim video range'
                  )
                }
                onSplitAtPlayhead={() => onSplitClip(activeItem.id, mediaCurrentSec)}
              />
            </div>
          ) : activeItem.typeCategory === 'audio' && mediaObjectUrl ? (
            <div className="relative rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 sm:p-5 space-y-4">
              <AnimatePresence>
                {hudFeedback && (
                  <motion.div
                    key={hudFeedback.key}
                    initial={{ opacity: 0, y: 6, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 3, scale: 0.97 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                    data-studio-hud="active"
                    role="status"
                    aria-live="polite"
                    className="absolute top-3 right-4 z-20 pointer-events-none px-3 py-1.5 rounded-lg bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] shadow-md flex items-center gap-2"
                  >
                    <span className="text-[11px] font-medium opacity-80 whitespace-nowrap">
                      {hudFeedback.label}
                    </span>
                    {hudFeedback.detail && (
                      <>
                        <span aria-hidden="true" className="opacity-40 text-[10px]">
                          ·
                        </span>
                        <span className="text-[11px] font-mono tabular-nums font-semibold whitespace-nowrap">
                          {hudFeedback.detail}
                        </span>
                      </>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[var(--stator-fg)]">{activeItem.name}</p>
                  <p className="text-xs font-mono text-[var(--stator-fg-muted)]">
                    {activeItem.duration || 'Audio Stream'} · {activeItem.sizeFormatted}
                  </p>
                </div>
                <audio
                  ref={audioRef}
                  src={activeItem.outputUrl || mediaObjectUrl}
                  controls
                  onTimeUpdate={(e) => setMediaCurrentSec(e.currentTarget.currentTime)}
                  className="h-9 max-w-full"
                />
              </div>

              <AudioWaveformBar
                file={activeItem.file}
                durationSeconds={activeItem.durationSeconds}
                currentTimeSec={mediaCurrentSec}
                trimStartSec={activePreset.trimStart || 0}
                trimEndSec={activePreset.trimEnd}
                onSeek={(sec) => {
                  setMediaCurrentSec(sec);
                  if (audioRef.current) audioRef.current.currentTime = sec;
                }}
                onChangeTrim={(start, end) =>
                  onUpdatePresetSettings(
                    activeItem.id,
                    { ...activePreset, trimStart: start, trimEnd: end },
                    'Audio trim'
                  )
                }
                onEnableSilenceRemoval={() =>
                  onUpdatePresetSettings(
                    activeItem.id,
                    { ...activePreset, removeSilence: true },
                    'Remove silent gaps'
                  )
                }
              />
            </div>
          ) : null}
          </motion.div>

          {/* Batch Queue Ledger & Contact Sheet (shown when 2+ files or Batch tool active) */}
          {showBatchTable && queue.length > 0 && (
            <section className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] stator-surface-elevated overflow-hidden">
              <div className="relative px-4 py-2.5 border-b border-[var(--stator-border)] flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xs font-medium text-[var(--stator-fg-muted)] inline-flex items-center gap-1.5">
                    <span>
                      Batch Queue (<AnimatedNumber value={queue.length} />)
                    </span>
                    {completedCount > 0 && (() => {
                      const completedItems = queue.filter(
                        (i) => i.status === 'completed' && typeof i.outputSizeBytes === 'number' && (i.sizeBytes || 0) > 0
                      );
                      const srcTotal = completedItems.reduce((acc, i) => acc + (i.sizeBytes || 0), 0);
                      const outTotal = completedItems.reduce((acc, i) => acc + (i.outputSizeBytes || 0), 0);
                      const savedBytes = Math.max(0, srcTotal - outTotal);
                      const savedPct = srcTotal > 0 ? Math.round((savedBytes / srcTotal) * 100) : 0;
                      const savedMb = savedBytes / (1024 * 1024);
                      if (savedBytes <= 0) return null;
                      return (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--stator-success-soft)] text-[var(--stator-success)] font-mono text-[10px] tabular-nums">
                          Saved <AnimatedNumber value={savedMb} format={(n) => `${n.toFixed(2)} MB`} /> (
                          <AnimatedNumber value={savedPct} format={(n) => `-${Math.round(n)}%`} />)
                        </span>
                      );
                    })()}
                  </h2>

                  {/* View Switcher: Contact Sheet vs Table */}
                  <SegmentedControl<'contact-sheet' | 'table'>
                    layoutId="stator-batch-view-mode"
                    ariaLabel="Batch view mode"
                    size="xs"
                    value={batchViewMode}
                    onChange={setBatchViewMode}
                    options={[
                      {
                        value: 'contact-sheet',
                        label: (
                          <>
                            <LayoutGrid className="w-3 h-3" />
                            <span>Contact Sheet</span>
                          </>
                        ),
                      },
                      {
                        value: 'table',
                        label: (
                          <>
                            <List className="w-3 h-3" />
                            <span>Queue Table</span>
                          </>
                        ),
                      },
                    ]}
                  />

                  <button
                    type="button"
                    onClick={() => {
                      playUiSound('tick');
                      setShowRenamePanel((v) => !v);
                    }}
                    aria-expanded={showRenamePanel}
                    className={`h-7 px-2.5 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-all active:scale-[0.98] ${
                      showRenamePanel
                        ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-transparent'
                        : 'bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border-[var(--stator-border-control)] text-[var(--stator-fg)]'
                    }`}
                  >
                    <Tag className="w-3 h-3" />
                    <span>Rename Rules</span>
                  </button>

                  {queue.some((i) => i.typeCategory === 'image') && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) triggerBulkFormatUpdate('image', e.target.value);
                        e.target.value = '';
                      }}
                      aria-label="Bulk set all image formats"
                      className="h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)] cursor-pointer"
                    >
                      <option value="">All Images → …</option>
                      {TARGET_FORMAT_OPTIONS.image.map((f) => (
                        <option key={f} value={f}>
                          All Images → {f}
                        </option>
                      ))}
                    </select>
                  )}
                  {queue.some((i) => i.typeCategory === 'video') && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) triggerBulkFormatUpdate('video', e.target.value);
                        e.target.value = '';
                      }}
                      aria-label="Bulk set all video formats"
                      className="h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)] cursor-pointer"
                    >
                      <option value="">All Videos → …</option>
                      {TARGET_FORMAT_OPTIONS.video.map((f) => (
                        <option key={f} value={f}>
                          All Videos → {f}
                        </option>
                      ))}
                    </select>
                  )}
                  {queue.some((i) => i.typeCategory === 'audio') && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) triggerBulkFormatUpdate('audio', e.target.value);
                        e.target.value = '';
                      }}
                      aria-label="Bulk set all audio formats"
                      className="h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] text-[var(--stator-fg)] cursor-pointer"
                    >
                      <option value="">All Audio → …</option>
                      {TARGET_FORMAT_OPTIONS.audio.map((f) => (
                        <option key={f} value={f}>
                          All Audio → {f}
                        </option>
                      ))}
                    </select>
                  )}
                  <AnimatePresence>
                    {bulkFeedback && (
                      <motion.span
                        key={bulkFeedback.note}
                        initial={{ opacity: 0, y: -2 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.14 }}
                        role="status"
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[var(--stator-success-soft)] text-[var(--stator-success)] text-[11px] font-medium"
                      >
                        <Check className="w-3 h-3 shrink-0" />
                        <span>{bulkFeedback.note}</span>
                      </motion.span>
                    )}
                  </AnimatePresence>
                  {activeItem &&
                    onApplyPresetToCategory &&
                    queue.filter(
                      (i) => i.typeCategory === activeItem.typeCategory && i.status === 'ready'
                    ).length > 1 && (
                      <button
                        type="button"
                        onClick={() => onApplyPresetToCategory(activeItem.id)}
                        className="h-7 px-2.5 rounded bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] whitespace-nowrap cursor-pointer transition-all active:scale-[0.98]"
                      >
                        Sync settings to all{' '}
                        {activeItem.typeCategory === 'audio'
                          ? 'audio files'
                          : `${activeItem.typeCategory}s`}
                      </button>
                    )}
                </div>

                <div className="flex items-center gap-2">
                  {isPaused && (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[var(--stator-warning-soft)] border border-[var(--stator-warning)]/30 text-[11px] font-mono tabular-nums text-[var(--stator-warning)]"
                    >
                      <Pause className="w-3 h-3" />
                      <span>
                        Paused · {completedCount}/{queue.length} done
                      </span>
                    </span>
                  )}
                  <motion.button
                    type="button"
                    whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                    transition={STATOR_SPRING.tap}
                    onClick={() => {
                      playUiSound('tick');
                      onTogglePause();
                    }}
                    className={`h-7 px-2.5 rounded border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isPaused
                        ? 'bg-[var(--stator-warning-soft)] border-[var(--stator-warning)]/40 text-[var(--stator-warning)]'
                        : 'bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border-[var(--stator-border-control)] text-[var(--stator-fg)]'
                    }`}
                  >
                    <MorphIcon
                      iconKey={isPaused ? 'play' : 'pause'}
                      icon={isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                    />
                    <span>{isPaused ? 'Resume' : 'Pause'}</span>
                  </motion.button>
                  {readyCount > 0 && (
                    <motion.button
                      type="button"
                      whileTap={reducedMotion ? undefined : { scale: 0.97 }}
                      transition={STATOR_SPRING.tap}
                      onClick={() => {
                        playUiSound('click');
                        onConvertAll();
                      }}
                      className="h-7 px-3 rounded bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Zap className="w-3 h-3 fill-current" />
                      <span>
                        Convert All (<AnimatedNumber value={readyCount} />)
                      </span>
                    </motion.button>
                  )}
                </div>

                {/* Aggregate live batch progress hairline along bottom edge of header */}
                {(convertingCount > 0 || (isPaused && completedCount > 0 && completedCount < queue.length)) && (
                  <div
                    aria-label={`Batch progress ${aggregateBatchPercent}%`}
                    className="absolute bottom-0 left-0 right-0 h-[3px] bg-[var(--stator-surface-2)] overflow-hidden"
                  >
                    <motion.div
                      initial={false}
                      animate={{ scaleX: Math.max(0.03, aggregateBatchPercent / 100) }}
                      transition={STATOR_SPRING.progress}
                      className={`relative h-full w-full origin-left ${
                        isPaused
                          ? 'bg-[var(--stator-warning)]'
                          : 'bg-[var(--stator-cta-bg)] stator-progress-shimmer'
                      }`}
                    />
                  </div>
                )}
              </div>

              <AccordionPanel open={showRenamePanel}>
                <BatchRenamePanel
                  queue={queue}
                  rule={effectiveRenameRule}
                  onChangeRule={handleRenameRuleChange}
                  onApplyRename={(rule) => {
                    if (onApplyBatchRename) {
                      onApplyBatchRename(rule);
                    }
                  }}
                />
              </AccordionPanel>

              <TabPanelTransition activeKey={batchViewMode}>
              {batchViewMode === 'contact-sheet' ? (
                <BatchContactSheet
                  queue={queue}
                  activeItemId={activeItem?.id || null}
                  selectedIds={selectedIds}
                  onToggleSelect={(id) =>
                    setSelectedIds((prev) =>
                      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
                    )
                  }
                  onSelectAll={() => setSelectedIds(queue.map((i) => i.id))}
                  onClearSelection={() => setSelectedIds([])}
                  onSelectActiveItem={onSelectActiveItem}
                  onUpdateTargetFormat={onUpdateTargetFormat}
                  onBulkSetFormat={(ids, fmt) => {
                    if (onBulkSetFormatForItems) {
                      onBulkSetFormatForItems(ids, fmt);
                    } else {
                      ids.forEach((id) => onUpdateTargetFormat(id, fmt));
                    }
                  }}
                  onApplyActivePresetToSelected={
                    activeItem && onApplyPresetToSelectedItems
                      ? (ids) => onApplyPresetToSelectedItems(activeItem.id, ids)
                      : undefined
                  }
                  onConvertSelected={(ids) => {
                    if (onConvertSelected) {
                      onConvertSelected(ids);
                    } else {
                      ids.forEach((id) => onStartConversion(id));
                    }
                  }}
                  onRemoveSelected={(ids) => {
                    setSelectedIds((prev) => prev.filter((x) => !ids.includes(x)));
                    if (onRemoveSelected) {
                      onRemoveSelected(ids);
                    } else {
                      ids.forEach((id) => onRemoveItem(id));
                    }
                  }}
                  onStartConversion={onStartConversion}
                  onRemoveItem={onRemoveItem}
                />
              ) : (
              <Reorder.Group
                axis="y"
                values={queue}
                onReorder={(next) => {
                  if (onReorderQueue) {
                    onReorderQueue(next);
                  }
                }}
                className="divide-y divide-[var(--stator-border)]"
              >
                {queue.map((item, idx) => {
                  const isActiveRow = activeItem?.id === item.id;
                  const isBulkHighlighted = bulkFeedback?.category === item.typeCategory;
                  const formats = TARGET_FORMAT_OPTIONS[item.typeCategory] || [];
                  return (
                    <Reorder.Item
                      key={item.id}
                      value={item}
                      dragListener={Boolean(onReorderQueue) && queue.length > 1 && !reducedMotion}
                      layout={reducedMotion ? undefined : 'position'}
                      transition={STATOR_SPRING.reorder}
                      className={`px-4 py-2.5 flex items-center justify-between gap-3 transition-colors duration-300 ${
                        isBulkHighlighted
                          ? 'bg-[var(--stator-success-soft)]'
                          : isActiveRow
                          ? 'bg-[var(--stator-surface-2)]'
                          : 'hover:bg-[var(--stator-surface-2)]/50'
                      }`}
                    >
                      {queue.length > 1 && onReorderQueue && (
                        <span
                          aria-hidden="true"
                          title="Drag to reorder queue"
                          className="text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] cursor-grab active:cursor-grabbing shrink-0"
                        >
                          <GripVertical className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectActiveItem(item.id)}
                        aria-current={isActiveRow ? 'true' : undefined}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left rounded-md cursor-pointer"
                      >
                        <span className="font-mono tabular-nums text-[11px] text-[var(--stator-fg-subtle)] w-5 shrink-0">
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-medium text-[var(--stator-fg)] truncate">
                              {item.name}
                            </p>
                            {item.status === 'completed' && (
                              <AnimatedCheckmark className="w-3.5 h-3.5 text-[var(--stator-success)] shrink-0" />
                            )}
                          </div>
                          <p className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-subtle)] truncate">
                            {item.sizeFormatted}
                            {item.status === 'converting'
                              ? ` · ${item.progress}%`
                              : item.status === 'completed'
                              ? ` → ${item.outputSizeFormatted || ''} ${item.reductionBadge ? `· ${item.reductionBadge}` : '· Done'}`
                              : item.status === 'error'
                              ? ` · ${item.errorMessage}`
                              : ` · ${item.preset || 'Ready'}`}
                          </p>
                          {item.status === 'converting' && (
                            <ProgressBar percent={item.progress} active heightClass="h-1" className="max-w-xs" />
                          )}
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          value={item.targetFormat}
                          onChange={(e) => onUpdateTargetFormat(item.id, e.target.value)}
                          aria-label={`Format for ${item.name}`}
                          className="h-8 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[11px] font-mono text-[var(--stator-fg)] cursor-pointer"
                        >
                          {formats.map((f) => (
                            <option key={f} value={f}>
                              {f}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => onReorderItem(item.id, 'up')}
                          aria-label={`Move ${item.name} up`}
                          className="w-7 h-7 rounded flex items-center justify-center text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] disabled:opacity-25 cursor-pointer transition-all active:scale-[0.94]"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === queue.length - 1}
                          onClick={() => onReorderItem(item.id, 'down')}
                          aria-label={`Move ${item.name} down`}
                          className="w-7 h-7 rounded flex items-center justify-center text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] disabled:opacity-25 cursor-pointer transition-all active:scale-[0.94]"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="w-7 h-7 rounded flex items-center justify-center text-[var(--stator-fg-subtle)] hover:text-[var(--stator-danger)] hover:bg-[var(--stator-surface-2)] cursor-pointer transition-all active:scale-[0.94]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </Reorder.Item>
                  );
                })}
              </Reorder.Group>
              )}
              </TabPanelTransition>
            </section>
          )}
        </div>
      </div>

      {/* MOBILE / TABLET MEDIA BIN DRAWER (< xl) */}
      <AnimatePresence>
        {mobileBinOpen && (
          <div className="xl:hidden fixed inset-0 z-50 flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
              onClick={() => setMobileBinOpen(false)}
            />
            <motion.div
              ref={mobileBinDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label="Media Bin"
              tabIndex={-1}
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={STATOR_SPRING.editorial}
              className="relative z-10 w-[300px] max-w-[85vw] h-full bg-[var(--stator-surface)] border-r border-[var(--stator-border)] flex flex-col stator-surface-floating"
            >
              <div className="px-4 py-3 border-b border-[var(--stator-border)] flex items-center justify-between shrink-0">
                <span className="text-xs font-semibold text-[var(--stator-fg)]">
                  Media Bin ({queue.length})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileBinOpen(false);
                      onAddFilesClick();
                    }}
                    aria-label="Add media files"
                    className="w-8 h-8 rounded-md hover:bg-[var(--stator-surface-2)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMobileBinOpen(false)}
                    aria-label="Close Media Bin"
                    className="w-8 h-8 rounded-md hover:bg-[var(--stator-surface-2)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
                {queue.length === 0 ? (
                  <div className="py-10 px-3 text-center space-y-2.5">
                    <p className="text-xs text-[var(--stator-fg-muted)]">
                      No files in this studio session yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileBinOpen(false);
                        onAddFilesClick();
                      }}
                      className="w-full h-9 rounded-lg bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] text-xs font-medium cursor-pointer"
                    >
                      Choose Files
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMobileBinOpen(false);
                        onLoadSamples();
                      }}
                      className="w-full h-9 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>Load Samples</span>
                    </button>
                  </div>
                ) : (
                  queue.map((item) => {
                    const isSelected = selectedIds.includes(item.id);
                    const isActive = activeItem?.id === item.id;
                    return (
                      <div
                        key={item.id}
                        className={`rounded-lg p-2 border flex items-center gap-2 ${
                          isActive
                            ? 'bg-[var(--stator-surface-2)] border-[var(--stator-border-control)]'
                            : 'border-transparent hover:bg-[var(--stator-surface-2)]/70'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            playUiSound('tick');
                            toggleSelectId(item.id);
                          }}
                          aria-label={`Select ${item.name}`}
                          className="w-7 h-7 rounded flex items-center justify-center text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] cursor-pointer shrink-0"
                        >
                          {isSelected ? (
                            <CheckSquare className="w-4 h-4 text-[var(--stator-fg)]" />
                          ) : (
                            <Square className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (!isActive) playUiSound('tick');
                            onSelectActiveItem(item.id);
                            setMobileBinOpen(false);
                          }}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="w-8 h-8 rounded bg-[var(--stator-surface)] border border-[var(--stator-border)] overflow-hidden flex items-center justify-center shrink-0">
                            {item.previewUrl ? (
                              <img src={item.previewUrl} alt="" className="w-full h-full object-cover" />
                            ) : item.typeCategory === 'video' ? (
                              <VideoIcon className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
                            ) : item.typeCategory === 'audio' ? (
                              <Music className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
                            ) : (
                              <ImageIcon className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-[var(--stator-fg)] truncate">{item.name}</p>
                            <p className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)] truncate">
                              {item.formatBadge} → {item.targetFormat}
                            </p>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          aria-label={`Remove ${item.name}`}
                          className="w-7 h-7 rounded flex items-center justify-center text-[var(--stator-fg-subtle)] hover:text-[var(--stator-danger)] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
              {(canMergeSelected || canSpriteSheet || queuedImageItems.length >= 1) && (
                <div className="p-3 border-t border-[var(--stator-border)] space-y-1.5">
                  {canMergeSelected && (
                    <button
                      type="button"
                      onClick={() => {
                        const mode = selectedItems[0].typeCategory === 'audio' ? 'audio' : 'video';
                        onMergeClips(selectedItems.map((i) => i.id), mode, mode === 'audio' ? 'MP3' : 'MP4');
                        setMobileBinOpen(false);
                      }}
                      className="w-full h-9 px-3 rounded-lg bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Combine className="w-3.5 h-3.5" />
                      <span>Merge {selectedItems.length} Clips</span>
                    </button>
                  )}
                  {canSpriteSheet && (
                    <button
                      type="button"
                      onClick={() => {
                        void handleCreateSpriteSheet();
                        setMobileBinOpen(false);
                      }}
                      className="w-full h-9 px-3 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Grid className="w-3.5 h-3.5" />
                      <span>Sprite Sheet ({selectedItems.length})</span>
                    </button>
                  )}
                  {queuedImageItems.length >= 1 && (
                    <button
                      type="button"
                      onClick={() => {
                        setMobileBinOpen(false);
                        setShowPdfModal(true);
                      }}
                      className="w-full h-9 px-3 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Images → PDF ({queuedImageItems.length})</span>
                    </button>
                  )}
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MOBILE / TABLET INSPECTOR DRAWER (< lg) */}
      <AnimatePresence>
        {mobileInspectorOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
              onClick={() => setMobileInspectorOpen(false)}
            />
            <motion.div
              ref={mobileInspectorDialogRef}
              role="dialog"
              aria-modal="true"
              aria-label="Studio Inspector"
              tabIndex={-1}
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={STATOR_SPRING.editorial}
              className="relative z-10 w-full max-w-[390px] h-full bg-[var(--stator-surface)] border-l border-[var(--stator-border)] flex flex-col stator-surface-floating"
            >
              <div className="px-4 py-3 border-b border-[var(--stator-border)] flex items-center justify-between shrink-0">
                <span className="text-xs font-semibold text-[var(--stator-fg)] capitalize">
                  Inspector {activeItem ? `· ${activeItem.typeCategory}` : ''}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileInspectorOpen(false)}
                  aria-label="Close Inspector"
                  className="w-8 h-8 rounded-md hover:bg-[var(--stator-surface-2)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 overflow-hidden">
                <StudioInspector
                  item={activeItem}
                  activeTab={inspectorTab}
                  onChangeTab={setInspectorTab}
                  isDirtySinceExport={Boolean(
                    activeItem &&
                      activeItem.status === 'completed' &&
                      exportedSignatures[activeItem.id] &&
                      exportedSignatures[activeItem.id] !==
                        buildPresetSignature(activeItem.targetFormat, activeItem.presetSettings)
                  )}
                  onStudioFeedback={triggerHud}
                  onUpdateTargetFormat={onUpdateTargetFormat}
                  onUpdatePresetSettings={onUpdatePresetSettings}
                  onPreviewPresetSettings={onPreviewPresetSettings}
                  onCommitPresetGesture={onCommitPresetGesture}
                  onStartConversion={onStartConversion}
                  onCancelConversion={onCancelConversion}
                  onReconnectFile={onReconnectFile}
                  onGenerateIconPack={handleGenerateIconPack}
                  onExtractVideoFrame={handleExtractFrame}
                  busyAction={busyToolAction === 'icon-pack' || busyToolAction === 'extract-frame' ? busyToolAction : null}
                  doneAction={doneToolAction === 'icon-pack' || doneToolAction === 'extract-frame' ? doneToolAction : null}
                  onReplaceVideoAudio={onReplaceVideoAudio}
                  eyedropperActive={eyedropperActive}
                  onToggleEyedropper={() => {
                    setCompareMode('edit');
                    setEyedropperActive((v) => !v);
                    setMobileInspectorOpen(false);
                  }}
                  onOpenInGifStudio={onOpenInGifStudio}
                  onToast={onToast}
                  onShowUndoToast={onShowUndoToast}
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* RIGHT CONTEXTUAL INSPECTOR (DESKTOP >= lg) */}
      <AnimatePresence initial={false}>
      {!rightCollapsed && (
        <motion.aside
          key="stator-right-inspector"
          initial={{ width: 0, opacity: 0, x: 16 }}
          animate={{ width: rightWidth, opacity: 1, x: 0 }}
          exit={{ width: 0, opacity: 0, x: 16 }}
          transition={{ duration: 0.21, ease: [0.22, 1, 0.36, 1] }}
          className="hidden lg:flex shrink-0 bg-[var(--stator-surface)] border-l border-[var(--stator-border)] relative flex-col overflow-hidden"
        >
          <div
            role="separator"
            aria-orientation="vertical"
            onPointerDown={handleDragResizeRight}
            className="hidden lg:block absolute top-0 left-0 w-1 h-full cursor-col-resize hover:bg-[var(--stator-border-control)] z-10"
          />
          <div className="px-4 py-2.5 border-b border-[var(--stator-border)] flex items-center justify-between shrink-0">
            <span className="text-xs font-medium text-[var(--stator-fg-muted)] capitalize">
              Inspector {activeItem ? `· ${activeItem.typeCategory}` : ''}
            </span>
            <button
              type="button"
              onClick={() => setRightCollapsed(true)}
              title="Collapse Inspector"
              aria-label="Collapse Inspector"
              className="hidden lg:inline-flex p-1 rounded hover:bg-[var(--stator-surface-2)] text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] cursor-pointer transition-all active:scale-[0.95]"
            >
              <PanelRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-hidden">
            <StudioInspector
              item={activeItem}
              activeTab={inspectorTab}
              onChangeTab={setInspectorTab}
              isDirtySinceExport={Boolean(
                activeItem &&
                  activeItem.status === 'completed' &&
                  exportedSignatures[activeItem.id] &&
                  exportedSignatures[activeItem.id] !==
                    buildPresetSignature(activeItem.targetFormat, activeItem.presetSettings)
              )}
              onStudioFeedback={triggerHud}
              onUpdateTargetFormat={onUpdateTargetFormat}
              onUpdatePresetSettings={onUpdatePresetSettings}
              onPreviewPresetSettings={onPreviewPresetSettings}
              onCommitPresetGesture={onCommitPresetGesture}
              onStartConversion={onStartConversion}
              onCancelConversion={onCancelConversion}
              onReconnectFile={onReconnectFile}
              onGenerateIconPack={handleGenerateIconPack}
              onExtractVideoFrame={handleExtractFrame}
              busyAction={busyToolAction === 'icon-pack' || busyToolAction === 'extract-frame' ? busyToolAction : null}
              doneAction={doneToolAction === 'icon-pack' || doneToolAction === 'extract-frame' ? doneToolAction : null}
              onReplaceVideoAudio={onReplaceVideoAudio}
              eyedropperActive={eyedropperActive}
              onToggleEyedropper={() => {
                setCompareMode('edit');
                setEyedropperActive((v) => !v);
              }}
              onOpenInGifStudio={onOpenInGifStudio}
              onToast={onToast}
              onShowUndoToast={onShowUndoToast}
            />
          </div>
        </motion.aside>
      )}
      </AnimatePresence>
      {showPdfModal && (
        <Suspense fallback={null}>
          <ImagesToPdfModal
            open={showPdfModal}
            imageItems={queuedImageItems}
            onClose={() => setShowPdfModal(false)}
          />
        </Suspense>
      )}
    </div>
  );
};
