import { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { MotionConfig, motion, AnimatePresence } from 'motion/react';
import { Sidebar, NAV_ITEMS } from './components/layout/Sidebar.tsx';
import { TopBar } from './components/layout/TopBar.tsx';
import { LandingPage } from './components/landing/LandingPage.tsx';
import type { LandingLaunchTarget } from './components/landing/landingData.ts';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LegalRoute, legalRouteToPath, parseLegalRoute } from './lib/links.ts';
import { playUiSound } from './lib/uiSound.ts';
import {
  SharedMediaProvider,
  UnifiedStudioMode,
  navToolToUnifiedMode,
  unifiedModeToDefaultNav,
  useSharedMedia,
} from './lib/sharedMediaContext.tsx';
import { UnifiedStudioBar, getUnifiedModeDirection } from './components/studio/UnifiedStudioBar.tsx';
import { SharedMediaTray } from './components/studio/SharedMediaTray.tsx';
import {
  RouteTransition,
  SectionProgressBar,
  WorkspaceSkeleton,
} from './components/ui/MotionPrimitives.tsx';

import { isDesktopPreviewMode, shouldLoadDesktopWorkstation } from './lib/runtimeAdapter.ts';

const DesktopWorkstation = lazy(() =>
  import('./desktop/DesktopWorkstation.tsx').then((m) => ({ default: m.DesktopWorkstation }))
);

const HomeDashboard = lazy(() =>
  import('./components/HomeDashboard.tsx').then((m) => ({ default: m.HomeDashboard }))
);
const ProjectsView = lazy(() =>
  import('./components/ProjectsView.tsx').then((m) => ({ default: m.ProjectsView }))
);
const StatorStudio = lazy(() =>
  import('./components/studio/StatorStudio.tsx').then((m) => ({ default: m.StatorStudio }))
);
const ExportCenterModal = lazy(() =>
  import('./components/studio/ExportCenterModal.tsx').then((m) => ({ default: m.ExportCenterModal }))
);
const CommandPalette = lazy(() =>
  import('./components/CommandPalette.tsx').then((m) => ({ default: m.CommandPalette }))
);
const PresetModal = lazy(() =>
  import('./components/PresetModal.tsx').then((m) => ({ default: m.PresetModal }))
);
const NewProjectModal = lazy(() =>
  import('./components/NewProjectModal.tsx').then((m) => ({ default: m.NewProjectModal }))
);
const ToolsDirectoryModal = lazy(() =>
  import('./components/ToolsDirectoryModal.tsx').then((m) => ({ default: m.ToolsDirectoryModal }))
);
const StudioShortcutsModal = lazy(() =>
  import('./components/studio/StudioShortcutsModal.tsx').then((m) => ({ default: m.StudioShortcutsModal }))
);

const GifStudioPanel = lazy(() =>
  import('./components/GifStudioPanel.tsx').then((m) => ({ default: m.GifStudioPanel }))
);
const DesignLabPanel = lazy(() =>
  import('./components/DesignLabPanel.tsx').then((m) => ({ default: m.DesignLabPanel }))
);
const MotionLabPanel = lazy(() =>
  import('./components/MotionLabPanel.tsx').then((m) => ({ default: m.MotionLabPanel }))
);
const AudioLabPanel = lazy(() =>
  import('./components/AudioLabPanel.tsx').then((m) => ({ default: m.AudioLabPanel }))
);
const PdfDevLabPanel = lazy(() =>
  import('./components/PdfDevLabPanel.tsx').then((m) => ({ default: m.PdfDevLabPanel }))
);
const QualityLabView = lazy(() =>
  import('./components/QualityLabView.tsx').then((m) => ({ default: m.QualityLabView }))
);
const SmartPipelinesView = lazy(() =>
  import('./components/SmartPipelinesView.tsx').then((m) => ({ default: m.SmartPipelinesView }))
);
const HistoryWorkspaceView = lazy(() =>
  import('./components/HistoryWorkspaceView.tsx').then((m) => ({ default: m.HistoryWorkspaceView }))
);
const SettingsView = lazy(() =>
  import('./components/SettingsView.tsx').then((m) => ({ default: m.SettingsView }))
);
const GuideWorkspaceView = lazy(() =>
  import('./components/GuideWorkspaceView.tsx').then((m) => ({ default: m.GuideWorkspaceView }))
);
const PrivacyPolicy = lazy(() =>
  import('./components/PrivacyPolicy.tsx').then((m) => ({ default: m.PrivacyPolicy }))
);
const TermsOfService = lazy(() =>
  import('./components/TermsOfService.tsx').then((m) => ({ default: m.TermsOfService }))
);
const CopyrightNotice = lazy(() =>
  import('./components/CopyrightNotice.tsx').then((m) => ({ default: m.CopyrightNotice }))
);
import { buildOutputFilename } from './utils/formatCapabilities.ts';
import { useTheme } from './lib/theme.ts';
import { useStatorSettings } from './lib/settingsStore.ts';
import { UndoToast } from './components/ui/Primitives.tsx';
import { NavToolId } from './types/settings.ts';
import { ProjectType } from './types/project.ts';
import { GifStudioTabId } from './components/gif-studio/types.ts';
import type { DesignLabTabId } from './components/DesignLabPanel.tsx';
import type { MotionLabTabId } from './components/MotionLabPanel.tsx';
import type { AudioLabTabId } from './components/AudioLabPanel.tsx';
import type { PdfDevLabTabId } from './components/PdfDevLabPanel.tsx';
import { IncomingMediaInput, useConversionQueue } from './hooks/useConversionQueue.ts';
import { useProjectWorkspace } from './hooks/useProjectWorkspace.ts';
import { isPipelineCompatibleWithCategory } from './lib/pipelineRecipes.ts';

const STUDIO_TOOL_IDS = new Set<NavToolId>([
  'converter',
  'compressor',
  'video',
  'images',
  'audio',
  'batch',
]);

const VIEW_TITLES: Record<NavToolId, string> = {
  home: 'Home',
  projects: 'Projects',
  history: 'History',
  converter: 'Converter Studio',
  compressor: 'Compressor',
  video: 'Video Studio',
  images: 'Image Studio',
  audio: 'Audio Studio',
  'gif-studio': 'GIF & Animation',
  'design-lab': 'Design Lab',
  'motion-lab': 'Motion Lab',
  'audio-lab': 'Audio Workshop',
  'pdf-dev-lab': 'PDF & Dev Lab',
  batch: 'Batch Queue',
  'quality-lab': 'Quality Lab',
  pipelines: 'Smart Pipelines',
  presets: 'Saved Presets',
  settings: 'Settings',
  help: 'Help & Engine',
};

const DESIGN_LAB_TAB_LABELS: Record<DesignLabTabId, string> = {
  'bg-remover': 'Background Remover',
  markup: 'Annotate & Markup',
  'color-grade': 'Color Grade & Curves',
  'trace-qr': 'SVG Tracer & QR',
  mockup: 'Device Mockups',
  collage: 'Collage Grid',
  svg: 'SVG Studio',
  palette: 'Palette Extractor',
};

const MOTION_LAB_TAB_LABELS: Record<MotionLabTabId, string> = {
  'timed-text': 'Timed Text & Captions',
  'clip-merger': 'Multi-Clip Merger',
  'srt-editor': 'SRT Subtitle Editor',
  storyboard: 'Storyboard Grid',
  'pip-split': 'PiP & Split Screen',
  'waveform-video': 'Waveform Video',
};

const AUDIO_LAB_TAB_LABELS: Record<AudioLabTabId, string> = {
  recorder: 'Voice Recorder',
  'pitch-loop': 'Pitch & Loop',
  'eq-spectrogram': 'Spectrogram, EQ & BPM',
};

const PDF_DEV_LAB_TAB_LABELS: Record<PdfDevLabTabId, string> = {
  pdf: 'PDF Tools & Signer',
  'exif-privacy': 'EXIF & Privacy',
  'image-diff': 'Image Diff',
  'dev-assets': 'Dev Assets',
  analyzer: 'Media Analyzer',
};

const GIF_STUDIO_TAB_LABELS: Record<GifStudioTabId, string> = {
  maker: 'GIF Maker',
  'video-to-anim': 'Video to Animation',
  splitter: 'Frame Splitter',
  optimizer: 'GIF Optimizer',
  sprites: 'Sprite Sheets',
  recorder: 'Screen Recorder',
  repair: 'GIF Repair',
};

const TRACKABLE_TOOL_IDS = new Set<NavToolId>([
  'video',
  'gif-studio',
  'motion-lab',
  'images',
  'design-lab',
  'audio',
  'audio-lab',
  'pdf-dev-lab',
  'converter',
  'compressor',
  'batch',
  'quality-lab',
  'pipelines',
]);

export default function App() {
  const { theme, isDark, setTheme, toggleTheme } = useTheme();
  const { settings, updateSettings, resetSettings } = useStatorSettings();

  const [viewMode, setViewMode] = useState<'landing' | 'studio'>('landing');
  const [activeNav, setActiveNav] = useState<NavToolId>('home');
  const [gifStudioTab, setGifStudioTab] = useState<GifStudioTabId>('maker');
  const [designLabTab, setDesignLabTab] = useState<DesignLabTabId>('bg-remover');
  const [motionLabTab, setMotionLabTab] = useState<MotionLabTabId>('timed-text');
  const [audioLabTab, setAudioLabTab] = useState<AudioLabTabId>('recorder');
  const [pdfDevLabTab, setPdfDevLabTab] = useState<PdfDevLabTabId>('pdf');
  const [activeStageItemId, setActiveStageItemId] = useState<string | null>(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [isPresetModalOpen, setIsPresetModalOpen] = useState(false);
  const [isExportCenterOpen, setIsExportCenterOpen] = useState(false);
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false);
  const [isToolsDirectoryOpen, setIsToolsDirectoryOpen] = useState(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState(false);
  const [legalRoute, setLegalRoute] = useState<LegalRoute>(() =>
    typeof window !== 'undefined'
      ? parseLegalRoute(window.location.pathname, window.location.hash)
      : 'none'
  );

  const globalFileInputRef = useRef<HTMLInputElement>(null);
  const projectJsonInputRef = useRef<HTMLInputElement>(null);

  const [customUndoToast, setCustomUndoToast] = useState<{
    id: number;
    message: string;
    onUndo: () => void;
    undoLabel?: string;
    durationMs: number;
  } | null>(null);
  const customToastTimerRef = useRef<number | null>(null);

  const dismissCustomToast = useCallback(() => {
    if (customToastTimerRef.current) {
      window.clearTimeout(customToastTimerRef.current);
      customToastTimerRef.current = null;
    }
    setCustomUndoToast(null);
  }, []);

  const showUndoToast = useCallback(
    (message: string, onUndo: () => void, undoLabel = 'Undo', durationMs = 5000) => {
      if (customToastTimerRef.current) {
        window.clearTimeout(customToastTimerRef.current);
      }
      const id = Date.now() + Math.random();
      setCustomUndoToast({ id, message, onUndo, undoLabel, durationMs });
      customToastTimerRef.current = window.setTimeout(() => {
        setCustomUndoToast((curr) => (curr && curr.id === id ? null : curr));
        customToastTimerRef.current = null;
      }, durationMs);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (customToastTimerRef.current) window.clearTimeout(customToastTimerRef.current);
    };
  }, []);

  const {
    queue,
    setQueue,
    history,
    ephemeralMode,
    isPaused,
    globalPreset,
    toastMessage,
    canUndoClear,
    showToast,
    dismissToast,
    canUndoEdit,
    canRedoEdit,
    undoEditLabel,
    redoEditLabel,
    editHistoryPast,
    editHistoryFuture,
    clearEditHistory,
    handleUndoEdit,
    handleRedoEdit,
    handleJumpToPastEdit,
    handleJumpToFutureEdit,
    exportedSignatures,
    lastStudioHudEvent,
    handleToggleEphemeralMode,
    handleDeleteHistoryEntry,
    handleClearAllHistory,
    handleWipeAllData,
    handleFilesSelected,
    handleReconnectItemFile,
    handleLoadSampleFiles,
    handleRemoveItem,
    handleReorderItem,
    handleReorderQueue,
    handleClearQueue,
    handleUndoClearQueue,
    handleUpdateTargetFormat,
    handleBatchUpdateFormat,
    batchRenameRule,
    setBatchRenameRule,
    handleApplyBatchRename,
    handleBulkSetFormatForItems,
    handleApplyPresetToSelectedItems,
    handleConvertSelected,
    handleRemoveSelected,
    handleUpdatePresetSettings,
    handlePreviewPresetSettings,
    handleCommitPresetGesture,
    handleApplyPresetToCategory,
    handleApplyPreset,
    handleSplitItemSegment,
    handleMergeClips,
    handleReplaceVideoAudio,
    handleStartConversion,
    handleCancelConversion,
    handleTogglePause,
    handleConvertAll,
    exportOutputsZip,
    exportOutputsToFolder,
    wasmLoadProgress,
  } = useConversionQueue({
    filenameTemplate: settings.filenameTemplate,
    maxImageWorkers: settings.maxImageWorkers,
    defaultCompressionGoal: settings.defaultCompressionGoal,
    defaultNormalizeAudio: settings.defaultNormalizeAudio,
    defaultStripMetadata: settings.defaultStripMetadata,
    preferredVideoEngine: settings.preferredVideoEngine,
  });

  const projectWorkspace = useProjectWorkspace({
    autosaveProjects: settings.autosaveProjects,
    cacheSmallMediaThresholdMb: settings.cacheSmallMediaThresholdMb,
    ephemeralMode,
    filenameTemplate: settings.filenameTemplate,
    queue,
    setQueue,
    onFilesSelected: handleFilesSelected,
    onClearEditHistory: clearEditHistory,
    onToast: showToast,
  });

  // Keep active stage item valid when queue changes
  useEffect(() => {
    if (queue.length === 0) {
      setActiveStageItemId(null);
      return;
    }
    if (!activeStageItemId || !queue.some((q) => q.id === activeStageItemId)) {
      setActiveStageItemId(queue[0].id);
    }
  }, [queue, activeStageItemId]);

  // URL navigation (/privacy, /terms, /dmca, /)
  useEffect(() => {
    const syncPath = () => {
      setLegalRoute(parseLegalRoute(window.location.pathname, window.location.hash));
    };
    syncPath();
    window.addEventListener('popstate', syncPath);
    window.addEventListener('hashchange', syncPath);
    return () => {
      window.removeEventListener('popstate', syncPath);
      window.removeEventListener('hashchange', syncPath);
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (legalRoute === 'privacy') document.title = 'Stator — Privacy Policy';
    else if (legalRoute === 'terms') document.title = 'Stator — Software Terms & License';
    else if (legalRoute === 'dmca') document.title = 'Stator — Copyright & DMCA Notice';
    else document.title = 'Stator';
  }, [legalRoute]);

  const navigateLegal = (route: LegalRoute) => {
    setLegalRoute(route);
    const targetPath = legalRouteToPath(route);
    if (window.location.pathname !== targetPath || window.location.hash) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const exitLegalRoute = () => {
    setLegalRoute('none');
    const homePath = legalRouteToPath('none');
    if (window.location.pathname !== homePath) {
      window.history.pushState({}, '', homePath);
    }
  };

  const isDesktopWorkstationActive = shouldLoadDesktopWorkstation();
  const desktopPreviewMode = isDesktopPreviewMode();

  // Global Cmd/Ctrl+K + Ctrl/Cmd+Z / Shift+Z
  useEffect(() => {
    if (isDesktopWorkstationActive) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      } else if (
        (e.metaKey || e.ctrlKey) &&
        e.key.toLowerCase() === 'z' &&
        STUDIO_TOOL_IDS.has(activeNav)
      ) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        e.preventDefault();
        if (e.shiftKey) handleRedoEdit();
        else handleUndoEdit();
      } else if (e.key === '?' && viewMode === 'studio' && !e.metaKey && !e.ctrlKey && !e.altKey) {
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
        e.preventDefault();
        setIsShortcutsOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isDesktopWorkstationActive, activeNav, viewMode, handleUndoEdit, handleRedoEdit]);

  // Global Cmd/Ctrl+V clipboard media paste
  const openFilesSmartRef = useRef(projectWorkspace.openFilesInSmartProject);
  openFilesSmartRef.current = projectWorkspace.openFilesInSmartProject;

  useEffect(() => {
    if (isDesktopWorkstationActive) return;
    const handlePaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      const items = e.clipboardData?.files;
      if (items && items.length > 0) {
        e.preventDefault();
        const files = Array.from(items);
        void openFilesSmartRef.current(files).then((proj) => {
          exitLegalRoute();
          setViewMode('studio');
          setActiveNav(proj.type === 'image' ? 'images' : proj.type === 'audio' ? 'audio' : proj.type === 'video' ? 'video' : 'converter');
          showToast(`Opened ${files.length} pasted file${files.length === 1 ? '' : 's'} in Studio`);
        });
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isDesktopWorkstationActive, showToast]);

  const handleSelectNav = (id: NavToolId) => {
    exitLegalRoute();
    setViewMode('studio');
    if (id === 'presets') {
      setIsPresetModalOpen(true);
      return;
    }
    setActiveNav(id);

    if (TRACKABLE_TOOL_IDS.has(id)) {
      const nextRecent = [id, ...settings.recentTools.filter((t) => t !== id)].slice(0, 6);
      updateSettings({ recentTools: nextRecent });
    }

    // If user focuses a category tool (video, images, audio), jump active item to a matching file if available
    if (id === 'video') {
      const match = queue.find((q) => q.typeCategory === 'video');
      if (match) setActiveStageItemId(match.id);
    } else if (id === 'images') {
      const match = queue.find((q) => q.typeCategory === 'image');
      if (match) setActiveStageItemId(match.id);
    } else if (id === 'audio') {
      const match = queue.find((q) => q.typeCategory === 'audio');
      if (match) setActiveStageItemId(match.id);
    }
  };

  const handleOpenGifStudioTab = (tab: GifStudioTabId) => {
    exitLegalRoute();
    setViewMode('studio');
    setGifStudioTab(tab);
    setActiveNav('gif-studio');
    const nextRecent: NavToolId[] = [
      'gif-studio' as NavToolId,
      ...settings.recentTools.filter((t) => t !== 'gif-studio'),
    ].slice(0, 6);
    updateSettings({ recentTools: nextRecent });
  };

  const handleOpenDesignLabTab = (tab: DesignLabTabId) => {
    exitLegalRoute();
    setViewMode('studio');
    setDesignLabTab(tab);
    setActiveNav('design-lab');
    const nextRecent: NavToolId[] = [
      'design-lab' as NavToolId,
      ...settings.recentTools.filter((t) => t !== 'design-lab'),
    ].slice(0, 6);
    updateSettings({ recentTools: nextRecent });
  };

  const handleOpenMotionLabTab = (tab: MotionLabTabId) => {
    exitLegalRoute();
    setViewMode('studio');
    setMotionLabTab(tab);
    setActiveNav('motion-lab');
    const nextRecent: NavToolId[] = [
      'motion-lab' as NavToolId,
      ...settings.recentTools.filter((t) => t !== 'motion-lab'),
    ].slice(0, 6);
    updateSettings({ recentTools: nextRecent });
  };

  const handleOpenAudioLabTab = (tab: AudioLabTabId) => {
    exitLegalRoute();
    setViewMode('studio');
    setAudioLabTab(tab);
    setActiveNav('audio-lab');
    const nextRecent: NavToolId[] = [
      'audio-lab' as NavToolId,
      ...settings.recentTools.filter((t) => t !== 'audio-lab'),
    ].slice(0, 6);
    updateSettings({ recentTools: nextRecent });
  };

  const handleOpenPdfDevLabTab = (tab: PdfDevLabTabId) => {
    exitLegalRoute();
    setViewMode('studio');
    setPdfDevLabTab(tab);
    setActiveNav('pdf-dev-lab');
    const nextRecent: NavToolId[] = [
      'pdf-dev-lab' as NavToolId,
      ...settings.recentTools.filter((t) => t !== 'pdf-dev-lab'),
    ].slice(0, 6);
    updateSettings({ recentTools: nextRecent });
  };

  const handleCreateNewProject = async (type: ProjectType) => {
    exitLegalRoute();
    setViewMode('studio');
    const nextTypes = [type, ...settings.recentProjectTypes.filter((t) => t !== type)].slice(0, 4);
    updateSettings({ recentProjectTypes: nextTypes });

    if (type === 'gif') {
      setActiveNav('gif-studio');
      await projectWorkspace.createProject('gif');
      return;
    }
    await projectWorkspace.createProject(type);
    const navTarget: NavToolId =
      type === 'video'
        ? 'video'
        : type === 'image'
        ? 'images'
        : type === 'audio'
        ? 'audio'
        : type === 'batch'
        ? 'batch'
        : 'converter';
    setActiveNav(navTarget);
  };

  const handleOpenExistingProject = async (projectId: string) => {
    exitLegalRoute();
    setViewMode('studio');
    const opened = await projectWorkspace.openProject(projectId);
    if (!opened) return;
    if (opened.type === 'gif') setActiveNav('gif-studio');
    else if (opened.type === 'video') setActiveNav('video');
    else if (opened.type === 'image') setActiveNav('images');
    else if (opened.type === 'audio') setActiveNav('audio');
    else if (opened.type === 'batch') setActiveNav('batch');
    else setActiveNav('converter');
  };

  const handleIncomingMediaFiles = async (files: IncomingMediaInput[]) => {
    if (!files || files.length === 0) return;
    exitLegalRoute();
    setViewMode('studio');
    const proj = await projectWorkspace.openFilesInSmartProject(files);
    const navTarget: NavToolId =
      files.length > 1
        ? 'batch'
        : proj.type === 'video'
        ? 'video'
        : proj.type === 'image'
        ? 'images'
        : proj.type === 'audio'
        ? 'audio'
        : 'converter';
    setActiveNav(navTarget);
  };

  const handleLaunchFromLanding = (target?: LandingLaunchTarget) => {
    exitLegalRoute();
    setViewMode('studio');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    if (!target) {
      setActiveNav('home');
      return;
    }
    if (target.kind === 'nav') {
      handleSelectNav(target.nav);
    } else if (target.kind === 'mode') {
      handleSwitchUnifiedMode(target.mode);
    } else if (target.kind === 'design') {
      handleOpenDesignLabTab(target.tab);
    } else if (target.kind === 'motion') {
      handleOpenMotionLabTab(target.tab);
    } else if (target.kind === 'audio') {
      handleOpenAudioLabTab(target.tab);
    } else if (target.kind === 'pdf-dev') {
      handleOpenPdfDevLabTab(target.tab);
    } else if (target.kind === 'gif') {
      handleOpenGifStudioTab(target.tab);
    }
  };

  const handleOpenLandingPage = () => {
    exitLegalRoute();
    setViewMode('landing');
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleTogglePinTool = (id: NavToolId) => {
    const exists = settings.pinnedTools.includes(id);
    const next = exists
      ? settings.pinnedTools.filter((t) => t !== id)
      : [...settings.pinnedTools, id].slice(0, 8);
    updateSettings({ pinnedTools: next });
  };

  const readyCount = queue.filter((i) => i.status === 'ready' && !i.needsReconnect).length;
  const completedCount = queue.filter((i) => i.status === 'completed').length;
  const prevCompletedCountRef = useRef(completedCount);
  useEffect(() => {
    if (completedCount > prevCompletedCountRef.current) {
      playUiSound('success');
    }
    prevCompletedCountRef.current = completedCount;
  }, [completedCount]);

  useEffect(() => {
    if (!toastMessage) return;
    if (/fail|error|invalid|could not|unable|unsupported/i.test(toastMessage)) {
      playUiSound('subtleError');
    }
  }, [toastMessage]);

  const isStudioView = legalRoute === 'none' && STUDIO_TOOL_IDS.has(activeNav);
  const activeUnifiedMode: UnifiedStudioMode | null =
    legalRoute === 'none' ? navToolToUnifiedMode(activeNav) : null;
  const prevUnifiedModeRef = useRef<UnifiedStudioMode | null>(activeUnifiedMode);
  const routeDirection = getUnifiedModeDirection(prevUnifiedModeRef.current, activeUnifiedMode);
  useEffect(() => {
    prevUnifiedModeRef.current = activeUnifiedMode;
  }, [activeUnifiedMode]);

  const handleSwitchUnifiedMode = (mode: UnifiedStudioMode) => {
    exitLegalRoute();
    const targetNav = unifiedModeToDefaultNav(mode);
    handleSelectNav(targetNav);
  };

  const workspaceTrail = (() => {
    if (legalRoute !== 'none' || activeNav === 'home') return undefined;
    if (activeNav === 'design-lab') {
      return {
        rootLabel: 'Studio',
        sectionLabel: 'Design Lab',
        subLabel: DESIGN_LAB_TAB_LABELS[designLabTab],
      };
    }
    if (activeNav === 'motion-lab') {
      return {
        rootLabel: 'Studio',
        sectionLabel: 'Motion Lab',
        subLabel: MOTION_LAB_TAB_LABELS[motionLabTab],
      };
    }
    if (activeNav === 'audio-lab') {
      return {
        rootLabel: 'Studio',
        sectionLabel: 'Audio Workshop',
        subLabel: AUDIO_LAB_TAB_LABELS[audioLabTab],
      };
    }
    if (activeNav === 'pdf-dev-lab') {
      return {
        rootLabel: 'Studio',
        sectionLabel: 'PDF & Dev Lab',
        subLabel: PDF_DEV_LAB_TAB_LABELS[pdfDevLabTab],
      };
    }
    if (activeNav === 'gif-studio') {
      return {
        rootLabel: 'Studio',
        sectionLabel: 'GIF Studio',
        subLabel: GIF_STUDIO_TAB_LABELS[gifStudioTab],
      };
    }
    return {
      rootLabel: 'Studio',
      sectionLabel: VIEW_TITLES[activeNav],
    };
  })();

  const isReducedMotion = settings.motionPreference === 'reduced';

  return (
    <MotionConfig reducedMotion={isReducedMotion ? 'always' : 'user'}>
      <SharedMediaProvider
        queue={queue}
        activeStageItemId={activeStageItemId}
        onSelectStageItem={setActiveStageItemId}
        onIncomingMediaFiles={(files) => {
          void handleFilesSelected(files);
        }}
        onRemoveQueueItem={handleRemoveItem}
        onClearQueue={handleClearQueue}
        onUndoClearQueue={handleUndoClearQueue}
        onSwitchStudioMode={handleSwitchUnifiedMode}
        onToast={showToast}
        onShowUndoToast={showUndoToast}
      >
      {isDesktopWorkstationActive ? (
        <Suspense
          fallback={
            <div className="h-screen w-screen bg-[var(--stator-canvas)] text-[var(--stator-fg)]" />
          }
        >
          <DesktopWorkstation
            isDark={isDark}
            previewMode={desktopPreviewMode}
            onToggleTheme={() => {
              const next = isDark ? 'light' : 'dark';
              setTheme(next);
              updateSettings({ theme: next });
            }}
          />
        </Suspense>
      ) : (
      <div className="min-h-screen bg-[var(--stator-canvas)] text-[var(--stator-fg)] flex font-sans selection:bg-[var(--stator-cta-bg)] selection:text-[var(--stator-cta-fg)]">
        <input
          ref={globalFileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              void handleIncomingMediaFiles(Array.from(e.target.files));
              e.target.value = '';
            }
          }}
        />
        <input
          ref={projectJsonInputRef}
          type="file"
          accept=".json,.stator.json,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void projectWorkspace.importProjectFile(f);
            e.target.value = '';
          }}
        />

        {viewMode === 'landing' && legalRoute === 'none' ? (
          <motion.div
            key="stator-landing-shell"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="flex-1 min-w-0"
          >
            <LandingPage
              isDark={isDark}
              onToggleTheme={() => {
                const next = isDark ? 'light' : 'dark';
                setTheme(next);
                updateSettings({ theme: next });
              }}
              onLaunchStudio={handleLaunchFromLanding}
              onLoadSamples={async () => {
                setViewMode('studio');
                await projectWorkspace.createProject('batch', 'Sample Media Session');
                const loaded = await handleLoadSampleFiles();
                if (loaded.length > 0) {
                  setActiveNav('batch');
                }
              }}
              onDropFiles={(files) => {
                void handleIncomingMediaFiles(files);
              }}
              onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
              onNavigateLegal={(r) => navigateLegal(r)}
            />
          </motion.div>
        ) : (
        <motion.div
          key="stator-studio-shell"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
          className="flex-1 flex min-w-0 min-h-screen lg:h-[100dvh] lg:overflow-hidden"
        >
        <a href="#main-content" className="stator-skip-link">
          Skip to main content
        </a>
        {/* Persistent Left Navigation Sidebar */}
        <Sidebar
          activeNav={activeNav}
          onSelectNav={handleSelectNav}
          onOpenToolsDirectory={() => setIsToolsDirectoryOpen(true)}
          collapsed={settings.sidebarCollapsed}
          onToggleCollapse={() =>
            updateSettings({ sidebarCollapsed: !settings.sidebarCollapsed })
          }
          width={settings.sidebarWidth}
          onChangeWidth={(sidebarWidth) => updateSettings({ sidebarWidth })}
          pinnedTools={settings.pinnedTools}
          recentTools={settings.recentTools}
          onTogglePinTool={handleTogglePinTool}
          projectCount={projectWorkspace.projects.length}
          historyCount={history.length}
          queuedCount={queue.length}
          ephemeralMode={ephemeralMode}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onOpenLandingPage={handleOpenLandingPage}
        />

        {/* Main Shell Column */}
        <div className="flex-1 flex flex-col min-w-0 min-h-screen lg:min-h-0 lg:h-full lg:overflow-hidden">
          <TopBar
            viewTitle={
              legalRoute === 'privacy'
                ? 'Privacy Policy'
                : legalRoute === 'terms'
                ? 'Software Terms & License'
                : legalRoute === 'dmca'
                ? 'Copyright & DMCA Notice'
                : VIEW_TITLES[activeNav]
            }
            workspaceTrail={workspaceTrail}
            isStudioView={isStudioView}
            isHomeView={legalRoute === 'none' && activeNav === 'home'}
            projectName={projectWorkspace.activeProject?.name || 'Active Studio'}
            onRenameProject={(name) => {
              if (projectWorkspace.activeProjectId) {
                void projectWorkspace.renameProject(projectWorkspace.activeProjectId, name);
              }
            }}
            onNavigateHome={() => {
              exitLegalRoute();
              setActiveNav('home');
            }}
            saveStatus={projectWorkspace.saveStatus}
            canUndo={canUndoEdit}
            canRedo={canRedoEdit}
            undoLabel={undoEditLabel}
            redoLabel={redoEditLabel}
            editHistoryPast={editHistoryPast}
            editHistoryFuture={editHistoryFuture}
            snapshots={projectWorkspace.activeProject?.snapshots}
            onUndo={handleUndoEdit}
            onRedo={handleRedoEdit}
            onJumpToPastEdit={handleJumpToPastEdit}
            onJumpToFutureEdit={handleJumpToFutureEdit}
            onSaveSnapshot={
              projectWorkspace.activeProject
                ? () => void projectWorkspace.createProjectSnapshot()
                : undefined
            }
            onRestoreSnapshot={
              projectWorkspace.activeProject
                ? (snapId) => void projectWorkspace.restoreProjectSnapshot(snapId)
                : undefined
            }
            onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
            onOpenShortcuts={() => setIsShortcutsOpen(true)}
            onOpenExportCenter={() => setIsExportCenterOpen(true)}
            onOpenNewProjectModal={() => setIsNewProjectModalOpen(true)}
            readyCount={readyCount}
            completedCount={completedCount}
            theme={theme}
            isDark={isDark}
            onThemeChange={(m) => {
              setTheme(m);
              updateSettings({ theme: m });
            }}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          />

          <SectionProgressBar />
          <OfflineIndicator />

          {activeUnifiedMode && (
            <UnifiedStudioBarContainer
              activeMode={activeUnifiedMode}
              onSelectMode={handleSwitchUnifiedMode}
            />
          )}

          <main id="main-content" tabIndex={-1} className="flex-1 min-h-0 flex flex-col min-w-0 lg:overflow-hidden focus:outline-none">
            <RouteTransition
              routeKey={legalRoute !== 'none' ? legalRoute : isStudioView ? 'studio' : activeNav}
              direction={routeDirection}
              className={`flex-1 min-h-0 flex flex-col min-w-0 ${
                isStudioView ? 'lg:overflow-hidden' : 'lg:overflow-y-auto'
              }`}
            >
            <ErrorBoundary
              scopeLabel={NAV_ITEMS.find((n) => n.id === activeNav)?.label || 'Workspace'}
              resetKey={`${activeNav}:${legalRoute}`}
            >
            <Suspense fallback={<WorkspaceSkeleton />}>
            {legalRoute === 'privacy' ? (
              <PrivacyPolicy
                onBack={() => navigateLegal('none')}
                onNavigateLegal={(r) => navigateLegal(r)}
              />
            ) : legalRoute === 'terms' ? (
              <TermsOfService
                onBack={() => navigateLegal('none')}
                onNavigateLegal={(r) => navigateLegal(r)}
              />
            ) : legalRoute === 'dmca' ? (
              <CopyrightNotice
                onBack={() => navigateLegal('none')}
                onNavigateLegal={(r) => navigateLegal(r)}
              />
            ) : activeNav === 'home' ? (
              <HomeDashboard
                projects={projectWorkspace.projects}
                ephemeralMode={ephemeralMode}
                recentProjectTypes={settings.recentProjectTypes}
                onCreateProject={(type) => void handleCreateNewProject(type)}
                onOpenNewProjectModal={() => setIsNewProjectModalOpen(true)}
                onOpenProject={(id) => void handleOpenExistingProject(id)}
                onRenameProject={(id, name) => void projectWorkspace.renameProject(id, name)}
                onDuplicateProject={(id) => void projectWorkspace.duplicateProject(id)}
                onTogglePinProject={(id) => void projectWorkspace.togglePinProject(id)}
                onDeleteProject={(id) => void projectWorkspace.removeProject(id)}
                onExportProjectJson={projectWorkspace.exportProjectFile}
                onImportProjectJson={(file) => void projectWorkspace.importProjectFile(file)}
                onImportMediaFiles={(files) => void handleIncomingMediaFiles(files)}
                onLoadSamples={async () => {
                  await projectWorkspace.createProject('batch', 'Sample Media Session');
                  const loaded = await handleLoadSampleFiles();
                  if (loaded.length > 0) {
                    setActiveNav('batch');
                  }
                }}
                onOpenAllProjects={() => setActiveNav('projects')}
                onLaunchUnifiedMode={handleSwitchUnifiedMode}
              />
            ) : activeNav === 'projects' ? (
              <ProjectsView
                projects={projectWorkspace.projects}
                onCreateProject={(type) => void handleCreateNewProject(type)}
                onOpenNewProjectModal={() => setIsNewProjectModalOpen(true)}
                onOpenProject={(id) => void handleOpenExistingProject(id)}
                onRenameProject={(id, name) => void projectWorkspace.renameProject(id, name)}
                onDuplicateProject={(id) => void projectWorkspace.duplicateProject(id)}
                onTogglePinProject={(id) => void projectWorkspace.togglePinProject(id)}
                onDeleteProject={(id) => void projectWorkspace.removeProject(id)}
                onExportProjectJson={projectWorkspace.exportProjectFile}
                onImportProjectJson={(file) => void projectWorkspace.importProjectFile(file)}
              />
            ) : isStudioView ? (
              <StatorStudio
                activeTool={activeNav}
                project={projectWorkspace.activeProject}
                queue={queue}
                activeItemId={activeStageItemId}
                onSelectActiveItem={setActiveStageItemId}
                onFilesDropped={(files) => void handleIncomingMediaFiles(files)}
                onAddFilesClick={() => globalFileInputRef.current?.click()}
                onLoadSamples={() => void handleLoadSampleFiles()}
                onRemoveItem={handleRemoveItem}
                onReorderItem={handleReorderItem}
                onReorderQueue={handleReorderQueue}
                onUpdateTargetFormat={handleUpdateTargetFormat}
                onBatchUpdateFormat={handleBatchUpdateFormat}
                onUpdatePresetSettings={handleUpdatePresetSettings}
                onPreviewPresetSettings={handlePreviewPresetSettings}
                onCommitPresetGesture={handleCommitPresetGesture}
                onApplyPresetToCategory={handleApplyPresetToCategory}
                onStartConversion={(id) => void handleStartConversion(id)}
                onCancelConversion={handleCancelConversion}
                onConvertAll={() => void handleConvertAll()}
                onTogglePause={handleTogglePause}
                isPaused={isPaused}
                onReconnectFile={handleReconnectItemFile}
                onSplitClip={handleSplitItemSegment}
                onMergeClips={(ids, mode, fmt) => void handleMergeClips(ids, mode, fmt)}
                onReplaceVideoAudio={(id, audio) => void handleReplaceVideoAudio(id, audio)}
                onRestoreSnapshot={(snapId) => void projectWorkspace.restoreProjectSnapshot(snapId)}
                leftWidth={settings.leftPanelWidth}
                rightWidth={settings.rightPanelWidth}
                onResizeLeft={(leftPanelWidth) => updateSettings({ leftPanelWidth })}
                onResizeRight={(rightPanelWidth) => updateSettings({ rightPanelWidth })}
                showCheckerboardDefault={settings.showCheckerboardDefault}
                wasmLoadProgress={wasmLoadProgress}
                exportedSignatures={exportedSignatures}
                externalHudEvent={lastStudioHudEvent}
                onOpenInGifStudio={handleOpenGifStudioTab}
                onSendToLab={(target, label) => {
                  handleLaunchFromLanding(target);
                  showToast(`Opened active media in ${label}`);
                }}
                onOpenShortcuts={() => setIsShortcutsOpen(true)}
                batchRenameRule={batchRenameRule}
                onChangeBatchRenameRule={setBatchRenameRule}
                onApplyBatchRename={handleApplyBatchRename}
                onBulkSetFormatForItems={handleBulkSetFormatForItems}
                onApplyPresetToSelectedItems={handleApplyPresetToSelectedItems}
                onConvertSelected={(ids) => void handleConvertSelected(ids)}
                onRemoveSelected={handleRemoveSelected}
                canUndo={canUndoEdit}
                canRedo={canRedoEdit}
                undoLabel={undoEditLabel}
                redoLabel={redoEditLabel}
                onUndo={handleUndoEdit}
                onRedo={handleRedoEdit}
                onToast={showToast}
                onShowUndoToast={showUndoToast}
              />
            ) : activeNav === 'gif-studio' ? (
              <GifStudioPanel
                initialTab={gifStudioTab}
                onOpenFileInStudio={(file) => void handleIncomingMediaFiles([file])}
                onToast={showToast}
                onApplyCreatorRecipe={(recipeSettings, label, targetFormat) => {
                  handleApplyPreset(recipeSettings, null);
                  if (targetFormat) {
                    setQueue((prev) =>
                      prev.map((item) => {
                        if (item.status !== 'ready') return item;
                        const isImageTarget = ['AVIF', 'WEBP', 'PNG', 'JPEG', 'GIF', 'APNG'].includes(targetFormat);
                        const isVideoTarget = ['MP4', 'WEBM', 'MOV', 'GIF', 'APNG', 'WEBP', 'AVIF'].includes(targetFormat);
                        if (
                          (item.typeCategory === 'image' && isImageTarget) ||
                          (item.typeCategory === 'video' && isVideoTarget)
                        ) {
                          return {
                            ...item,
                            targetFormat,
                            outputName: buildOutputFilename(item.name, targetFormat),
                          };
                        }
                        return item;
                      })
                    );
                  }
                  setActiveNav('converter');
                  showToast(`Applied ${label}`);
                }}
              />
            ) : activeNav === 'design-lab' ? (
              <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
                <DesignLabPanel
                  initialTab={designLabTab}
                  onOpenFileInStudio={(file) => void handleIncomingMediaFiles([file])}
                  onToast={showToast}
                  onShowUndoToast={showUndoToast}
                />
              </div>
            ) : activeNav === 'motion-lab' ? (
              <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
                <MotionLabPanel
                  initialTab={motionLabTab}
                  onOpenFileInStudio={(file) => void handleIncomingMediaFiles([file])}
                  onToast={showToast}
                />
              </div>
            ) : activeNav === 'audio-lab' ? (
              <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
                <AudioLabPanel
                  initialTab={audioLabTab}
                  onOpenFileInStudio={(file) => void handleIncomingMediaFiles([file])}
                  onToast={showToast}
                />
              </div>
            ) : activeNav === 'pdf-dev-lab' ? (
              <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
                <PdfDevLabPanel
                  initialTab={pdfDevLabTab}
                  onOpenFileInStudio={(file) => void handleIncomingMediaFiles([file])}
                  onToast={showToast}
                />
              </div>
            ) : activeNav === 'quality-lab' ? (
              <QualityLabView
                queue={queue}
                onApplyCandidatePreset={(format, preset) => {
                  const target = queue.find((q) => q.id === activeStageItemId) || queue[0];
                  if (target) {
                    handleUpdateTargetFormat(target.id, format);
                    handleUpdatePresetSettings(target.id, preset, 'Apply Quality Lab winner');
                    setActiveNav('converter');
                    showToast(`Applied ${format} winner preset to ${target.name}`);
                  } else {
                    handleApplyPreset(preset, null);
                    showToast(`Applied ${format} preset as global default`);
                  }
                }}
                onToast={showToast}
              />
            ) : activeNav === 'pipelines' ? (
              <SmartPipelinesView
                queue={queue}
                onApplyPipelineToQueue={(recipe, compiledPreset) => {
                  setQueue((prev) =>
                    prev.map((item) => {
                      if (!isPipelineCompatibleWithCategory(recipe, item.typeCategory)) {
                        return item;
                      }
                      return {
                        ...item,
                        targetFormat: recipe.targetFormat,
                        outputName: buildOutputFilename(item.name, recipe.targetFormat),
                        presetSettings: compiledPreset,
                      };
                    })
                  );
                  setActiveNav('batch');
                  showToast(`Applied pipeline "${recipe.name}" in single-pass mode`);
                }}
                onToast={showToast}
                onShowUndoToast={showUndoToast}
              />
            ) : activeNav === 'history' ? (
              <div className="max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8">
                <HistoryWorkspaceView
                  history={history}
                  onClearHistory={() => void handleClearAllHistory()}
                  onDeleteEntry={(id) => void handleDeleteHistoryEntry(id)}
                  ephemeralMode={ephemeralMode}
                  onToggleEphemeralMode={(e) => void handleToggleEphemeralMode(e)}
                  onWipeAllData={async () => {
                    await handleWipeAllData();
                    await projectWorkspace.clearAllProjects();
                  }}
                  onBackToConverter={() => setActiveNav('home')}
                />
              </div>
            ) : activeNav === 'settings' ? (
              <SettingsView
                settings={settings}
                onUpdateSettings={updateSettings}
                onResetSettings={resetSettings}
                theme={theme}
                onThemeChange={setTheme}
                ephemeralMode={ephemeralMode}
                onToggleEphemeralMode={(e) => void handleToggleEphemeralMode(e)}
                onWipeAllData={async () => {
                  await handleWipeAllData();
                  await projectWorkspace.clearAllProjects();
                }}
                onToast={showToast}
                onNavigateLegal={(r) => navigateLegal(r)}
              />
            ) : (
              <GuideWorkspaceView
                onBackToConverter={() => setActiveNav('home')}
                onNavigateLegal={(r) => navigateLegal(r)}
                onToast={showToast}
              />
            )}
            </Suspense>
            </ErrorBoundary>
            </RouteTransition>
            {activeUnifiedMode && <SharedMediaTray defaultCollapsed={isStudioView} />}
          </main>
        </div>
        </motion.div>
        )}

        <Suspense fallback={null}>
        {isExportCenterOpen && (
        <ExportCenterModal
          isOpen={isExportCenterOpen}
          onClose={() => setIsExportCenterOpen(false)}
          queue={queue}
          filenameTemplate={settings.filenameTemplate}
          onUpdateFilenameTemplate={(filenameTemplate) => updateSettings({ filenameTemplate })}
          batchRenameRule={batchRenameRule}
          onChangeBatchRenameRule={setBatchRenameRule}
          onApplyBatchRename={handleApplyBatchRename}
          onConvertAll={() => void handleConvertAll()}
          onRetryItem={(id) => void handleStartConversion(id)}
          onExportZip={(preserveFolders) => void exportOutputsZip(undefined, preserveFolders)}
          onExportFolder={(preserveFolders) => void exportOutputsToFolder(undefined, preserveFolders)}
          onToast={showToast}
        />
        )}

        {isCommandPaletteOpen && (
        <CommandPalette
          isOpen={isCommandPaletteOpen}
          onClose={() => setIsCommandPaletteOpen(false)}
          hasQueuedFiles={queue.length > 0}
          readyCount={readyCount}
          activeNav={activeNav}
          activeWorkspaceLabel={VIEW_TITLES[activeNav]}
          onSelectNav={handleSelectNav}
          onOpenGifStudioTab={handleOpenGifStudioTab}
          onOpenDesignLabTab={handleOpenDesignLabTab}
          onOpenMotionLabTab={handleOpenMotionLabTab}
          onOpenAudioLabTab={handleOpenAudioLabTab}
          onOpenPdfDevLabTab={handleOpenPdfDevLabTab}
          onQuickCompressWebP={() => {
            const target = queue.find((q) => q.id === activeStageItemId) || queue.find((q) => q.typeCategory === 'image') || queue[0];
            if (target && target.typeCategory === 'image') {
              handleUpdateTargetFormat(target.id, 'WEBP');
              setActiveStageItemId(target.id);
              showToast(`Set ${target.name} output format to WebP`);
            }
            handleSelectNav('compressor');
          }}
          onSendActiveToBatch={() => {
            handleSelectNav('batch');
          }}
          onOpenLandingPage={handleOpenLandingPage}
          onNavigateLegal={(r) => navigateLegal(r)}
          onCreateBlankProject={() => void handleCreateNewProject('blank')}
          onChooseFiles={() => globalFileInputRef.current?.click()}
          onLoadSamples={() => {
            setViewMode('studio');
            void handleLoadSampleFiles();
          }}
          onConvertAll={() => void handleConvertAll()}
          onClearQueue={handleClearQueue}
          onOpenExportCenter={() => setIsExportCenterOpen(true)}
          onOpenPresets={() => setIsPresetModalOpen(true)}
          onToggleTheme={toggleTheme}
          isDark={isDark}
        />
        )}

        {isPresetModalOpen && (
        <PresetModal
          isOpen={isPresetModalOpen}
          onClose={() => setIsPresetModalOpen(false)}
          onApply={handleApplyPreset}
          initialSettings={globalPreset}
          activeItemId={null}
        />
        )}

        {isNewProjectModalOpen && (
        <NewProjectModal
          isOpen={isNewProjectModalOpen}
          onClose={() => setIsNewProjectModalOpen(false)}
          onCreateProject={(type) => void handleCreateNewProject(type)}
          onImportProjectJsonClick={() => projectJsonInputRef.current?.click()}
          onImportMediaClick={() => globalFileInputRef.current?.click()}
        />
        )}

        {isToolsDirectoryOpen && (
        <ToolsDirectoryModal
          isOpen={isToolsDirectoryOpen}
          onClose={() => setIsToolsDirectoryOpen(false)}
          tools={NAV_ITEMS}
          pinnedTools={settings.pinnedTools}
          recentTools={settings.recentTools}
          onSelectTool={handleSelectNav}
          onTogglePinTool={handleTogglePinTool}
        />
        )}

        {isShortcutsOpen && (
        <StudioShortcutsModal
          isOpen={isShortcutsOpen}
          onClose={() => setIsShortcutsOpen(false)}
        />
        )}
        </Suspense>

        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 pointer-events-none flex flex-col items-center gap-2">
          <AnimatePresence mode="wait">
            {customUndoToast ? (
              <div key={`custom-${customUndoToast.id}`} className="pointer-events-auto">
                <UndoToast
                  toastId={`custom-${customUndoToast.id}`}
                  message={customUndoToast.message}
                  isError={/fail|error|invalid|could not|unable|unsupported/i.test(
                    customUndoToast.message
                  )}
                  canUndo={true}
                  undoLabel={customUndoToast.undoLabel}
                  durationMs={customUndoToast.durationMs}
                  onUndo={() => {
                    customUndoToast.onUndo();
                    dismissCustomToast();
                  }}
                  onDismiss={dismissCustomToast}
                />
              </div>
            ) : toastMessage ? (
              <div key={`queue-${toastMessage}`} className="pointer-events-auto">
                <UndoToast
                  toastId={`queue-${toastMessage}`}
                  message={toastMessage}
                  isError={/fail|error|invalid|could not|unable|unsupported/i.test(toastMessage)}
                  canUndo={canUndoClear}
                  durationMs={canUndoClear ? 5000 : 3500}
                  onUndo={handleUndoClearQueue}
                  onDismiss={dismissToast}
                />
              </div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
      )}
      </SharedMediaProvider>
    </MotionConfig>
  );
}

function UnifiedStudioBarContainer({
  activeMode,
  onSelectMode,
}: {
  activeMode: UnifiedStudioMode;
  onSelectMode: (mode: UnifiedStudioMode) => void;
}) {
  const shared = useSharedMedia();
  return (
    <UnifiedStudioBar
      activeMode={activeMode}
      onSelectMode={onSelectMode}
      sharedCount={shared?.assets.length ?? 0}
    />
  );
}
