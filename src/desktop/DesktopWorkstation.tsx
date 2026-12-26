import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Columns2,
  Download,
  ExternalLink,
  FileCode2,
  Film,
  FolderOpen,
  Grid,
  History,
  Image as ImageIcon,
  Layers,
  List,
  Minus,
  Moon,
  Plus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Square,
  Sun,
  Terminal,
  X,
} from 'lucide-react';
import { Kbd, MorphIcon } from '../components/ui/Primitives.tsx';
import { ErrorBoundary } from '../components/ErrorBoundary.tsx';
import {
  AgentActivityPayload,
  AgentHandoffPending,
  DesktopDiagnostics,
  DesktopUpdateCheckResult,
  DesktopUpdateProgress,
  FfmpegProgressEvent,
  LocalDirectoryEntry,
  McpClientStatus,
  buildOutputPathPreview,
  cancelFfmpegJob,
  checkForDesktopUpdate,
  copyFileToClipboardNative,
  detectMcpClients,
  expandLocalPaths,
  formatBytesCompact,
  getAgentActivity,
  getDesktopDiagnostics,
  getDesktopWindowControls,
  installDesktopUpdate,
  isDesktopRuntime,
  isMacDesktop,
  openExternalUrl,
  openLocalPath,
  pickExportDirectory,
  pickMediaFiles,
  probeMediaFile,
  readLocalDirectory,
  readSharedConfig,
  revealInFolder,
  runNativeFfmpegPath,
  runNativeFfmpegTwoPass,
  runNativeImageTargetSize,
  scrubExifFile,
  setTaskbarProgress,
  subscribeAgentActivity,
  toLocalAssetUrl,
  writeClipboardTextNative,
  writeSharedConfig,
} from '../lib/runtimeAdapter.ts';
import { useDesktopChrome } from './useDesktopChrome.ts';
import { AgentsControlPanel, type AgentsSubView } from './AgentsControlPanel.tsx';
import {
  createDefaultAgentPolicy,
  parseAgentPolicy,
  type AgentPolicy,
  type CustomMcpClientProfile,
} from './agentPolicy.ts';
import { DesktopInspector } from './DesktopInspector.tsx';
import { DesktopQueueRow } from './DesktopQueueRow.tsx';
import { LaunchOverlay } from './LaunchOverlay.tsx';
import { MediaStage, type StageViewMode } from './MediaStage.tsx';
import { ReleaseNotesView } from './ReleaseNotesView.tsx';
import {
  ADVANCED_OPEN_STORAGE_KEY,
  AGENT_POLICY_STORAGE_KEY,
  BATCH_WORKERS_STORAGE_KEY,
  CUSTOM_MCP_CLIENTS_STORAGE_KEY,
  CUSTOM_PRESETS_STORAGE_KEY,
  EXPORT_HISTORY_STORAGE_KEY,
  LAST_PRESET_STORAGE_KEY,
  OUTPUT_TEMPLATE_STORAGE_KEY,
  RECENT_FOLDERS_STORAGE_KEY,
  buildFfmpegArgs,
  buildFfmpegCliPreview,
  computeByteDelta,
  computeTargetVideoBitrateKbps,
  getBuiltInPresets,
  isHardwareEncoder,
  parseCustomPresets,
  pickNextRunnableJobs,
  reorderItems,
  resolveCropPixels,
  resolveSafeOutputPath,
  restoreRemovedItems,
  serializeCustomPresets,
  type CropSettings,
  type DesktopPreset,
  type ExportSettings,
  type RemovedJobEntry,
  type TrimSettings,
} from './desktopPresets.ts';
import type { FfmpegRecoveryActionId } from './ffmpegErrorMap.ts';
import { evictRowThumbnail } from './thumbnailCache.ts';
import {
  MOTION_DURATION,
  MOTION_EASE_OUT,
  MOTION_SPRING_PANEL,
  MOTION_SPRING_TIGHT,
  createLaunchAutoDismiss,
  shouldSkipLaunchOverlay,
} from './motionTokens.ts';
import {
  PREVIEW_AGENT_ACTIVITY,
  PREVIEW_DIAGNOSTICS,
  PREVIEW_EXPORT_HISTORY,
  PREVIEW_LIBRARY_DIR,
  PREVIEW_LIBRARY_FILES,
  PREVIEW_MCP_CLIENTS,
  PREVIEW_RELEASE_NOTES_MARKDOWN,
  PREVIEW_SAMPLE_AFTER_URL,
  PREVIEW_SAMPLE_BEFORE_URL,
  PREVIEW_UPDATE_ERROR,
  type PreviewExportHistoryItem,
} from './previewMock.ts';
import { BgRemoverTab } from '../components/design-lab/BgRemoverTab.tsx';
import { MarkupStudioTab } from '../components/design-lab/MarkupStudioTab.tsx';
import { ColorGradeTab } from '../components/design-lab/ColorGradeTab.tsx';
import { ColorPaletteTab } from '../components/design-lab/ColorPaletteTab.tsx';
import { MockupStudioTab } from '../components/design-lab/MockupStudioTab.tsx';
import { SvgStudioTab } from '../components/design-lab/SvgStudioTab.tsx';
import { ImageDiffTab } from '../components/pdf-dev-lab/ImageDiffTab.tsx';

export type WorkstationMode = 'library' | 'edit' | 'qa' | 'agents' | 'history';
type LibraryFilter = 'all' | 'images' | 'video' | 'exif';
type EditSubTool = 'markup' | 'bg-remover' | 'color-grade' | 'palette' | 'mockup' | 'svg';
type ToastTone = 'info' | 'success' | 'error';

interface OpenTab {
  id: string;
  label: string;
  path: string;
  ext: string;
  blobUrl?: string;
}

interface ActiveJob {
  jobId: string;
  label: string;
  inputPath: string;
  outputPath: string;
  ext: string;
  targetExt: string;
  args: string[];
  encoder: string;
  usesGpuEncoder: boolean;
  targetSizeBytes?: number | null;
  twoPassVideoBitrateKbps?: number | null;
  durationMs?: number | null;
  commandLine: string;
  startedAtMs: number;
  originalBytes: number;
  outputBytes: number | null;
  progress: FfmpegProgressEvent;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'canceled';
  error?: string;
  outputPreviewUrl?: string | null;
}

interface ContextMenuState {
  x: number;
  y: number;
  entry: LocalDirectoryEntry;
  job?: ActiveJob;
}

const EXPLORER_WIDTH_KEY = 'stator-desktop-explorer-w';
const INSPECTOR_WIDTH_KEY = 'stator-desktop-inspector-w';
const DEFAULT_EXPLORER_WIDTH = 248;
const DEFAULT_INSPECTOR_WIDTH = 296;
const IMAGE_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'avif', 'heic', 'heif', 'gif', 'svg', 'bmp', 'tiff', 'tif']);
const VIDEO_EXTS = new Set(['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v']);

export interface DesktopWorkstationProps {
  isDark: boolean;
  onToggleTheme: () => void;
  previewMode?: boolean;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function readStoredWidth(key: string, fallback: number, min: number, max: number): number {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? Number(raw) : fallback;
    return Number.isFinite(parsed) ? clamp(parsed, min, max) : fallback;
  } catch {
    return fallback;
  }
}

function readStoredJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function fileExtFromPath(path: string): string {
  const norm = path.replace(/\\/g, '/');
  const name = norm.slice(norm.lastIndexOf('/') + 1) || path;
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
}

function fileNameFromPath(path: string): string {
  const norm = path.replace(/\\/g, '/');
  return norm.slice(norm.lastIndexOf('/') + 1) || path;
}

export const DesktopWorkstation: React.FC<DesktopWorkstationProps> = ({
  isDark,
  onToggleTheme,
  previewMode = false,
}) => {
  const mac = isMacDesktop();
  const windowControls = useMemo(() => getDesktopWindowControls(), []);

  // Boot / Launch overlay state (instant skip if reduced motion).
  const [showLaunch, setShowLaunch] = useState(() => !shouldSkipLaunchOverlay());
  const [windowRevealed, setWindowRevealed] = useState(() => shouldSkipLaunchOverlay());
  const [bootSettled, setBootSettled] = useState(() => shouldSkipLaunchOverlay());
  const [agentsReady, setAgentsReady] = useState(previewMode);

  const dismissLaunch = useCallback(() => {
    setShowLaunch(false);
    setBootSettled(true);
  }, []);

  useEffect(() => {
    if (!showLaunch || !windowRevealed) return;
    return createLaunchAutoDismiss(dismissLaunch, MOTION_DURATION.launchTotalMs);
  }, [dismissLaunch, showLaunch, windowRevealed]);

  const previewEmpty =
    previewMode &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('statorStage') === 'empty';
  const previewQueueShowcase =
    previewMode &&
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('statorQueuePreview') === '1';

  // Core workstation navigation & layout state.
  const [mode, setMode] = useState<WorkstationMode>('library');
  const [editTool, setEditTool] = useState<EditSubTool>('markup');
  const [agentsSubView, setAgentsSubView] = useState<AgentsSubView>('activity');
  const [sidebarsVisible, setSidebarsVisible] = useState(true);
  const [explorerWidth, setExplorerWidth] = useState<number>(() =>
    readStoredWidth(EXPLORER_WIDTH_KEY, DEFAULT_EXPLORER_WIDTH, 180, 380)
  );
  const [inspectorWidth, setInspectorWidth] = useState<number>(() =>
    readStoredWidth(INSPECTOR_WIDTH_KEY, DEFAULT_INSPECTOR_WIDTH, 240, 420)
  );
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerTab, setDrawerTab] = useState<'queue' | 'console'>('queue');
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [commandIndex, setCommandIndex] = useState(0);
  const [isMaximized, setIsMaximized] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  // Diagnostics & library state.
  const [diagnostics, setDiagnostics] = useState<DesktopDiagnostics | null>(
    previewMode ? PREVIEW_DIAGNOSTICS : null
  );
  const [libraryDir, setLibraryDir] = useState<string>(previewMode ? PREVIEW_LIBRARY_DIR : '');
  const [libraryFiles, setLibraryFiles] = useState<LocalDirectoryEntry[]>(
    previewMode ? PREVIEW_LIBRARY_FILES : []
  );
  const [recentFolders, setRecentFolders] = useState<string[]>(() =>
    previewMode
      ? [PREVIEW_LIBRARY_DIR]
      : readStoredJson<string[]>(RECENT_FOLDERS_STORAGE_KEY, [])
  );
  const [libraryView, setLibraryView] = useState<'grid' | 'table'>('table');
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>('all');
  const [libraryQuery, setLibraryQuery] = useState('');

  // Open document tabs & stage state.
  const [tabs, setTabs] = useState<OpenTab[]>(() =>
    previewMode && !previewEmpty
      ? [
          {
            id: PREVIEW_LIBRARY_FILES[0].path,
            label: PREVIEW_LIBRARY_FILES[0].name,
            path: PREVIEW_LIBRARY_FILES[0].path,
            ext: PREVIEW_LIBRARY_FILES[0].ext,
          },
          {
            id: PREVIEW_LIBRARY_FILES[1].path,
            label: PREVIEW_LIBRARY_FILES[1].name,
            path: PREVIEW_LIBRARY_FILES[1].path,
            ext: PREVIEW_LIBRARY_FILES[1].ext,
          },
        ]
      : []
  );
  const [activeTabId, setActiveTabId] = useState<string | null>(
    previewMode && !previewEmpty ? PREVIEW_LIBRARY_FILES[0].path : null
  );
  const [activeAssetUrl, setActiveAssetUrl] = useState<string | null>(null);
  const [activeOutputUrl, setActiveOutputUrl] = useState<string | null>(null);
  const [activeDimensions, setActiveDimensions] = useState<string>('--');
  const [activeSourceSize, setActiveSourceSize] = useState<{ width: number; height: number } | null>(null);
  const [activeDurationSec, setActiveDurationSec] = useState<number | null>(null);
  const [activeFps, setActiveFps] = useState<number | null>(null);
  const [trimState, setTrimState] = useState<TrimSettings>({
    enabled: false,
    startSec: 0,
    endSec: null,
    streamCopy: false,
  });
  const [cropState, setCropState] = useState<CropSettings>({
    enabled: false,
    preset: 'free',
    x: 0.1,
    y: 0.1,
    w: 0.8,
    h: 0.8,
  });
  const [batchWorkers, setBatchWorkers] = useState<number>(() => {
    const raw = readStoredJson<number>(BATCH_WORKERS_STORAGE_KEY, 2);
    return Number.isFinite(raw) ? clamp(Math.floor(raw), 1, 4) : 2;
  });
  const [stageViewMode, setStageViewMode] = useState<StageViewMode>(previewMode ? 'compare' : 'single');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [checkerboard, setCheckerboard] = useState(true);
  const [peekingOriginal, setPeekingOriginal] = useState(false);
  const [scrubbingExif, setScrubbingExif] = useState(false);
  const blobUrlsRef = useRef<Set<string>>(new Set());

  // Export settings, presets & live command inspector (persisted locally).
  const [exportSettings, setExportSettings] = useState<ExportSettings>(() => {
    const storedTemplate = readStoredJson<string | null>(OUTPUT_TEMPLATE_STORAGE_KEY, null);
    return {
      encoder: previewMode ? PREVIEW_DIAGNOSTICS.recommendedEncoder || 'libx264' : 'libx264',
      targetExt: 'mp4',
      qualityCrf: 23,
      scalePct: 100,
      fps: null,
      stripAudio: false,
      stripMetadata: true,
      extractFrames: false,
      outputTemplate:
        typeof storedTemplate === 'string' && storedTemplate.trim()
          ? storedTemplate
          : '{dir}/out/{name}.{ext}',
    };
  });
  const [outputDir, setOutputDir] = useState<string>(() => {
    try {
      return window.localStorage.getItem('stator-desktop-output-dir-v1') || '';
    } catch {
      return '';
    }
  });
  const [allowOverwrite, setAllowOverwrite] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string | null>(() => {
    try {
      return window.localStorage.getItem(LAST_PRESET_STORAGE_KEY) || 'social-h264';
    } catch {
      return 'social-h264';
    }
  });
  const [customPresets, setCustomPresets] = useState<DesktopPreset[]>(() => {
    try {
      return parseCustomPresets(window.localStorage.getItem(CUSTOM_PRESETS_STORAGE_KEY));
    } catch {
      return [];
    }
  });
  const [advancedOpen, setAdvancedOpen] = useState<boolean>(() =>
    readStoredJson<boolean>(ADVANCED_OPEN_STORAGE_KEY, false)
  );

  // Queue / Console / History state.
  const [activeJobs, setActiveJobs] = useState<ActiveJob[]>(() => {
    if (!previewQueueShowcase) return [];
    const now = Date.now();
    return [
      {
        jobId: 'prev-run-1',
        label: 'studio-demo.mp4',
        inputPath: 'C:/Projects/Stator/media/studio-demo.mp4',
        outputPath: 'C:/Projects/Stator/media/out/studio-demo.mp4',
        ext: 'mp4',
        targetExt: 'mp4',
        args: ['-c:v', 'h264_nvenc', '-cq', '22'],
        encoder: 'h264_nvenc',
        usesGpuEncoder: true,
        commandLine: 'ffmpeg -i studio-demo.mp4 -c:v h264_nvenc -cq 22 out/studio-demo.mp4',
        startedAtMs: now - 5400,
        originalBytes: 24_610_550,
        outputBytes: null,
        progress: { jobId: 'prev-run-1', fps: 148.2, speed: '4.9x', outTimeMs: 14200, percent: 68.4 },
        status: 'running',
      },
      {
        jobId: 'prev-done-1',
        label: 'hero-capture.png',
        inputPath: 'C:/Projects/Stator/media/hero-capture.png',
        outputPath: 'C:/Projects/Stator/media/out/hero-capture.avif',
        ext: 'png',
        targetExt: 'avif',
        args: ['-c:v', 'libaom-av1', '-crf', '30'],
        encoder: 'libaom-av1',
        usesGpuEncoder: false,
        commandLine: 'ffmpeg -i hero-capture.png -c:v libaom-av1 -crf 30 out/hero-capture.avif',
        startedAtMs: now - 9200,
        originalBytes: 1_842_120,
        outputBytes: 298_440,
        progress: { jobId: 'prev-done-1', fps: 0, speed: '1x', outTimeMs: 0, percent: 100 },
        status: 'completed',
        outputPreviewUrl: PREVIEW_SAMPLE_AFTER_URL,
      },
      {
        jobId: 'prev-fail-1',
        label: 'darkroom-clip.mov',
        inputPath: 'C:/Projects/Stator/media/darkroom-clip.mov',
        outputPath: 'C:/Projects/Stator/media/out/darkroom-clip.mp4',
        ext: 'mov',
        targetExt: 'mp4',
        args: ['-c:v', 'h264_nvenc', '-cq', '22'],
        encoder: 'h264_nvenc',
        usesGpuEncoder: true,
        commandLine: 'ffmpeg -i darkroom-clip.mov -c:v h264_nvenc -cq 22 out/darkroom-clip.mp4',
        startedAtMs: now - 14000,
        originalBytes: 18_400_000,
        outputBytes: null,
        progress: { jobId: 'prev-fail-1', fps: 0, speed: '0x', outTimeMs: 0, percent: 0 },
        status: 'failed',
        error: '[h264_nvenc @ 0x7f] Cannot load libcuda.so.1 / OpenEncodeSessionEx failed: unsupported device (15)',
      },
    ];
  });
  const [queueQuery, setQueueQuery] = useState('');
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const canceledJobIdsRef = useRef<Set<string>>(new Set());
  const [consoleLines, setConsoleLines] = useState<string[]>(() =>
    previewMode
      ? [
          '[18:24:11] $ ffmpeg -y -hide_banner -i "C:/Projects/Stator/media/studio-demo.mp4" -c:v h264_nvenc -cq 23 -c:a copy "C:/Projects/Stator/media/out/studio-demo.mp4"',
          '[18:24:15] done in 4120 ms (6.5 MB output)',
        ]
      : ['Stator Desktop Workstation console ready. Local processing only.']
  );
  const [exportHistory, setExportHistory] = useState<PreviewExportHistoryItem[]>(() =>
    previewMode
      ? PREVIEW_EXPORT_HISTORY
      : readStoredJson<PreviewExportHistoryItem[]>(EXPORT_HISTORY_STORAGE_KEY, [])
  );
  const [historyQuery, setHistoryQuery] = useState('');

  // Agents state.
  const [agentActivity, setAgentActivity] = useState<AgentActivityPayload | null>(
    previewMode ? PREVIEW_AGENT_ACTIVITY : null
  );
  const [mcpClients, setMcpClients] = useState<McpClientStatus[]>(
    previewMode ? PREVIEW_MCP_CLIENTS : []
  );
  const [customMcpClients, setCustomMcpClients] = useState<CustomMcpClientProfile[]>(() =>
    readStoredJson<CustomMcpClientProfile[]>(CUSTOM_MCP_CLIENTS_STORAGE_KEY, [])
  );
  const [agentPolicy, setAgentPolicy] = useState<AgentPolicy>(() => {
    try {
      return parseAgentPolicy(window.localStorage.getItem(AGENT_POLICY_STORAGE_KEY));
    } catch {
      return createDefaultAgentPolicy();
    }
  });
  const [customStageOverride, setCustomStageOverride] = useState<{
    inputPath: string;
    outputPath: string;
  } | null>(null);
  const lastTaskbarUpdateRef = useRef(0);

  // Context menu + toast + manual updater dialog (never auto-checks on startup).
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [updaterOpen, setUpdaterOpen] = useState(false);
  const [updateState, setUpdateState] = useState<'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'error'>('idle');
  const [updateInfo, setUpdateInfo] = useState<DesktopUpdateCheckResult | null>(null);
  const [updateProgress, setUpdateProgress] = useState<DesktopUpdateProgress | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    msg: string;
    tone: ToastTone;
    undoAction?: { label: string; run: () => void };
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Scoped 150ms theme crossfade (color/bg/border only, zero drag/scroll lag).
  const handleToggleThemeSmooth = useCallback(() => {
    const html = document.documentElement;
    html.classList.add('theme-transition');
    onToggleTheme();
    window.setTimeout(() => {
      html.classList.remove('theme-transition');
    }, MOTION_DURATION.themeMs + 30);
  }, [onToggleTheme]);

  const showToast = useCallback(
    (msg: string, tone: ToastTone = 'info', undoAction?: { label: string; run: () => void }) => {
      setToast({ msg, tone, undoAction });
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      const duration = undoAction ? 5500 : tone === 'error' ? 4200 : 2800;
      toastTimerRef.current = window.setTimeout(() => setToast(null), duration);
    },
    []
  );

  useEffect(() => {
    const blobSet = blobUrlsRef.current;
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      blobSet.forEach((url) => URL.revokeObjectURL(url));
      blobSet.clear();
    };
  }, []);

  // Live ticker only while at least one FFmpeg job is genuinely running.
  const hasRunningJobs = useMemo(
    () => activeJobs.some((j) => j.status === 'running'),
    [activeJobs]
  );

  useEffect(() => {
    if (!hasRunningJobs) return;
    const id = window.setInterval(() => setNowTickMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [hasRunningJobs]);

  // Keep pane widths & user preferences persisted locally.
  useEffect(() => {
    try {
      window.localStorage.setItem(EXPLORER_WIDTH_KEY, String(explorerWidth));
    } catch {
      // ignore storage errors
    }
  }, [explorerWidth]);

  useEffect(() => {
    try {
      window.localStorage.setItem(INSPECTOR_WIDTH_KEY, String(inspectorWidth));
    } catch {
      // ignore storage errors
    }
  }, [inspectorWidth]);

  useEffect(() => {
    try {
      if (activePresetId) window.localStorage.setItem(LAST_PRESET_STORAGE_KEY, activePresetId);
      else window.localStorage.removeItem(LAST_PRESET_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, [activePresetId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(OUTPUT_TEMPLATE_STORAGE_KEY, JSON.stringify(exportSettings.outputTemplate));
    } catch {
      // ignore storage errors
    }
  }, [exportSettings.outputTemplate]);

  useEffect(() => {
    try {
      window.localStorage.setItem('stator-desktop-output-dir-v1', outputDir);
    } catch {
      // ignore storage errors
    }
  }, [outputDir]);

  useEffect(() => {
    try {
      window.localStorage.setItem(ADVANCED_OPEN_STORAGE_KEY, JSON.stringify(advancedOpen));
    } catch {
      // ignore storage errors
    }
  }, [advancedOpen]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, serializeCustomPresets(customPresets));
    } catch {
      // ignore storage errors
    }
    if (!previewMode && isDesktopRuntime()) {
      void writeSharedConfig('presets.json', serializeCustomPresets(customPresets)).catch(() => {});
    }
  }, [customPresets, previewMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(BATCH_WORKERS_STORAGE_KEY, String(batchWorkers));
    } catch {
      // ignore storage errors
    }
  }, [batchWorkers]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOM_MCP_CLIENTS_STORAGE_KEY, JSON.stringify(customMcpClients));
    } catch {
      // ignore storage errors
    }
  }, [customMcpClients]);

  useEffect(() => {
    const serialized = JSON.stringify(agentPolicy, null, 2);
    try {
      window.localStorage.setItem(AGENT_POLICY_STORAGE_KEY, serialized);
    } catch {
      // ignore storage errors
    }
    if (!previewMode && isDesktopRuntime()) {
      void writeSharedConfig('agent-policy.json', serialized).catch(() => {});
    }
  }, [agentPolicy, previewMode]);

  // Hydrate shared presets.json & agent-policy.json on Desktop boot.
  useEffect(() => {
    if (previewMode || !isDesktopRuntime()) return;
    void readSharedConfig('presets.json').then((raw) => {
      if (raw) {
        const loaded = parseCustomPresets(raw);
        if (loaded.length > 0) setCustomPresets(loaded);
      }
    }).catch(() => {});
    void readSharedConfig('agent-policy.json').then((raw) => {
      if (raw) setAgentPolicy(parseAgentPolicy(raw));
    }).catch(() => {});
  }, [previewMode]);

  useEffect(() => {
    if (previewMode) return;
    try {
      window.localStorage.setItem(EXPORT_HISTORY_STORAGE_KEY, JSON.stringify(exportHistory.slice(0, 100)));
    } catch {
      // ignore storage errors
    }
  }, [exportHistory, previewMode]);

  useEffect(() => {
    if (previewMode) return;
    try {
      window.localStorage.setItem(RECENT_FOLDERS_STORAGE_KEY, JSON.stringify(recentFolders.slice(0, 6)));
    } catch {
      // ignore storage errors
    }
  }, [recentFolders, previewMode]);

  // Keep isMaximized synced across OS snap / titlebar double-click.
  useEffect(() => {
    if (!isDesktopRuntime()) return;
    const syncMax = () => {
      void windowControls.isMaximized().then(setIsMaximized).catch(() => {});
    };
    syncMax();
    window.addEventListener('resize', syncMax);
    return () => window.removeEventListener('resize', syncMax);
  }, [windowControls]);

  const refreshAgents = useCallback(async () => {
    if (previewMode) return;
    try {
      const [act, clients] = await Promise.all([getAgentActivity(), detectMcpClients()]);
      if (act) setAgentActivity(act);
      setMcpClients(clients);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed reading agent state', 'error');
    } finally {
      setAgentsReady(true);
    }
  }, [previewMode, showToast]);

  // Initial diagnostics, agent snapshot, and watcher subscription.
  useEffect(() => {
    if (previewMode) return;
    void (async () => {
      const diag = await getDesktopDiagnostics(true);
      if (diag) {
        setDiagnostics(diag);
        if (diag.recommendedEncoder) {
          setExportSettings((prev) => ({ ...prev, encoder: diag.recommendedEncoder! }));
        }
      }
      await refreshAgents();
    })();

    let unlisten: (() => void) | null = null;
    void subscribeAgentActivity(() => {
      void refreshAgents();
    }).then((fn) => {
      unlisten = fn;
    });
    return () => {
      if (unlisten) unlisten();
    };
  }, [previewMode, refreshAgents]);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? null,
    [tabs, activeTabId]
  );

  const activeEntry = useMemo(
    () => (activeTab ? libraryFiles.find((f) => f.path === activeTab.path) ?? null : null),
    [activeTab, libraryFiles]
  );

  const activeExt = activeTab?.ext ?? '';
  const activeIsImage = IMAGE_EXTS.has(activeExt);
  const activeIsVideo = VIDEO_EXTS.has(activeExt);

  // Reset dimensions/trim/crop metadata only when the active document path changes.
  useEffect(() => {
    setActiveDimensions('--');
    setActiveSourceSize(null);
    setActiveDurationSec(null);
    setActiveFps(null);
    setTrimState({ enabled: false, startSec: 0, endSec: null, streamCopy: false });
    if (previewMode && activeTab && VIDEO_EXTS.has(activeTab.ext)) {
      setActiveDimensions('1280x720');
      setActiveSourceSize({ width: 1280, height: 720 });
      setActiveDurationSec(24);
      setActiveFps(30);
    } else if (previewMode && activeTab && IMAGE_EXTS.has(activeTab.ext)) {
      setActiveSourceSize({ width: 1280, height: 720 });
    }
    if (!previewMode && isDesktopRuntime() && activeTab && !activeTab.path.startsWith('clipboard://')) {
      let alive = true;
      void probeMediaFile(activeTab.path)
        .then((info) => {
          if (!alive) return;
          if (info.width > 0 && info.height > 0) {
            setActiveDimensions(`${info.width}x${info.height}`);
            setActiveSourceSize({ width: info.width, height: info.height });
          }
          if (info.durationSec > 0) setActiveDurationSec(info.durationSec);
          if (info.fps > 0) setActiveFps(info.fps);
        })
        .catch(() => {});
      return () => {
        alive = false;
      };
    }
  }, [activeTab?.path, activeTab?.ext, previewMode]);

  // Resolve local asset URL whenever active tab or completed outputs change.
  useEffect(() => {
    if (!activeTab) {
      setActiveAssetUrl(null);
      setActiveOutputUrl(null);
      return;
    }
    if (activeTab.blobUrl) {
      setActiveAssetUrl(activeTab.blobUrl);
      setActiveOutputUrl(null);
      return;
    }
    if (previewMode) {
      if (activeIsImage) {
        setActiveAssetUrl(PREVIEW_SAMPLE_BEFORE_URL);
        setActiveOutputUrl(PREVIEW_SAMPLE_AFTER_URL);
      } else {
        setActiveAssetUrl(null);
        setActiveOutputUrl(null);
      }
      return;
    }
    if (!isDesktopRuntime() || (!activeIsImage && !activeIsVideo)) {
      setActiveAssetUrl(null);
      setActiveOutputUrl(null);
      return;
    }
    let mounted = true;
    void toLocalAssetUrl(activeTab.path).then((url) => {
      if (mounted) setActiveAssetUrl(url);
    });
    const completedForTab = activeJobs.find(
      (j) => j.inputPath === activeTab.path && j.status === 'completed'
    );
    const overrideOut =
      customStageOverride && customStageOverride.inputPath === activeTab.path
        ? customStageOverride.outputPath
        : null;
    const outputCandidate = overrideOut || completedForTab?.outputPath || null;
    if (outputCandidate && IMAGE_EXTS.has(fileExtFromPath(outputCandidate))) {
      void toLocalAssetUrl(outputCandidate).then((url) => {
        if (mounted) setActiveOutputUrl(url);
      });
    } else {
      setActiveOutputUrl(null);
    }
    return () => {
      mounted = false;
    };
  }, [activeIsImage, activeIsVideo, activeJobs, activeTab, customStageOverride, previewMode]);

  // Close context menu on any outside click.
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [contextMenu]);

  const openFileTab = useCallback(
    (entry: { path: string; name: string; ext: string; blobUrl?: string }) => {
      setTabs((prev) => {
        if (prev.some((t) => t.id === entry.path)) return prev;
        return [
          ...prev,
          { id: entry.path, label: entry.name, path: entry.path, ext: entry.ext, blobUrl: entry.blobUrl },
        ];
      });
      setActiveTabId(entry.path);
      setZoom(1);
      setPan({ x: 0, y: 0 });
    },
    []
  );

  const closeTab = useCallback((id: string) => {
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      const removed = prev[idx];
      if (removed?.blobUrl) {
        URL.revokeObjectURL(removed.blobUrl);
        evictRowThumbnail(removed.blobUrl);
        blobUrlsRef.current.delete(removed.blobUrl);
      }
      const next = prev.filter((t) => t.id !== id);
      setActiveTabId((curr) => {
        if (curr !== id) return curr;
        if (next.length === 0) return null;
        return next[Math.min(idx, next.length - 1)].id;
      });
      return next;
    });
  }, []);

  const loadFolder = useCallback(
    async (dir: string) => {
      if (previewMode) {
        showToast('Preview mode: folder picker uses sample local directory', 'info');
        return;
      }
      try {
        const entries = await readLocalDirectory(dir);
        setLibraryDir(dir);
        setLibraryFiles(entries);
        setRecentFolders((prev) => [dir, ...prev.filter((d) => d !== dir)].slice(0, 6));
        setMode('library');
        showToast(`Loaded ${entries.length} local file${entries.length === 1 ? '' : 's'}`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [previewMode, showToast]
  );

  const handleOpenFolder = useCallback(async () => {
    if (previewMode) {
      showToast('Preview mode: folder picker uses sample local directory', 'info');
      return;
    }
    try {
      const dir = await pickExportDirectory('Open Media Folder');
      if (!dir) return;
      await loadFolder(dir);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error');
    }
  }, [loadFolder, previewMode, showToast]);

  const handleOpenFiles = useCallback(async () => {
    if (previewMode) {
      showToast('Preview mode: file picker disabled in browser preview', 'info');
      return;
    }
    try {
      const paths = await pickMediaFiles('Open Media Files');
      if (paths.length === 0) return;
      const expanded = await expandLocalPaths(paths);
      if (expanded.length === 0) {
        showToast('No supported media files found in selection.', 'info');
        return;
      }
      setLibraryFiles((prev) => {
        const existing = new Set(prev.map((f) => f.path));
        return [...expanded.filter((e) => !existing.has(e.path)), ...prev];
      });
      openFileTab(expanded[0]);
      setMode('library');
      showToast(`Loaded ${expanded.length} file${expanded.length === 1 ? '' : 's'}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error');
    }
  }, [openFileTab, previewMode, showToast]);

  const handleDropLocalPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      try {
        const expanded = isDesktopRuntime()
          ? await expandLocalPaths(paths)
          : paths.map((p) => ({
              path: p,
              name: fileNameFromPath(p),
              ext: fileExtFromPath(p),
              sizeBytes: 0,
              modifiedMs: Date.now(),
              hasExifHeader: false,
            }));
        if (expanded.length === 0) {
          showToast('No supported media files found in dropped paths.', 'info');
          return;
        }
        setLibraryFiles((prev) => {
          const existing = new Set(prev.map((f) => f.path));
          return [...expanded.filter((e) => !existing.has(e.path)), ...prev];
        });
        openFileTab(expanded[0]);
        setMode('library');
        showToast(`Opened ${expanded.length} local file${expanded.length === 1 ? '' : 's'}`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [openFileTab, showToast]
  );

  const handlePasteClipboardImage = useCallback(
    (file: File) => {
      const url = URL.createObjectURL(file);
      blobUrlsRef.current.add(url);
      const name = file.name || `clipboard-${Date.now()}.png`;
      const path = `clipboard://${name}`;
      const ext = fileExtFromPath(name) || 'png';
      const entry: LocalDirectoryEntry = {
        path,
        name,
        ext,
        sizeBytes: file.size,
        modifiedMs: Date.now(),
        hasExifHeader: false,
      };
      setLibraryFiles((prev) => [entry, ...prev]);
      openFileTab({ path, name, ext, blobUrl: url });
      setMode('library');
      showToast(`Pasted ${name} (${formatBytesCompact(file.size)})`, 'success');
    },
    [openFileTab, showToast]
  );

  const handleStripExif = useCallback(
    async (targetPath: string) => {
      if (previewMode) {
        setLibraryFiles((prev) =>
          prev.map((f) => (f.path === targetPath ? { ...f, hasExifHeader: false } : f))
        );
        showToast(`Preview: stripped EXIF from ${fileNameFromPath(targetPath)}`, 'success');
        return;
      }
      if (targetPath.startsWith('clipboard://')) {
        showToast('Clipboard images already contain no EXIF header.', 'info');
        return;
      }
      try {
        setScrubbingExif(true);
        const updated = await scrubExifFile(targetPath);
        setLibraryFiles((prev) => prev.map((f) => (f.path === targetPath ? updated : f)));
        showToast(`EXIF stripped and verified clean: ${updated.name}`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), 'error');
      } finally {
        setScrubbingExif(false);
      }
    },
    [previewMode, showToast]
  );

  const copyTextSafe = useCallback(
    async (text: string, label: string) => {
      try {
        await writeClipboardTextNative(text);
        showToast(`Copied ${label}`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : `Failed copying ${label}`, 'error');
      }
    },
    [showToast]
  );

  const copyFileSafe = useCallback(
    async (filePath: string) => {
      if (previewMode) {
        showToast(`Preview: copied file ${fileNameFromPath(filePath)} to clipboard`, 'success');
        return;
      }
      try {
        await copyFileToClipboardNative(filePath);
        showToast(`Copied file: ${fileNameFromPath(filePath)}`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed copying file to clipboard', 'error');
      }
    },
    [previewMode, showToast]
  );

  const revealSafe = useCallback(
    async (path: string) => {
      if (previewMode) {
        showToast(`Preview: reveal ${path}`, 'info');
        return;
      }
      try {
        await revealInFolder(path);
      } catch (err) {
        showToast(err instanceof Error ? err.message : `Could not reveal ${path}`, 'error');
      }
    },
    [previewMode, showToast]
  );

  const openPathSafe = useCallback(
    async (path: string) => {
      if (previewMode) {
        showToast(`Preview: open ${path}`, 'info');
        return;
      }
      try {
        await openLocalPath(path);
      } catch (err) {
        showToast(err instanceof Error ? err.message : `Could not open ${path}`, 'error');
      }
    },
    [previewMode, showToast]
  );

  const effectiveOutputTemplate = useMemo(() => {
    if (outputDir.trim()) {
      const cleanDir = outputDir.trim().replace(/\\/g, '/').replace(/\/+$/, '');
      return `${cleanDir}/{name}.{ext}`;
    }
    return exportSettings.outputTemplate;
  }, [exportSettings.outputTemplate, outputDir]);

  const knownExistingOutputPaths = useMemo(() => {
    const set = new Set<string>();
    for (const h of exportHistory) set.add(h.outputPath);
    for (const j of activeJobs) {
      if (j.status === 'completed' || j.status === 'running') set.add(j.outputPath);
    }
    return set;
  }, [activeJobs, exportHistory]);

  const safeOutput = useMemo(() => {
    const rawOut = activeTab
      ? buildOutputPathPreview(effectiveOutputTemplate, activeTab.path, exportSettings.targetExt)
      : effectiveOutputTemplate;
    return resolveSafeOutputPath(
      rawOut,
      activeTab?.path ?? null,
      knownExistingOutputPaths,
      allowOverwrite
    );
  }, [activeTab, allowOverwrite, effectiveOutputTemplate, exportSettings.targetExt, knownExistingOutputPaths]);

  const resolvedOutputPath = safeOutput.outputPath;

  const effectiveExportSettings = useMemo<ExportSettings>(
    () => ({
      ...exportSettings,
      sourceDurationSec: activeDurationSec,
      sourceWidth: activeSourceSize?.width ?? null,
      sourceHeight: activeSourceSize?.height ?? null,
      trim: activeIsVideo ? trimState : undefined,
      crop: activeIsImage || activeIsVideo ? cropState : undefined,
    }),
    [activeDurationSec, activeIsImage, activeIsVideo, activeSourceSize, cropState, exportSettings, trimState]
  );

  const streamCopyBlockedReason = useMemo(() => {
    if (!trimState.enabled) return null;
    if (cropState.enabled) return 'Disabled while crop filter is active';
    if (exportSettings.scalePct !== 100) return 'Disabled while scale filter is active';
    if (exportSettings.qualityMode === 'target-size') return 'Disabled in Target Size mode';
    if (exportSettings.fps) return 'Disabled while FPS override is active';
    return null;
  }, [cropState.enabled, exportSettings.fps, exportSettings.qualityMode, exportSettings.scalePct, trimState.enabled]);

  const ffmpegArgs = useMemo(() => buildFfmpegArgs(effectiveExportSettings), [effectiveExportSettings]);

  const cliCommandPreview = useMemo(
    () => buildFfmpegCliPreview(activeTab?.path ?? null, resolvedOutputPath, ffmpegArgs),
    [activeTab?.path, ffmpegArgs, resolvedOutputPath]
  );

  // Throttled native taskbar progress indicator during active batch runs.
  const runningJobsList = useMemo(
    () => activeJobs.filter((j) => j.status === 'running'),
    [activeJobs]
  );

  useEffect(() => {
    if (previewMode || !isDesktopRuntime()) return;
    const now = Date.now();
    if (runningJobsList.length > 0) {
      if (now - lastTaskbarUpdateRef.current < 220) return;
      lastTaskbarUpdateRef.current = now;
      const avgPct =
        runningJobsList.reduce((acc, j) => acc + (j.progress.percent ?? 5), 0) /
        runningJobsList.length;
      void setTaskbarProgress('normal', avgPct);
      return;
    }
    void setTaskbarProgress('none', null);
  }, [previewMode, runningJobsList]);

  const launchQueuedJob = useCallback(
    async (job: ActiveJob) => {
      try {
        let outputPathFinal = job.outputPath;
        let outputBytesLen = 0;
        let elapsedMs = 0;
        let commandLine = job.commandLine;
        let stderrTail = '';

        if (job.targetSizeBytes && job.targetSizeBytes > 0 && IMAGE_EXTS.has(job.targetExt)) {
          const baseArgs: string[] = [];
          if (exportSettings.stripMetadata) baseArgs.push('-map_metadata', '-1');
          const cropPx = resolveCropPixels(cropState, activeSourceSize?.width, activeSourceSize?.height);
          const filters: string[] = [];
          if (cropPx) filters.push(`crop=${cropPx.width}:${cropPx.height}:${cropPx.x}:${cropPx.y}`);
          if (exportSettings.scalePct !== 100) {
            filters.push(`scale=iw*${(exportSettings.scalePct / 100).toFixed(2)}:-1`);
          }
          if (filters.length > 0) baseArgs.push('-vf', filters.join(','));
          const imgRes = await runNativeImageTargetSize({
            inputPath: job.inputPath,
            outputPath: job.outputPath,
            targetExt: job.targetExt,
            targetBytes: job.targetSizeBytes,
            baseArgs,
          });
          outputPathFinal = imgRes.outputPath;
          outputBytesLen = imgRes.outputBytesLen;
          elapsedMs = imgRes.elapsedMs;
          commandLine = imgRes.commandLine;
          stderrTail = `Target-size binary search finished at q=${imgRes.finalQuality} (${imgRes.iterations} passes)`;
        } else if (job.twoPassVideoBitrateKbps && job.twoPassVideoBitrateKbps > 0) {
          const commonArgs: string[] = ['-c:v', job.encoder];
          if (trimState.enabled && activeIsVideo) {
            if (trimState.startSec > 0) commonArgs.push('-ss', trimState.startSec.toFixed(3));
            if (trimState.endSec !== null && trimState.endSec > trimState.startSec) {
              commonArgs.push('-to', trimState.endSec.toFixed(3));
            }
          }
          const cropPx = resolveCropPixels(cropState, activeSourceSize?.width, activeSourceSize?.height);
          const filters: string[] = [];
          if (cropPx) filters.push(`crop=${cropPx.width}:${cropPx.height}:${cropPx.x}:${cropPx.y}`);
          if (exportSettings.scalePct !== 100) {
            filters.push(`scale=iw*${(exportSettings.scalePct / 100).toFixed(2)}:-2`);
          }
          if (filters.length > 0) commonArgs.push('-vf', filters.join(','));
          const audioArgs = exportSettings.stripAudio ? ['-an'] : ['-c:a', 'aac', '-b:a', '128k'];
          const twoRes = await runNativeFfmpegTwoPass(
            {
              jobId: job.jobId,
              inputPath: job.inputPath,
              outputPath: job.outputPath,
              commonArgs,
              videoBitrateKbps: job.twoPassVideoBitrateKbps,
              audioArgs,
              durationMs: job.durationMs ?? undefined,
            },
            (evt) => {
              if (canceledJobIdsRef.current.has(job.jobId)) return;
              setActiveJobs((prev) =>
                prev.map((j) => (j.jobId === job.jobId ? { ...j, progress: evt } : j))
              );
            }
          );
          outputPathFinal = twoRes.outputPath;
          outputBytesLen = twoRes.outputBytesLen;
          elapsedMs = twoRes.elapsedMs;
          commandLine = twoRes.commandLine;
          stderrTail = twoRes.stderrTail;
        } else {
          const res = await runNativeFfmpegPath(
            {
              jobId: job.jobId,
              inputPath: job.inputPath,
              outputPath: job.outputPath,
              args: job.args,
              durationMs: job.durationMs ?? undefined,
            },
            (evt) => {
              if (canceledJobIdsRef.current.has(job.jobId)) return;
              setActiveJobs((prev) =>
                prev.map((j) => (j.jobId === job.jobId ? { ...j, progress: evt } : j))
              );
            }
          );
          outputPathFinal = res.outputPath;
          outputBytesLen = res.outputBytesLen;
          elapsedMs = res.elapsedMs;
          commandLine = res.commandLine;
          stderrTail = res.stderrTail;
        }

        if (canceledJobIdsRef.current.has(job.jobId)) return;
        const previewOutUrl = IMAGE_EXTS.has(fileExtFromPath(outputPathFinal))
          ? await toLocalAssetUrl(outputPathFinal)
          : null;
        setActiveJobs((prev) =>
          prev.map((j) =>
            j.jobId === job.jobId
              ? {
                  ...j,
                  status: 'completed',
                  outputBytes: outputBytesLen,
                  outputPreviewUrl: previewOutUrl,
                  progress: { ...j.progress, percent: 100 },
                }
              : j
          )
        );
        setConsoleLines((prev) => [
          ...prev,
          `done in ${elapsedMs} ms (${formatBytesCompact(outputBytesLen)})`,
          ...(stderrTail ? [stderrTail] : []),
        ]);
        setExportHistory((prev) => [
          {
            id: job.jobId,
            inputPath: job.inputPath,
            outputPath: outputPathFinal,
            originalBytes: job.originalBytes,
            outputBytes: outputBytesLen,
            elapsedMs,
            encoder: job.encoder,
            commandLine,
            timestamp: new Date().toLocaleTimeString(),
          },
          ...prev,
        ]);
        showToast(`Exported ${job.label}`, 'success');
      } catch (err) {
        if (canceledJobIdsRef.current.has(job.jobId)) {
          canceledJobIdsRef.current.delete(job.jobId);
          return;
        }
        const msg = err instanceof Error ? err.message : String(err);
        setActiveJobs((prev) =>
          prev.map((j) => (j.jobId === job.jobId ? { ...j, status: 'failed', error: msg } : j))
        );
        setConsoleLines((prev) => [...prev, `error: ${msg}`]);
        showToast(`Export failed: ${job.label}`, 'error');
        void setTaskbarProgress('error', 100);
        window.setTimeout(() => void setTaskbarProgress('none', null), 1800);
      }
    },
    [activeIsVideo, activeSourceSize, cropState, exportSettings.scalePct, exportSettings.stripAudio, exportSettings.stripMetadata, showToast, trimState]
  );

  // Smart batch concurrency pump: CPU/image jobs up to `batchWorkers`, GPU video strictly serialized.
  useEffect(() => {
    if (previewMode || !isDesktopRuntime()) return;
    const pending = activeJobs.filter((j) => j.status === 'pending');
    if (pending.length === 0) return;
    const running = activeJobs.filter((j) => j.status === 'running');
    const nextBatch = pickNextRunnableJobs(pending, running, batchWorkers);
    if (nextBatch.length === 0) return;
    const ids = new Set(nextBatch.map((j) => j.jobId));
    setActiveJobs((prev) =>
      prev.map((j) => (ids.has(j.jobId) ? { ...j, status: 'running', startedAtMs: Date.now() } : j))
    );
    for (const job of nextBatch) {
      void launchQueuedJob(job);
    }
  }, [activeJobs, batchWorkers, launchQueuedJob, previewMode]);

  const executeJob = useCallback(
    async (opts: {
      label: string;
      inputPath: string;
      outputPath: string;
      ext: string;
      args: string[];
      encoder: string;
      originalBytes: number;
    }) => {
      const jobId = `job-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const targetExt = fileExtFromPath(opts.outputPath) || exportSettings.targetExt;
      const isVidTarget = VIDEO_EXTS.has(targetExt);
      const commandLine = buildFfmpegCliPreview(opts.inputPath, opts.outputPath, opts.args);
      setDrawerOpen(true);
      setDrawerTab('queue');

      const usesGpuEncoder = isVidTarget && isHardwareEncoder(opts.encoder);
      const targetSizeBytes =
        exportSettings.qualityMode === 'target-size' && exportSettings.targetSizeMb && exportSettings.targetSizeMb > 0
          ? Math.round(exportSettings.targetSizeMb * 1024 * 1024)
          : null;
      const twoPassVideoBitrateKbps =
        isVidTarget && exportSettings.qualityMode === 'target-size' && exportSettings.twoPass && exportSettings.targetSizeMb
          ? computeTargetVideoBitrateKbps(
              exportSettings.targetSizeMb,
              activeDurationSec && activeDurationSec > 0 ? activeDurationSec : 10,
              { stripAudio: exportSettings.stripAudio }
            ).videoBitrateKbps
          : null;

      if (previewMode) {
        const mockJob: ActiveJob = {
          jobId,
          label: opts.label,
          inputPath: opts.inputPath,
          outputPath: opts.outputPath,
          ext: opts.ext,
          targetExt,
          args: opts.args,
          encoder: opts.encoder,
          usesGpuEncoder,
          targetSizeBytes,
          twoPassVideoBitrateKbps,
          durationMs: activeDurationSec ? Math.round(activeDurationSec * 1000) : null,
          commandLine,
          startedAtMs: Date.now() - 4200,
          originalBytes: opts.originalBytes || 24_610_550,
          outputBytes: null,
          progress: { jobId, fps: 142.4, speed: '4.7x', outTimeMs: 12400, percent: 62.0 },
          status: 'running',
        };
        setActiveJobs((prev) => [mockJob, ...prev]);
        setConsoleLines((prev) => [...prev, `[preview] $ ${commandLine}`]);
        showToast(`Preview: queued ${opts.label}`, 'info');
        return;
      }

      if (opts.inputPath.startsWith('clipboard://')) {
        showToast('Save clipboard image to disk before running native FFmpeg.', 'error');
        return;
      }

      const newJob: ActiveJob = {
        jobId,
        label: opts.label,
        inputPath: opts.inputPath,
        outputPath: opts.outputPath,
        ext: opts.ext,
        targetExt,
        args: opts.args,
        encoder: opts.encoder,
        usesGpuEncoder,
        targetSizeBytes,
        twoPassVideoBitrateKbps,
        durationMs: activeDurationSec ? Math.round(activeDurationSec * 1000) : null,
        commandLine,
        startedAtMs: Date.now(),
        originalBytes: opts.originalBytes,
        outputBytes: null,
        progress: { jobId, fps: 0, speed: '0x', outTimeMs: 0, percent: 0 },
        status: 'pending',
      };
      setActiveJobs((prev) => [newJob, ...prev]);
      setConsoleLines((prev) => [...prev, `$ ${commandLine}`]);
    },
    [activeDurationSec, exportSettings.qualityMode, exportSettings.stripAudio, exportSettings.targetExt, exportSettings.targetSizeMb, exportSettings.twoPass, previewMode, showToast]
  );

  const handleRunExport = useCallback(async () => {
    if (!activeTab) {
      showToast('Select a local file tab before exporting.', 'info');
      return;
    }
    const origBytes = libraryFiles.find((f) => f.path === activeTab.path)?.sizeBytes ?? 0;
    await executeJob({
      label: activeTab.label,
      inputPath: activeTab.path,
      outputPath: resolvedOutputPath,
      ext: activeTab.ext,
      args: ffmpegArgs,
      encoder: exportSettings.encoder,
      originalBytes: origBytes,
    });
  }, [activeTab, executeJob, exportSettings.encoder, ffmpegArgs, libraryFiles, resolvedOutputPath, showToast]);

  const handleCancelJob = useCallback(
    async (jobId: string) => {
      canceledJobIdsRef.current.add(jobId);
      if (previewMode) {
        setActiveJobs((prev) =>
          prev.map((j) => (j.jobId === jobId ? { ...j, status: 'canceled' } : j))
        );
        showToast('Canceled preview job', 'info');
        return;
      }
      try {
        await cancelFfmpegJob(jobId);
        setActiveJobs((prev) =>
          prev.map((j) => (j.jobId === jobId ? { ...j, status: 'canceled' } : j))
        );
        setConsoleLines((prev) => [...prev, `canceled ${jobId}`]);
        showToast('Canceled FFmpeg job', 'info');
      } catch (err) {
        canceledJobIdsRef.current.delete(jobId);
        showToast(err instanceof Error ? err.message : String(err), 'error');
      }
    },
    [previewMode, showToast]
  );

  const filteredLibrary = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    return libraryFiles.filter((f) => {
      if (libraryFilter === 'images' && !IMAGE_EXTS.has(f.ext)) return false;
      if (libraryFilter === 'video' && !VIDEO_EXTS.has(f.ext)) return false;
      if (libraryFilter === 'exif' && !f.hasExifHeader) return false;
      if (q && !f.name.toLowerCase().includes(q) && !f.path.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [libraryFiles, libraryFilter, libraryQuery]);

  const filteredJobs = useMemo(() => {
    const q = queueQuery.trim().toLowerCase();
    if (!q) return activeJobs;
    return activeJobs.filter(
      (j) => j.label.toLowerCase().includes(q) || j.outputPath.toLowerCase().includes(q)
    );
  }, [activeJobs, queueQuery]);

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    if (!q) return exportHistory;
    return exportHistory.filter(
      (h) =>
        h.outputPath.toLowerCase().includes(q) ||
        h.inputPath.toLowerCase().includes(q) ||
        h.encoder.toLowerCase().includes(q)
    );
  }, [exportHistory, historyQuery]);

  const handleNavigateList = useCallback(
    (direction: 'up' | 'down') => {
      if (mode !== 'library' || filteredLibrary.length === 0) return;
      const idx = filteredLibrary.findIndex((f) => f.path === activeTabId);
      const nextIdx =
        idx < 0
          ? 0
          : direction === 'down'
          ? Math.min(filteredLibrary.length - 1, idx + 1)
          : Math.max(0, idx - 1);
      openFileTab(filteredLibrary[nextIdx]);
    },
    [activeTabId, filteredLibrary, mode, openFileTab]
  );

  const handleDeleteSelected = useCallback(() => {
    if (activeTabId) closeTab(activeTabId);
  }, [activeTabId, closeTab]);

  const handleEscape = useCallback(() => {
    if (contextMenu) {
      setContextMenu(null);
      return;
    }
    if (commandOpen) {
      setCommandOpen(false);
      return;
    }
    if (updaterOpen && updateState !== 'downloading') {
      setUpdaterOpen(false);
    }
  }, [commandOpen, contextMenu, updateState, updaterOpen]);

  const handleCopyActiveOutputFile = useCallback(() => {
    const doneForTab = activeTab
      ? activeJobs.find((j) => j.inputPath === activeTab.path && j.status === 'completed')
      : null;
    const target = doneForTab?.outputPath ?? activeTab?.path ?? null;
    if (!target) {
      showToast('No active file to copy.', 'info');
      return;
    }
    void copyFileSafe(target);
  }, [activeJobs, activeTab, copyFileSafe, showToast]);

  useDesktopChrome({
    onOpenCommandPalette: () => {
      setCommandIndex(0);
      setCommandOpen((v) => !v);
    },
    onOpenFiles: () => void handleOpenFiles(),
    onOpenFolder: () => void handleOpenFolder(),
    onOpenSettings: () => setUpdaterOpen(true),
    onStartQueue: () => void handleRunExport(),
    onNavigateList: handleNavigateList,
    onDeleteSelected: handleDeleteSelected,
    onEscape: handleEscape,
    onToggleSidebars: () => setSidebarsVisible((v) => !v),
    onPeekOriginalChange: setPeekingOriginal,
    onDropLocalPaths: (paths) => void handleDropLocalPaths(paths),
    onDragOverChange: setDragOver,
    onPasteClipboardImage: handlePasteClipboardImage,
    onCopyActiveFile: handleCopyActiveOutputFile,
    onWindowRevealed: () => setWindowRevealed(true),
  });

  // Resize drag handles with pointer capture & double-click reset.
  const startExplorerResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const origW = explorerWidth;
    const onMove = (ev: PointerEvent) => {
      setExplorerWidth(clamp(origW + (ev.clientX - startX), 180, 380));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const startInspectorResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const origW = inspectorWidth;
    const onMove = (ev: PointerEvent) => {
      setInspectorWidth(clamp(origW - (ev.clientX - startX), 240, 420));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const makeNoop = undefined;
  void makeNoop;

  const builtInPresets = useMemo(
    () => getBuiltInPresets(diagnostics?.recommendedEncoder || 'libx264'),
    [diagnostics?.recommendedEncoder]
  );
  const allPresets = useMemo(
    () => [...builtInPresets, ...customPresets],
    [builtInPresets, customPresets]
  );

  const applyPreset = useCallback(
    (preset: DesktopPreset) => {
      setActivePresetId(preset.id);
      setExportSettings((prev) => ({
        ...prev,
        ...preset.settings,
      }));
      showToast(`Applied preset: ${preset.name}`, 'info');
    },
    [showToast]
  );

  const handleSaveCustomPreset = useCallback(
    (rawName: string): boolean => {
      const trimmed = rawName.trim();
      if (!trimmed) {
        showToast('Enter a preset name.', 'error');
        return false;
      }
      const created: DesktopPreset = {
        id: `custom-${Date.now()}`,
        name: trimmed,
        tag: exportSettings.targetExt.toUpperCase(),
        description: `.${exportSettings.targetExt} ${exportSettings.encoder} CRF ${exportSettings.qualityCrf}`,
        builtIn: false,
        settings: { ...exportSettings },
      };
      setCustomPresets((prev) => [created, ...prev]);
      setActivePresetId(created.id);
      showToast(`Saved preset: ${trimmed}`, 'success');
      return true;
    },
    [exportSettings, showToast]
  );

  const handleDeleteCustomPreset = useCallback(
    (id: string, name: string) => {
      setCustomPresets((prev) => prev.filter((p) => p.id !== id));
      setActivePresetId((curr) => (curr === id ? null : curr));
      showToast(`Deleted preset: ${name}`, 'info');
    },
    [showToast]
  );

  const handleChangeExportSettings = useCallback((patch: Partial<ExportSettings>) => {
    setActivePresetId(null);
    setExportSettings((s) => ({ ...s, ...patch }));
  }, []);

  const handleChooseOutputFolder = useCallback(async () => {
    if (previewMode) {
      setOutputDir('C:/Projects/Stator/exports');
      showToast('Preview: output folder set to C:/Projects/Stator/exports', 'success');
      return;
    }
    try {
      const dir = await pickExportDirectory('Choose Output Folder');
      if (!dir) return;
      setOutputDir(dir);
      showToast(`Output folder: ${dir}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), 'error');
    }
  }, [previewMode, showToast]);

  const handleRemoveJobWithUndo = useCallback(
    (jobId: string) => {
      const idx = activeJobs.findIndex((j) => j.jobId === jobId);
      if (idx < 0) return;
      const snapshot: RemovedJobEntry<ActiveJob>[] = [{ item: activeJobs[idx], index: idx }];
      setActiveJobs((prev) => prev.filter((j) => j.jobId !== jobId));
      showToast(`Removed ${snapshot[0].item.label}`, 'info', {
        label: 'Undo',
        run: () => {
          setActiveJobs((curr) => restoreRemovedItems(curr, snapshot, (j) => j.jobId));
        },
      });
    },
    [activeJobs, showToast]
  );

  const handleClearCompletedWithUndo = useCallback(() => {
    const snapshot: RemovedJobEntry<ActiveJob>[] = [];
    activeJobs.forEach((job, idx) => {
      if (job.status !== 'running') snapshot.push({ item: job, index: idx });
    });
    if (snapshot.length === 0) return;
    setActiveJobs((prev) => prev.filter((j) => j.status === 'running'));
    showToast(`Cleared ${snapshot.length} job${snapshot.length === 1 ? '' : 's'}`, 'info', {
      label: 'Undo',
      run: () => {
        setActiveJobs((curr) => restoreRemovedItems(curr, snapshot, (j) => j.jobId));
      },
    });
  }, [activeJobs, showToast]);

  const handleMoveJob = useCallback((fromIdx: number, toIdx: number) => {
    setActiveJobs((prev) => reorderItems(prev, fromIdx, toIdx));
  }, []);

  const handleRetryJobById = useCallback(
    (jobId: string) => {
      const job = activeJobs.find((j) => j.jobId === jobId);
      if (!job) return;
      void executeJob({
        label: job.label,
        inputPath: job.inputPath,
        outputPath: job.outputPath,
        ext: job.ext,
        args: job.args,
        encoder: job.encoder,
        originalBytes: job.originalBytes,
      });
    },
    [activeJobs, executeJob]
  );

  const handleRecoveryAction = useCallback(
    (jobId: string, action: FfmpegRecoveryActionId) => {
      if (action === 'choose-output-folder') {
        void handleChooseOutputFolder();
        return;
      }
      const job = activeJobs.find((j) => j.jobId === jobId);
      if (!job) return;
      if (action === 'switch-cpu-x264') {
        const nextSettings: ExportSettings = { ...exportSettings, encoder: 'libx264' };
        const nextArgs = buildFfmpegArgs(nextSettings);
        setActivePresetId(null);
        setExportSettings(nextSettings);
        void executeJob({
          label: job.label,
          inputPath: job.inputPath,
          outputPath: job.outputPath,
          ext: job.ext,
          args: nextArgs,
          encoder: 'libx264',
          originalBytes: job.originalBytes,
        });
        showToast('Switched encoder to CPU libx264 and retried', 'info');
        return;
      }
      handleRetryJobById(jobId);
    },
    [activeJobs, executeJob, exportSettings, handleChooseOutputFolder, handleRetryJobById, showToast]
  );

  const handlePreviewJobById = useCallback(
    (jobId: string) => {
      const job = activeJobs.find((j) => j.jobId === jobId);
      if (!job) return;
      openFileTab({ path: job.inputPath, name: job.label, ext: job.ext });
      setMode('library');
    },
    [activeJobs, openFileTab]
  );

  const handleRowContextMenu = useCallback(
    (e: React.MouseEvent, jobId: string) => {
      e.preventDefault();
      e.stopPropagation();
      const job = activeJobs.find((j) => j.jobId === jobId);
      if (!job) return;
      setContextMenu({
        x: e.clientX,
        y: e.clientY,
        job,
        entry: {
          path: job.inputPath,
          name: job.label,
          ext: job.ext,
          sizeBytes: job.originalBytes,
          modifiedMs: job.startedAtMs,
          hasExifHeader: false,
        },
      });
    },
    [activeJobs]
  );

  const handleCopyRawLog = useCallback(
    (log: string) => {
      void copyTextSafe(log, 'FFmpeg log');
    },
    [copyTextSafe]
  );

  const handlePasteFromEmptyStage = useCallback(() => {
    showToast('Press Ctrl+V to paste an image from your clipboard.', 'info');
  }, [showToast]);

  const handleToggleCheckerboard = useCallback(() => setCheckerboard((c) => !c), []);
  const handleToggleAdvanced = useCallback(() => setAdvancedOpen((v) => !v), []);
  const handleCopyCliPreview = useCallback(
    () => void copyTextSafe(cliCommandPreview, 'FFmpeg command'),
    [cliCommandPreview, copyTextSafe]
  );
  const handleTriggerOpenFiles = useCallback(() => void handleOpenFiles(), [handleOpenFiles]);
  const handleTriggerOpenFolder = useCallback(() => void handleOpenFolder(), [handleOpenFolder]);
  const handleTriggerLoadFolder = useCallback((dir: string) => void loadFolder(dir), [loadFolder]);
  const handleTriggerStripExif = useCallback((p: string) => void handleStripExif(p), [handleStripExif]);
  const handleTriggerRunExport = useCallback(() => void handleRunExport(), [handleRunExport]);
  const handleTriggerCancelJob = useCallback((id: string) => void handleCancelJob(id), [handleCancelJob]);
  const handleTriggerOpenOutput = useCallback((p: string) => void openPathSafe(p), [openPathSafe]);
  const handleTriggerReveal = useCallback((p: string) => void revealSafe(p), [revealSafe]);
  const handleTriggerCopyFile = useCallback((p: string) => void copyFileSafe(p), [copyFileSafe]);
  const handleDimensionsDetected = useCallback((dims: string) => {
    setActiveDimensions(dims);
    const match = /^(\d+)x(\d+)$/.exec(dims);
    if (match) {
      setActiveSourceSize({ width: Number(match[1]), height: Number(match[2]) });
    }
  }, []);
  const handleInspectInStage = useCallback(
    (inputPath: string, outputPath: string) => {
      setCustomStageOverride({ inputPath, outputPath });
      openFileTab({
        path: inputPath,
        name: fileNameFromPath(inputPath),
        ext: fileExtFromPath(inputPath) || 'png',
      });
      setStageViewMode('compare');
      setMode('library');
      showToast(`Comparing ${fileNameFromPath(inputPath)} vs output`, 'info');
    },
    [openFileTab, showToast]
  );

  const quickStartPresets = useMemo(() => {
    const ids = ['webp-ship', 'social-h264', 'lossless-clean'];
    return ids
      .map((id) => builtInPresets.find((p) => p.id === id))
      .filter((p): p is DesktopPreset => Boolean(p));
  }, [builtInPresets]);

  const handleOpenHandoff = (hf: AgentHandoffPending) => {
    openFileTab({
      path: hf.imagePath,
      name: fileNameFromPath(hf.imagePath),
      ext: fileExtFromPath(hf.imagePath) || 'png',
    });
    if (hf.mode === 'bg-remover') setEditTool('bg-remover');
    else if (hf.mode === 'markup') setEditTool('markup');
    setMode('edit');
  };

  const handleReturnHandoff = (hf: AgentHandoffPending) => {
    showToast(`Handoff ${hf.id}: export your edit in Edit mode, then save to .stator/handoff`, 'info');
  };

  const runningAgentCount = (agentActivity?.sessions ?? []).filter((s) => Boolean(s.activeTool)).length;
  const pendingHandoffCount = agentActivity?.pendingHandoffs.length ?? 0;
  const agentBadgeCount = runningAgentCount + pendingHandoffCount;
  const agentStatusText =
    runningAgentCount > 0
      ? `${runningAgentCount} Active`
      : mcpClients.some((c) => c.status === 'active_now')
      ? 'Connected'
      : mcpClients.some((c) => c.status === 'configured_idle')
      ? 'Idle'
      : 'Offline';

  const isSystemWorking = hasRunningJobs || runningAgentCount > 0;

  const encoderOptions = useMemo(() => {
    const list = ['libx264', 'libx265', 'libaom-av1'];
    for (const hw of diagnostics?.hardwareEncoders ?? []) {
      if (!list.includes(hw)) list.unshift(hw);
    }
    return list;
  }, [diagnostics]);

  const openExternalSafe = useCallback(
    async (url: string) => {
      try {
        await openExternalUrl(url);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Could not open external URL', 'error');
      }
    },
    [showToast]
  );

  const handleCheckUpdates = useCallback(async () => {
    setUpdaterOpen(true);
    setUpdateError(null);
    setUpdateProgress(null);
    setUpdateState('checking');
    if (previewMode) {
      let updatePreview: string | null = null;
      try {
        updatePreview = new URLSearchParams(window.location.search).get('statorUpdatePreview');
      } catch {
        updatePreview = null;
      }
      if (updatePreview === 'available') {
        setUpdateInfo({
          available: true,
          version: '2.2.1',
          currentVersion: diagnostics?.appVersion ?? '2.2.0',
          body: PREVIEW_RELEASE_NOTES_MARKDOWN,
          date: '2026-12-20',
        });
        setUpdateState('available');
        return;
      }
      if (updatePreview === 'error') {
        setUpdateError(PREVIEW_UPDATE_ERROR);
        setUpdateState('error');
        return;
      }
      setUpdateInfo({
        available: false,
        version: null,
        currentVersion: diagnostics?.appVersion ?? '2.2.0',
        body: null,
        date: null,
      });
      setUpdateState('up-to-date');
      return;
    }
    try {
      const res = await checkForDesktopUpdate();
      setUpdateInfo(res);
      setUpdateState(res.available ? 'available' : 'up-to-date');
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : String(err));
      setUpdateState('error');
    }
  }, [diagnostics?.appVersion, previewMode]);

  const handleInstallUpdate = useCallback(async () => {
    setUpdateError(null);
    setUpdateState('downloading');
    if (previewMode) {
      showToast('Preview mode: signed updater install disabled', 'info');
      setUpdateState('up-to-date');
      return;
    }
    try {
      // Cancel active FFmpeg child processes and flush config before NSIS replaces files.
      const runningIds = activeJobs
        .filter((j) => j.status === 'running')
        .map((j) => j.jobId);
      if (runningIds.length > 0) {
        runningIds.forEach((id) => canceledJobIdsRef.current.add(id));
        await Promise.allSettled(runningIds.map((id) => cancelFfmpegJob(id)));
      }
      if (isDesktopRuntime()) {
        await Promise.allSettled([
          writeSharedConfig('presets.json', serializeCustomPresets(customPresets)),
          writeSharedConfig('agent-policy.json', JSON.stringify(agentPolicy, null, 2)),
        ]);
      }
      await installDesktopUpdate((p) => setUpdateProgress(p));
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : String(err));
      setUpdateState('error');
    }
  }, [activeJobs, agentPolicy, customPresets, previewMode, showToast]);

  const commandItems = useMemo(
    () => [
      { label: 'Open Media Files', shortcut: 'Ctrl+O', run: () => void handleOpenFiles() },
      { label: 'Open Folder in Library', shortcut: 'Ctrl+Shift+O', run: () => void handleOpenFolder() },
      { label: 'Run Native FFmpeg Export', shortcut: 'Ctrl+Enter', run: () => void handleRunExport() },
      { label: 'Switch to Library', run: () => setMode('library') },
      { label: 'Switch to Edit', run: () => setMode('edit') },
      { label: 'Switch to QA & Diff', run: () => setMode('qa') },
      {
        label: 'Switch to Agents: Activity',
        run: () => {
          setAgentsSubView('activity');
          setMode('agents');
        },
      },
      {
        label: 'Switch to Agents: Connections',
        run: () => {
          setAgentsSubView('connections');
          setMode('agents');
        },
      },
      { label: 'Switch to History', run: () => setMode('history') },
      { label: 'Toggle Sidebars', shortcut: 'Tab', run: () => setSidebarsVisible((v) => !v) },
      { label: 'Toggle Bottom Drawer', run: () => setDrawerOpen((v) => !v) },
      {
        label: 'Toggle Advanced Inspector',
        run: () => setAdvancedOpen((v) => !v),
      },
      { label: 'Toggle Light / Dark Theme', run: handleToggleThemeSmooth },
      {
        label: 'Copy Output File to Clipboard',
        shortcut: 'Ctrl+Shift+C',
        run: handleCopyActiveOutputFile,
      },
      {
        label: 'Copy FFmpeg CLI Command',
        run: () => void copyTextSafe(cliCommandPreview, 'FFmpeg CLI command'),
      },
      { label: 'Check for Updates / Settings', shortcut: 'Ctrl+,', run: () => void handleCheckUpdates() },
    ],
    [
      cliCommandPreview,
      copyTextSafe,
      handleCheckUpdates,
      handleOpenFiles,
      handleOpenFolder,
      handleRunExport,
      handleToggleThemeSmooth,
    ]
  );

  const visibleCommands = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    if (!q) return commandItems;
    return commandItems.filter((c) => c.label.toLowerCase().includes(q));
  }, [commandItems, commandQuery]);

  useEffect(() => {
    setCommandIndex((i) => clamp(i, 0, Math.max(0, visibleCommands.length - 1)));
  }, [visibleCommands.length]);

  const railItems: Array<{
    id: WorkstationMode;
    label: string;
    icon: React.ReactNode;
    badge?: number;
  }> = [
    { id: 'library', label: 'Library', icon: <FolderOpen className="w-4 h-4" /> },
    { id: 'edit', label: 'Edit', icon: <SlidersHorizontal className="w-4 h-4" /> },
    { id: 'qa', label: 'QA & Diff', icon: <Columns2 className="w-4 h-4" /> },
    { id: 'agents', label: 'Agents', icon: <Bot className="w-4 h-4" />, badge: agentBadgeCount },
    { id: 'history', label: 'History', icon: <History className="w-4 h-4" /> },
  ];

  const handleToggleMaximize = async () => {
    try {
      const next = await windowControls.toggleMaximize();
      setIsMaximized(next);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Window resize failed', 'error');
    }
  };

  const revealFrameMotion = bootSettled
    ? { initial: { opacity: 0.96, y: 6 }, animate: { opacity: 1, y: 0 } }
    : { initial: { opacity: 0.96, y: 0 }, animate: { opacity: 1, y: 0 } };

  const menuActions = contextMenu
    ? [
        {
          label: 'Convert Now',
          action: () => {
            openFileTab(contextMenu.entry);
            void executeJob({
              label: contextMenu.entry.name,
              inputPath: contextMenu.entry.path,
              outputPath: buildOutputPathPreview(
                exportSettings.outputTemplate,
                contextMenu.entry.path,
                exportSettings.targetExt
              ),
              ext: contextMenu.entry.ext,
              args: ffmpegArgs,
              encoder: exportSettings.encoder,
              originalBytes: contextMenu.entry.sizeBytes,
            });
          },
        },
        {
          label: 'Preview',
          action: () => {
            openFileTab(contextMenu.entry);
            setMode('library');
          },
        },
        {
          label: 'Open in Edit',
          action: () => {
            openFileTab(contextMenu.entry);
            setMode('edit');
          },
        },
        {
          label: 'Open in QA',
          action: () => {
            openFileTab(contextMenu.entry);
            setMode('qa');
          },
        },
        {
          label: 'Strip EXIF',
          action: () => void handleStripExif(contextMenu.entry.path),
        },
        {
          label: 'Copy File (Ctrl+Shift+C)',
          action: () =>
            void copyFileSafe(
              contextMenu.job?.status === 'completed'
                ? contextMenu.job.outputPath
                : contextMenu.entry.path
            ),
        },
        {
          label: 'Copy Path',
          action: () => void copyTextSafe(contextMenu.entry.path, 'path'),
        },
        {
          label: 'Copy FFmpeg Command',
          action: () => {
            const outPath = buildOutputPathPreview(
              exportSettings.outputTemplate,
              contextMenu.entry.path,
              exportSettings.targetExt
            );
            void copyTextSafe(
              buildFfmpegCliPreview(contextMenu.entry.path, outPath, ffmpegArgs),
              'FFmpeg command'
            );
          },
        },
        {
          label: 'Reveal in Folder',
          action: () => void revealSafe(contextMenu.entry.path),
        },
        {
          label: 'Remove',
          danger: true,
          action: () => {
            if (contextMenu.job) {
              handleRemoveJobWithUndo(contextMenu.job.jobId);
            } else {
              closeTab(contextMenu.entry.path);
              setLibraryFiles((prev) => prev.filter((f) => f.path !== contextMenu.entry.path));
            }
          },
        },
      ]
    : [];

  return (
    <div
      className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--stator-canvas)] text-[var(--stator-fg)] font-sans select-none"
      onContextMenu={(e) => {
        if ((e.target as HTMLElement)?.closest('input, textarea, pre, code')) return;
        e.preventDefault();
      }}
      data-testid="desktop-workstation"
    >
      {/* ZONE 1: Integrated Titlebar (36px) */}
      <motion.header
        data-tauri-drag-region
        {...revealFrameMotion}
        transition={{ duration: 0.24, ease: MOTION_EASE_OUT }}
        className={`h-[36px] shrink-0 flex items-center border-b border-[var(--stator-border)] bg-[var(--stator-shell)] shadow-[var(--stator-inner-highlight)] ${
          mac ? 'pl-[74px]' : 'pl-2'
        }`}
      >
        <div
          data-tauri-drag-region
          className="flex items-center gap-1.5 pr-3 border-r border-[var(--stator-border)] h-full shrink-0"
        >
          <span className="w-2.5 h-2.5 bg-[var(--stator-fg)] inline-block" aria-hidden="true" />
          <span className="text-xs font-semibold tracking-tight">Stator</span>
          <span className="font-mono text-[10px] text-[var(--stator-fg-subtle)] tabular-nums">
            v{diagnostics?.appVersion ?? '2.2.0'}
          </span>
        </div>

        {/* Open Document Tabs */}
        <div className="flex-1 min-w-0 flex items-center h-full overflow-x-auto no-scrollbar">
          {tabs.map((tab) => {
            const active = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    closeTab(tab.id);
                  }
                }}
                onClick={() => {
                  setActiveAssetUrl(null);
                  setActiveOutputUrl(null);
                  setActiveTabId(tab.id);
                }}
                className={`relative h-full flex items-center gap-1.5 px-2.5 border-r border-[var(--stator-border)] text-[11px] shrink-0 max-w-[190px] cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--stator-canvas)] text-[var(--stator-fg)] font-medium'
                    : 'bg-transparent text-[var(--stator-fg-muted)] hover:bg-[var(--stator-surface-2)]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="titlebar-active-tab-line"
                    transition={MOTION_SPRING_TIGHT}
                    className="absolute bottom-0 left-0 right-0 h-px bg-[var(--stator-fg)]"
                    aria-hidden="true"
                  />
                )}
                {VIDEO_EXTS.has(tab.ext) ? (
                  <Film className="w-3 h-3 shrink-0 opacity-75" />
                ) : (
                  <ImageIcon className="w-3 h-3 shrink-0 opacity-75" />
                )}
                <span className="truncate">{tab.label}</span>
                <button
                  type="button"
                  aria-label={`Close ${tab.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    closeTab(tab.id);
                  }}
                  className="p-0.5 text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          })}
          <button
            type="button"
            title="Open local files (Ctrl+O)"
            aria-label="Open local files"
            onClick={() => void handleOpenFiles()}
            className="h-full px-2 text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Titlebar Controls */}
        <div className="flex items-center h-full shrink-0">
          <button
            type="button"
            onClick={() => {
              setCommandIndex(0);
              setCommandOpen(true);
            }}
            className="h-[24px] mx-1.5 px-2 inline-flex items-center gap-1.5 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] shadow-[var(--stator-inner-highlight)] text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] rounded-sm cursor-pointer"
            aria-label="Open command palette"
          >
            <Search className="w-3 h-3" />
            <span className="hidden sm:inline">Commands</span>
            <Kbd>Ctrl+K</Kbd>
          </button>

          <button
            type="button"
            onClick={() => setMode('agents')}
            className="h-full px-2.5 inline-flex items-center gap-1.5 border-l border-[var(--stator-border)] text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
            title="Agents Control Center"
          >
            <span
              className={`w-1.5 h-1.5 ${
                runningAgentCount > 0 ? 'bg-[var(--stator-success)] animate-pulse' : 'bg-[var(--stator-fg-subtle)]'
              }`}
            />
            <span className="font-mono text-[10px] tabular-nums">{agentStatusText}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCheckUpdates()}
            title="Check for Updates (Ctrl+,)"
            aria-label="Check for Updates"
            className="h-full w-9 inline-flex items-center justify-center border-l border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={handleToggleThemeSmooth}
            aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="h-full w-9 inline-flex items-center justify-center border-l border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
          >
            <MorphIcon iconKey={isDark ? 'dark' : 'light'} className="w-3.5 h-3.5">
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </MorphIcon>
          </button>

          {!mac && (
            <div className="flex items-center h-full border-l border-[var(--stator-border)]">
              <button
                type="button"
                aria-label="Minimize window"
                onClick={() => void windowControls.minimize().catch(() => {})}
                className="h-full w-10 inline-flex items-center justify-center text-[var(--stator-fg-muted)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
                onClick={() => void handleToggleMaximize()}
                className="h-full w-10 inline-flex items-center justify-center text-[var(--stator-fg-muted)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
              >
                {isMaximized ? <Layers className="w-3 h-3" /> : <Square className="w-3 h-3" />}
              </button>
              <button
                type="button"
                aria-label="Close window"
                onClick={() => void windowControls.close().catch(() => {})}
                className="h-full w-10 inline-flex items-center justify-center text-[var(--stator-fg-muted)] hover:bg-[var(--stator-danger)] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </motion.header>

      {/* ZONE 2: Main Locked Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Slim Mode Rail (46px) with sliding layoutId bar */}
        <motion.nav
          aria-label="Workstation modes"
          {...revealFrameMotion}
          transition={{ duration: 0.24, delay: 0.04, ease: MOTION_EASE_OUT }}
          className="w-[46px] shrink-0 flex flex-col items-center py-2 gap-1 border-r border-[var(--stator-border)] bg-[var(--stator-shell)]"
        >
          {railItems.map((item) => {
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={item.label}
                aria-label={item.label}
                aria-pressed={active}
                onClick={() => setMode(item.id)}
                className={`relative w-8 h-8 inline-flex items-center justify-center rounded-sm cursor-pointer transition-colors ${
                  active
                    ? 'text-[var(--stator-cta-fg)]'
                    : 'text-[var(--stator-fg-muted)] hover:bg-[var(--stator-surface-2)] hover:text-[var(--stator-fg)]'
                }`}
              >
                {active && (
                  <>
                    <motion.span
                      layoutId="rail-active-bg"
                      transition={MOTION_SPRING_TIGHT}
                      className="absolute inset-0 bg-[var(--stator-cta-bg)] rounded-sm"
                      aria-hidden="true"
                    />
                    <motion.span
                      layoutId="rail-active-bar"
                      transition={MOTION_SPRING_TIGHT}
                      className="absolute -left-[7px] top-1.5 bottom-1.5 w-[2px] bg-[var(--stator-fg)]"
                      aria-hidden="true"
                    />
                  </>
                )}
                <span className="relative z-10">{item.icon}</span>
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute -top-1 -right-1 z-20 min-w-[14px] h-[14px] px-0.5 flex items-center justify-center bg-[var(--stator-fg)] text-[var(--stator-canvas)] border border-[var(--stator-canvas)] font-mono text-[9px] tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </motion.nav>

        {/* Resizable Left Explorer */}
        {sidebarsVisible && (
          <>
            <motion.aside
              style={{ width: explorerWidth }}
              {...revealFrameMotion}
              transition={{ duration: 0.24, delay: 0.06, ease: MOTION_EASE_OUT }}
              className="shrink-0 flex flex-col border-r border-[var(--stator-border)] bg-[var(--stator-shell)] overflow-hidden"
            >
              {mode === 'library' && (
                <div className="flex flex-col h-full overflow-hidden">
                  <div className="h-9 px-2.5 border-b border-[var(--stator-border)] flex items-center justify-between gap-2 shrink-0">
                    <span className="text-[11px] font-semibold text-[var(--stator-fg)]">Library</span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleOpenFolder()}
                        title="Open folder (Ctrl+Shift+O)"
                        aria-label="Open folder"
                        className="p-1 border border-[var(--stator-border)] bg-[var(--stator-surface)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] rounded-sm cursor-pointer"
                      >
                        <FolderOpen className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setLibraryView(libraryView === 'grid' ? 'table' : 'grid')}
                        title="Toggle grid/table"
                        aria-label="Toggle library view"
                        className="p-1 border border-[var(--stator-border)] bg-[var(--stator-surface)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] rounded-sm cursor-pointer"
                      >
                        {libraryView === 'grid' ? <List className="w-3 h-3" /> : <Grid className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>

                  {/* Search Input */}
                  <div className="px-2 py-1.5 border-b border-[var(--stator-border)] shrink-0">
                    <div className="relative">
                      <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--stator-fg-subtle)] pointer-events-none" />
                      <input
                        type="text"
                        value={libraryQuery}
                        onChange={(e) => setLibraryQuery(e.target.value)}
                        placeholder="Search files..."
                        aria-label="Search library files"
                        className="w-full pl-6 pr-2 py-1 border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] text-[11px] text-[var(--stator-fg)] rounded-sm"
                      />
                    </div>
                  </div>

                  {/* Quick Filters with shared layoutId */}
                  <div className="px-2 py-1.5 border-b border-[var(--stator-border)] flex gap-1 shrink-0">
                    {(['all', 'images', 'video', 'exif'] as LibraryFilter[]).map((f) => {
                      const active = libraryFilter === f;
                      return (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setLibraryFilter(f)}
                          aria-pressed={active}
                          className={`relative px-1.5 py-0.5 text-[10px] border rounded-sm cursor-pointer transition-colors ${
                            active
                              ? 'text-[var(--stator-cta-fg)] border-transparent'
                              : 'bg-transparent text-[var(--stator-fg-muted)] border-[var(--stator-border)] hover:text-[var(--stator-fg)]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="library-filter-active"
                              transition={MOTION_SPRING_TIGHT}
                              className="absolute inset-0 bg-[var(--stator-cta-bg)] rounded-[2px]"
                              aria-hidden="true"
                            />
                          )}
                          <span className="relative z-10">
                            {f === 'exif' ? 'EXIF' : f[0].toUpperCase() + f.slice(1)}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="px-2.5 py-1 border-b border-[var(--stator-border)] font-mono text-[10px] text-[var(--stator-fg-subtle)] truncate shrink-0">
                    {libraryDir || 'No folder selected'}
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto p-1.5">
                    {filteredLibrary.length === 0 ? (
                      <div className="p-4 text-center text-[11px] text-[var(--stator-fg-subtle)] space-y-2">
                        <p>
                          {libraryFiles.length === 0
                            ? 'Drop local files or open a folder to browse media.'
                            : 'No files match this filter.'}
                        </p>
                        {libraryFiles.length === 0 && (
                          <button
                            type="button"
                            onClick={() => void handleOpenFolder()}
                            className="border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-2.5 py-1 text-[10px] text-[var(--stator-fg)] rounded-sm cursor-pointer hover:bg-[var(--stator-surface-2)]"
                          >
                            Browse Folder
                          </button>
                        )}
                      </div>
                    ) : libraryView === 'grid' ? (
                      <div className="grid grid-cols-2 gap-1.5">
                        {filteredLibrary.map((entry) => {
                          const selected = activeTabId === entry.path;
                          return (
                            <button
                              key={entry.path}
                              type="button"
                              onClick={() => openFileTab(entry)}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setContextMenu({ x: e.clientX, y: e.clientY, entry });
                              }}
                              className={`text-left border p-1.5 rounded-sm cursor-pointer transition-colors ${
                                selected
                                  ? 'border-[var(--stator-fg)] bg-[var(--stator-surface-2)] shadow-[var(--stator-inner-highlight)]'
                                  : 'border-[var(--stator-border)] bg-[var(--stator-surface)] hover:border-[var(--stator-border-strong)]'
                              }`}
                            >
                              <div className="h-12 flex items-center justify-center bg-[var(--stator-canvas)] border border-[var(--stator-border)] overflow-hidden">
                                {previewMode && IMAGE_EXTS.has(entry.ext) ? (
                                  <img
                                    src={PREVIEW_SAMPLE_BEFORE_URL}
                                    alt=""
                                    className="w-full h-full object-cover opacity-85"
                                  />
                                ) : VIDEO_EXTS.has(entry.ext) ? (
                                  <Film className="w-4 h-4 text-[var(--stator-fg-subtle)]" />
                                ) : IMAGE_EXTS.has(entry.ext) ? (
                                  <ImageIcon className="w-4 h-4 text-[var(--stator-fg-subtle)]" />
                                ) : (
                                  <FileCode2 className="w-4 h-4 text-[var(--stator-fg-subtle)]" />
                                )}
                              </div>
                              <div className="mt-1 text-[10px] font-medium truncate text-[var(--stator-fg)]">
                                {entry.name}
                              </div>
                              <div className="font-mono text-[9px] tabular-nums text-[var(--stator-fg-subtle)]">
                                {formatBytesCompact(entry.sizeBytes)}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        {filteredLibrary.map((entry) => {
                          const selected = activeTabId === entry.path;
                          return (
                            <button
                              key={entry.path}
                              type="button"
                              onClick={() => openFileTab(entry)}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                setContextMenu({ x: e.clientX, y: e.clientY, entry });
                              }}
                              className={`stator-list-virtual-row w-full text-left px-2 py-1.5 border rounded-sm flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                                selected
                                  ? 'border-[var(--stator-fg)] bg-[var(--stator-surface-2)] shadow-[var(--stator-inner-highlight)]'
                                  : 'border-transparent hover:bg-[var(--stator-surface)] hover:border-[var(--stator-border)]'
                              }`}
                            >
                              <div className="min-w-0 flex items-center gap-1.5">
                                {VIDEO_EXTS.has(entry.ext) ? (
                                  <Film className="w-3 h-3 shrink-0 text-[var(--stator-fg-subtle)]" />
                                ) : IMAGE_EXTS.has(entry.ext) ? (
                                  <ImageIcon className="w-3 h-3 shrink-0 text-[var(--stator-fg-subtle)]" />
                                ) : (
                                  <FileCode2 className="w-3 h-3 shrink-0 text-[var(--stator-fg-subtle)]" />
                                )}
                                <span className="text-[11px] truncate text-[var(--stator-fg)]">
                                  {entry.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0 font-mono text-[9px] tabular-nums text-[var(--stator-fg-subtle)]">
                                {entry.hasExifHeader && (
                                  <span className="border border-[var(--stator-warning)]/40 text-[var(--stator-warning)] px-1 leading-[14px]">
                                    EXIF
                                  </span>
                                )}
                                <span className="min-w-[38px] text-right">
                                  {entry.sizeBytes > 0 ? formatBytesCompact(entry.sizeBytes) : '--'}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {mode === 'edit' && (
                <div className="flex flex-col h-full">
                  <div className="h-9 px-2.5 border-b border-[var(--stator-border)] flex items-center text-[11px] font-semibold">
                    Edit Engines
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    {(
                      [
                        ['markup', 'Markup & Annotate'],
                        ['bg-remover', 'Background Remover'],
                        ['color-grade', 'Color Grade & LUT'],
                        ['palette', 'Color Palette'],
                        ['mockup', 'Device Mockups'],
                        ['svg', 'SVG Studio'],
                      ] as Array<[EditSubTool, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setEditTool(id)}
                        className={`w-full text-left px-2.5 py-1.5 text-xs border rounded-sm cursor-pointer transition-colors ${
                          editTool === id
                            ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-[var(--stator-cta-bg)]'
                            : 'bg-transparent text-[var(--stator-fg-muted)] border-transparent hover:bg-[var(--stator-surface-2)] hover:text-[var(--stator-fg)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {mode === 'qa' && (
                <div className="flex flex-col h-full">
                  <div className="h-9 px-2.5 border-b border-[var(--stator-border)] flex items-center text-[11px] font-semibold">
                    QA &amp; Diff
                  </div>
                  <div className="p-3 text-xs text-[var(--stator-fg-muted)] space-y-2">
                    <p>Side-by-side, split-slider, and pixel-delta inspection runs locally inside the workstation viewport.</p>
                    <p className="font-mono text-[10px] text-[var(--stator-fg-subtle)]">
                      Zero network egress.
                    </p>
                  </div>
                </div>
              )}

              {mode === 'agents' && (
                <div className="flex flex-col h-full">
                  <div className="h-9 px-2.5 border-b border-[var(--stator-border)] flex items-center text-[11px] font-semibold">
                    Agents Control
                  </div>
                  <div className="p-1.5 space-y-0.5">
                    {(
                      [
                        ['activity', 'Live Activity', agentActivity?.events.length ?? 0],
                        ['connections', 'Connections', mcpClients.length + customMcpClients.length],
                        ['guardrails', 'Guardrails', agentPolicy.allowedRoots.length],
                        ['playground', 'Playground', null],
                      ] as const
                    ).map(([id, label, count]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setAgentsSubView(id)}
                        className={`w-full text-left px-2.5 py-1.5 text-xs border rounded-sm cursor-pointer flex items-center justify-between transition-colors ${
                          agentsSubView === id
                            ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-[var(--stator-cta-bg)]'
                            : 'text-[var(--stator-fg-muted)] border-transparent hover:bg-[var(--stator-surface-2)]'
                        }`}
                      >
                        <span>{label}</span>
                        {count !== null && (
                          <span className="font-mono text-[10px] tabular-nums">{count}</span>
                        )}
                      </button>
                    ))}
                  </div>
                  <div className="mt-auto border-t border-[var(--stator-border)] p-2.5 font-mono text-[10px] text-[var(--stator-fg-subtle)] space-y-1">
                    <div>Sessions: {agentActivity?.sessions.length ?? 0}</div>
                    <div>Pending Handoffs: {pendingHandoffCount}</div>
                    <div className="truncate">{agentActivity?.stateDir ?? 'Stator/agent/'}</div>
                  </div>
                </div>
              )}

              {mode === 'history' && (
                <div className="flex flex-col h-full">
                  <div className="h-9 px-2.5 border-b border-[var(--stator-border)] flex items-center justify-between">
                    <span className="text-[11px] font-semibold">Export History</span>
                    {exportHistory.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setExportHistory([]);
                          showToast('Cleared export history', 'info');
                        }}
                        className="text-[10px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-danger)] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="p-2.5 space-y-2">
                    <div className="relative">
                      <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--stator-fg-subtle)] pointer-events-none" />
                      <input
                        type="text"
                        value={historyQuery}
                        onChange={(e) => setHistoryQuery(e.target.value)}
                        placeholder="Search exports..."
                        aria-label="Search export history"
                        className="w-full pl-6 pr-2 py-1 border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] text-[11px] text-[var(--stator-fg)] rounded-sm"
                      />
                    </div>
                    <div className="text-[11px] text-[var(--stator-fg-muted)] font-mono tabular-nums">
                      {filteredHistory.length} recorded export{filteredHistory.length === 1 ? '' : 's'}
                    </div>
                  </div>
                </div>
              )}
            </motion.aside>

            {/* Explorer Drag Resize Handle (double-click resets) */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize left explorer"
              title="Drag to resize, double-click to reset"
              onPointerDown={startExplorerResize}
              onDoubleClick={() => setExplorerWidth(DEFAULT_EXPLORER_WIDTH)}
              className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-[var(--stator-border-control)] transition-colors"
            />
          </>
        )}

        {/* Center Viewport with AnimatePresence mode transitions */}
        <motion.main
          {...revealFrameMotion}
          transition={{ duration: 0.24, delay: 0.08, ease: MOTION_EASE_OUT }}
          className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[var(--stator-canvas)]"
        >
          <AnimatePresence mode="wait">
            {mode === 'agents' ? (
              <motion.div
                key="view-agents"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
                className="flex-1 min-h-0 overflow-hidden"
              >
                <ErrorBoundary scopeLabel="Agents Control Center">
                  <AgentsControlPanel
                    subView={agentsSubView}
                    onChangeSubView={setAgentsSubView}
                    activity={agentActivity}
                    clients={mcpClients}
                    customClients={customMcpClients}
                    onChangeCustomClients={setCustomMcpClients}
                    policy={agentPolicy}
                    onChangePolicy={setAgentPolicy}
                    diagnostics={diagnostics}
                    previewMode={previewMode}
                    onRefresh={() => void refreshAgents()}
                    onOpenHandoff={handleOpenHandoff}
                    onReturnHandoff={handleReturnHandoff}
                    onInspectInStage={handleInspectInStage}
                    onToast={showToast}
                  />
                </ErrorBoundary>
              </motion.div>
            ) : mode === 'edit' ? (
              <motion.div
                key={`view-edit-${editTool}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
                className="flex-1 min-h-0 overflow-y-auto p-4 select-text"
              >
                <ErrorBoundary scopeLabel="Edit Engine">
                  {editTool === 'markup' && <MarkupStudioTab onToast={showToast} />}
                  {editTool === 'bg-remover' && <BgRemoverTab onToast={showToast} />}
                  {editTool === 'color-grade' && <ColorGradeTab onToast={showToast} />}
                  {editTool === 'palette' && <ColorPaletteTab onToast={showToast} />}
                  {editTool === 'mockup' && <MockupStudioTab onToast={showToast} />}
                  {editTool === 'svg' && <SvgStudioTab onToast={showToast} />}
                </ErrorBoundary>
              </motion.div>
            ) : mode === 'qa' ? (
              <motion.div
                key="view-qa"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
                className="flex-1 min-h-0 overflow-y-auto p-4 select-text"
              >
                <ErrorBoundary scopeLabel="QA & Diff">
                  <ImageDiffTab onToast={showToast} />
                </ErrorBoundary>
              </motion.div>
            ) : mode === 'history' ? (
              <motion.div
                key="view-history"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
                className="flex-1 min-h-0 overflow-y-auto p-4"
              >
                <div className="border border-[var(--stator-border)] bg-[var(--stator-surface)] shadow-[var(--stator-inner-highlight)] overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-[var(--stator-border)] bg-[var(--stator-shell)] text-[10px] font-mono text-[var(--stator-fg-subtle)]">
                        <th className="py-2 px-2.5 whitespace-nowrap">Time</th>
                        <th className="py-2 px-2.5">Output</th>
                        <th className="py-2 px-2.5 whitespace-nowrap">Encoder</th>
                        <th className="py-2 px-2.5 text-right whitespace-nowrap">Size Delta</th>
                        <th className="py-2 px-2.5 text-right whitespace-nowrap">Elapsed</th>
                        <th className="py-2 px-2.5 text-right whitespace-nowrap">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="font-mono text-[11px] tabular-nums divide-y divide-[var(--stator-border)]">
                      {filteredHistory.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-10 text-center text-[var(--stator-fg-subtle)] font-sans text-xs">
                            No completed exports recorded yet.
                          </td>
                        </tr>
                      ) : (
                        filteredHistory.map((item) => {
                          const delta = computeByteDelta(item.originalBytes, item.outputBytes);
                          return (
                            <tr key={item.id} className="stator-list-virtual-row hover:bg-[var(--stator-shell)]">
                              <td className="py-2 px-2.5 text-[var(--stator-fg-subtle)] whitespace-nowrap">
                                {item.timestamp}
                              </td>
                              <td className="py-2 px-2.5 truncate max-w-[175px]" title={item.outputPath}>
                                {item.outputPath}
                              </td>
                              <td className="py-2 px-2.5 whitespace-nowrap">{item.encoder}</td>
                              <td className="py-2 px-2.5 text-right whitespace-nowrap">
                                <span className="text-[var(--stator-fg-muted)]">
                                  {item.originalBytes > 0 ? formatBytesCompact(item.originalBytes) : '--'}
                                </span>
                                <span className="mx-1 text-[var(--stator-fg-subtle)]">&rarr;</span>
                                <span className={delta?.improved ? 'text-[var(--stator-success)]' : 'text-[var(--stator-fg)]'}>
                                  {formatBytesCompact(item.outputBytes)}
                                </span>
                                {delta && (
                                  <span
                                    className={`ml-1 text-[10px] ${
                                      delta.improved ? 'text-[var(--stator-success)]' : 'text-[var(--stator-fg-subtle)]'
                                    }`}
                                  >
                                    ({delta.pctLabel})
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-2.5 text-right whitespace-nowrap">{item.elapsedMs} ms</td>
                              <td className="py-2 px-2.5 text-right whitespace-nowrap space-x-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    void executeJob({
                                      label: fileNameFromPath(item.inputPath),
                                      inputPath: item.inputPath,
                                      outputPath: item.outputPath,
                                      ext: fileExtFromPath(item.inputPath),
                                      args: ffmpegArgs,
                                      encoder: item.encoder,
                                      originalBytes: item.originalBytes,
                                    })
                                  }
                                  className="border border-[var(--stator-border)] px-1.5 py-0.5 text-[10px] hover:border-[var(--stator-border-strong)] cursor-pointer rounded-sm"
                                >
                                  Re-queue
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void copyFileSafe(item.outputPath)}
                                  className="border border-[var(--stator-border)] px-1.5 py-0.5 text-[10px] hover:border-[var(--stator-border-strong)] cursor-pointer rounded-sm"
                                >
                                  Copy File
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void revealSafe(item.outputPath)}
                                  className="border border-[var(--stator-border)] px-1.5 py-0.5 text-[10px] hover:border-[var(--stator-border-strong)] cursor-pointer rounded-sm"
                                >
                                  Reveal
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void copyTextSafe(item.commandLine, 'FFmpeg CLI')}
                                  className="border border-[var(--stator-border)] px-1.5 py-0.5 text-[10px] hover:border-[var(--stator-border-strong)] cursor-pointer rounded-sm"
                                >
                                  Copy CLI
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="view-library-stage"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.14, ease: MOTION_EASE_OUT }}
                className="flex-1 min-h-0 flex flex-col overflow-hidden"
              >
                <MediaStage
                  activeEntry={activeEntry}
                  activePath={activeTab?.path ?? null}
                  activeExt={activeExt}
                  activeLabel={activeTab?.label ?? ''}
                  sourceUrl={activeAssetUrl}
                  outputUrl={activeOutputUrl}
                  dimensions={activeDimensions}
                  isVideo={activeIsVideo}
                  isImage={activeIsImage}
                  zoom={zoom}
                  pan={pan}
                  checkerboard={checkerboard}
                  peekingOriginal={peekingOriginal}
                  compareMode={stageViewMode}
                  dragOver={dragOver}
                  scrubbingExif={scrubbingExif}
                  recentFolders={recentFolders}
                  quickPresets={quickStartPresets}
                  durationSec={activeDurationSec}
                  fps={activeFps}
                  sourceWidth={activeSourceSize?.width ?? null}
                  sourceHeight={activeSourceSize?.height ?? null}
                  trim={trimState}
                  crop={cropState}
                  streamCopyBlockedReason={streamCopyBlockedReason}
                  onTrimChange={setTrimState}
                  onCropChange={setCropState}
                  onVideoDurationDetected={setActiveDurationSec}
                  onZoomChange={setZoom}
                  onPanChange={setPan}
                  onToggleCheckerboard={handleToggleCheckerboard}
                  onChangeCompareMode={setStageViewMode}
                  onDimensionsDetected={handleDimensionsDetected}
                  onOpenFiles={handleTriggerOpenFiles}
                  onOpenFolder={handleTriggerOpenFolder}
                  onPasteImage={handlePasteFromEmptyStage}
                  onApplyPreset={applyPreset}
                  onOpenRecentFolder={handleTriggerLoadFolder}
                  onStripExif={handleTriggerStripExif}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.main>

        {/* Right Inspector with Resizable Splitter */}
        {sidebarsVisible && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize right inspector"
              title="Drag to resize, double-click to reset"
              onPointerDown={startInspectorResize}
              onDoubleClick={() => setInspectorWidth(DEFAULT_INSPECTOR_WIDTH)}
              className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-[var(--stator-border-control)] transition-colors"
            />
            <motion.aside
              style={{ width: inspectorWidth }}
              {...revealFrameMotion}
              transition={{ duration: 0.24, delay: 0.1, ease: MOTION_EASE_OUT }}
              className="shrink-0 border-l border-[var(--stator-border)] bg-[var(--stator-shell)] flex flex-col overflow-hidden"
            >
              <DesktopInspector
                activeExt={activeTab ? activeTab.ext : null}
                hasActiveTab={Boolean(activeTab)}
                allPresets={allPresets}
                activePresetId={activePresetId}
                exportSettings={effectiveExportSettings}
                encoderOptions={encoderOptions}
                hardwareEncoders={diagnostics?.hardwareEncoders ?? []}
                outputDir={outputDir}
                safeOutput={safeOutput}
                allowOverwrite={allowOverwrite}
                cliCommandPreview={cliCommandPreview}
                advancedOpen={advancedOpen}
                batchWorkers={batchWorkers}
                onChangeBatchWorkers={setBatchWorkers}
                onToggleAdvanced={handleToggleAdvanced}
                onApplyPreset={applyPreset}
                onSaveCustomPreset={handleSaveCustomPreset}
                onDeleteCustomPreset={handleDeleteCustomPreset}
                onChangeSettings={handleChangeExportSettings}
                onToggleAllowOverwrite={setAllowOverwrite}
                onChooseOutputFolder={() => void handleChooseOutputFolder()}
                onRunExport={handleTriggerRunExport}
                onCopyCommand={handleCopyCliPreview}
              />
            </motion.aside>
          </>
        )}
      </div>

      {/* ZONE 3: Collapsible Bottom Drawer (Queue / Console) */}
      <motion.section
        {...revealFrameMotion}
        transition={{ duration: 0.24, delay: 0.12, ease: MOTION_EASE_OUT }}
        className="shrink-0 border-t border-[var(--stator-border)] bg-[var(--stator-shell)]"
      >
        <div className="h-8 px-2 flex items-center justify-between gap-2 border-b border-[var(--stator-border)]">
          <div className="flex items-center gap-1 h-full">
            {(
              [
                ['queue', 'Queue', activeJobs.length],
                ['console', 'Console', null],
              ] as const
            ).map(([id, label, count]) => {
              const active = drawerTab === id && drawerOpen;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setDrawerTab(id);
                    setDrawerOpen(true);
                  }}
                  className={`relative h-full px-2.5 text-[11px] font-medium cursor-pointer inline-flex items-center gap-1 transition-colors ${
                    active ? 'text-[var(--stator-fg)]' : 'text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                  }`}
                >
                  {id === 'console' && <Terminal className="w-3 h-3" />}
                  <span>{label}</span>
                  {count !== null && (
                    <span className="font-mono text-[10px] tabular-nums text-[var(--stator-fg-subtle)]">
                      {count}
                    </span>
                  )}
                  {active && (
                    <motion.span
                      layoutId="bottom-drawer-tab-line"
                      transition={MOTION_SPRING_TIGHT}
                      className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--stator-fg)]"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5">
            {drawerOpen && drawerTab === 'queue' && activeJobs.length > 0 && (
              <>
                <input
                  type="text"
                  value={queueQuery}
                  onChange={(e) => setQueueQuery(e.target.value)}
                  placeholder="Filter queue..."
                  aria-label="Filter queue jobs"
                  className="h-5 w-32 border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-1.5 text-[10px] text-[var(--stator-fg)] rounded-sm"
                />
                <button
                  type="button"
                  onClick={handleClearCompletedWithUndo}
                  className="px-1.5 py-0.5 text-[10px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
                >
                  Clear done
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setDrawerOpen((o) => !o)}
              aria-label={drawerOpen ? 'Collapse bottom drawer' : 'Expand bottom drawer'}
              className="p-0.5 text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] cursor-pointer"
            >
              {drawerOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <AnimatePresence initial={false}>
          {drawerOpen && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: previewQueueShowcase ? 196 : 138 }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2, ease: MOTION_EASE_OUT }}
              className="overflow-y-auto p-2 bg-[var(--stator-canvas)]"
            >
              {drawerTab === 'queue' ? (
                filteredJobs.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-[11px] text-[var(--stator-fg-subtle)]">
                    {activeJobs.length === 0
                      ? 'No active native FFmpeg jobs. Press Ctrl+Enter to export the active tab.'
                      : 'No queue jobs match this filter.'}
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {filteredJobs.map((job, idx) => (
                      <DesktopQueueRow
                        key={job.jobId}
                        jobId={job.jobId}
                        index={idx}
                        totalCount={filteredJobs.length}
                        label={job.label}
                        inputPath={job.inputPath}
                        outputPath={job.outputPath}
                        ext={job.ext}
                        encoder={job.encoder}
                        status={job.status === 'pending' ? 'running' : job.status}
                        originalBytes={job.originalBytes}
                        outputBytes={job.outputBytes}
                        error={job.error}
                        previewSrc={
                          previewMode && IMAGE_EXTS.has(job.ext)
                            ? PREVIEW_SAMPLE_BEFORE_URL
                            : job.outputPreviewUrl ?? null
                        }
                        fps={job.progress.fps}
                        speed={job.progress.speed}
                        outTimeMs={job.progress.outTimeMs}
                        percent={job.progress.percent}
                        elapsedMs={job.status === 'running' ? nowTickMs - job.startedAtMs : 0}
                        onMove={handleMoveJob}
                        onCancel={handleTriggerCancelJob}
                        onRetry={handleRetryJobById}
                        onRecoveryAction={handleRecoveryAction}
                        onPreview={handlePreviewJobById}
                        onOpenOutput={handleTriggerOpenOutput}
                        onReveal={handleTriggerReveal}
                        onCopyFile={handleTriggerCopyFile}
                        onRemove={handleRemoveJobWithUndo}
                        onCopyLog={handleCopyRawLog}
                        onContextMenu={handleRowContextMenu}
                      />
                    ))}
                  </div>
                )
              ) : (
                <pre className="font-mono text-[10px] text-[var(--stator-fg-muted)] whitespace-pre-wrap select-text">
                  {consoleLines.join('\n')}
                </pre>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>

      {/* ZONE 4: 24px Status Bar */}
      <motion.footer
        data-testid="desktop-status-bar"
        {...revealFrameMotion}
        transition={{ duration: 0.24, delay: 0.14, ease: MOTION_EASE_OUT }}
        className="h-[24px] shrink-0 px-3 border-t border-[var(--stator-border)] bg-[var(--stator-shell)] flex items-center justify-between font-mono text-[10px] tabular-nums text-[var(--stator-fg-muted)] overflow-hidden whitespace-nowrap"
      >
        <div className="flex items-center gap-2 min-w-0 truncate">
          <span
            className={`w-1.5 h-1.5 shrink-0 ${
              isSystemWorking
                ? 'bg-[var(--stator-success)] animate-pulse'
                : 'bg-[var(--stator-fg-subtle)]/50'
            }`}
            aria-hidden="true"
          />
          <span>{diagnostics?.nativeFfmpegAvailable ? 'Native FFmpeg' : 'FFmpeg Unavailable'}</span>
          <span className="text-[var(--stator-border-control)]">|</span>
          <span>{exportSettings.encoder}</span>
          <span className="text-[var(--stator-border-control)]">|</span>
          <span>{diagnostics?.cpuCores ?? 0} Threads</span>
          {runningJobsList.length > 0 && (
            <>
              <span className="text-[var(--stator-border-control)]">|</span>
              <span className="text-[var(--stator-fg)]">
                {runningJobsList.length} worker{runningJobsList.length === 1 ? '' : 's'} active
              </span>
            </>
          )}
          <span className="text-[var(--stator-border-control)]">|</span>
          <span>Agents: {agentStatusText}</span>
          <span className="text-[var(--stator-border-control)]">|</span>
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="w-3 h-3" />
            Local Only
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span>{activeDimensions}</span>
          <span className="text-[var(--stator-border-control)]">|</span>
          <span>{Math.round(zoom * 100)}%</span>
        </div>
      </motion.footer>

      {/* Custom Sharp-Cornered Context Menu */}
      <AnimatePresence>
        {contextMenu && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.12, ease: MOTION_EASE_OUT }}
            style={{
              left: Math.min(contextMenu.x, window.innerWidth - 210),
              top: Math.min(contextMenu.y, window.innerHeight - (menuActions.length * 29 + 16)),
            }}
            className="fixed z-50 w-[196px] border border-[var(--stator-border-strong)] bg-[var(--stator-surface)] stator-surface-floating py-1 text-xs"
            role="menu"
          >
            {menuActions.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                onClick={() => {
                  item.action();
                  setContextMenu(null);
                }}
                className={`w-full text-left px-3 py-1.5 cursor-pointer hover:bg-[var(--stator-surface-2)] ${
                  item.danger ? 'text-[var(--stator-danger)]' : 'text-[var(--stator-fg)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Ctrl+K Command Palette */}
      <AnimatePresence>
        {commandOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px] flex items-start justify-center pt-[14vh]"
            onClick={() => setCommandOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-label="Workstation Command Palette"
              initial={{ opacity: 0, scale: 0.97, y: -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: -6 }}
              transition={MOTION_SPRING_PANEL}
              onClick={(e) => e.stopPropagation()}
              className="w-[480px] max-w-[92vw] border border-[var(--stator-border-strong)] bg-[var(--stator-surface)] stator-modal-sheet overflow-hidden"
            >
              <div className="flex items-center gap-2 px-3 py-2.5 border-b border-[var(--stator-border)]">
                <Search className="w-4 h-4 text-[var(--stator-fg-subtle)] shrink-0" />
                <input
                  type="text"
                  autoFocus
                  placeholder="Type a command..."
                  value={commandQuery}
                  onChange={(e) => {
                    setCommandQuery(e.target.value);
                    setCommandIndex(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setCommandOpen(false);
                    } else if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setCommandIndex((i) => Math.min(visibleCommands.length - 1, i + 1));
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setCommandIndex((i) => Math.max(0, i - 1));
                    } else if (e.key === 'Enter' && visibleCommands[commandIndex]) {
                      visibleCommands[commandIndex].run();
                      setCommandOpen(false);
                      setCommandQuery('');
                    }
                  }}
                  className="flex-1 bg-transparent text-xs text-[var(--stator-fg)] outline-none select-text"
                />
                <Kbd>Esc</Kbd>
              </div>
              <div className="max-h-[300px] overflow-y-auto py-1">
                {visibleCommands.length === 0 ? (
                  <div className="px-3 py-6 text-center text-xs text-[var(--stator-fg-subtle)]">
                    No matching commands.
                  </div>
                ) : (
                  visibleCommands.map((cmd, idx) => (
                    <button
                      key={cmd.label}
                      type="button"
                      onMouseEnter={() => setCommandIndex(idx)}
                      onClick={() => {
                        cmd.run();
                        setCommandOpen(false);
                        setCommandQuery('');
                      }}
                      className={`w-full text-left px-3 py-2 text-xs text-[var(--stator-fg)] cursor-pointer flex items-center justify-between ${
                        idx === commandIndex ? 'bg-[var(--stator-surface-2)]' : 'hover:bg-[var(--stator-surface-2)]'
                      }`}
                    >
                      <span>{cmd.label}</span>
                      {'shortcut' in cmd && cmd.shortcut && <Kbd>{cmd.shortcut}</Kbd>}
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Manual Software Update / Settings Dialog */}
      <AnimatePresence>
        {updaterOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
            className="fixed inset-0 z-50 bg-[#09090B]/70 backdrop-blur-[6px] flex items-center justify-center p-4"
            onClick={() => {
              if (updateState !== 'downloading') setUpdaterOpen(false);
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Software Updates"
              initial={{ opacity: 0, scale: 0.97, y: 6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 4 }}
              transition={MOTION_SPRING_PANEL}
              onClick={(e) => e.stopPropagation()}
              className="w-[520px] max-w-[92vw] border border-[var(--stator-border-strong)] bg-[var(--stator-surface)] stator-modal-sheet p-5 space-y-4"
            >
              <div className="flex items-start justify-between border-b border-[var(--stator-border)] pb-3">
                <div>
                  <h2 className="text-[13px] font-semibold tracking-tight text-[var(--stator-fg)]">
                    Software Updates
                  </h2>
                  <p className="font-mono text-[10px] text-[var(--stator-fg-subtle)] mt-0.5 tabular-nums">
                    Installed version: v{diagnostics?.appVersion ?? '2.2.0'}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close updates dialog"
                  disabled={updateState === 'downloading'}
                  onClick={() => setUpdaterOpen(false)}
                  className="p-1 text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] cursor-pointer disabled:opacity-40"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="text-xs text-[var(--stator-fg-muted)] space-y-3">
                {updateState === 'idle' && (
                  <p className="leading-relaxed">
                    Updates are manual only. Stator never checks in the background.
                  </p>
                )}
                {updateState === 'checking' && (
                  <p className="font-mono text-[11px] tabular-nums">Checking signed release feed...</p>
                )}
                {updateState === 'up-to-date' && (
                  <div className="flex items-center gap-2 border border-[var(--stator-success)]/35 bg-[var(--stator-success-soft)] px-3 py-2 text-[var(--stator-success)] font-medium">
                    <Check className="w-3.5 h-3.5 shrink-0" />
                    <span className="tabular-nums">
                      Up to date (v{diagnostics?.appVersion ?? '2.2.0'}).
                    </span>
                  </div>
                )}
                {updateState === 'available' && updateInfo && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[var(--stator-fg)] font-semibold tabular-nums">
                        Update available: v{updateInfo.version}
                      </p>
                      {updateInfo.date && (
                        <span className="font-mono text-[10px] text-[var(--stator-fg-subtle)] tabular-nums">
                          {updateInfo.date.slice(0, 10)}
                        </span>
                      )}
                    </div>
                    {updateInfo.body && (
                      <ReleaseNotesView
                        markdown={updateInfo.body}
                        onOpenUrl={(url) => void openExternalSafe(url)}
                      />
                    )}
                  </div>
                )}
                {updateState === 'downloading' && (
                  <div className="space-y-2 py-1">
                    <div className="flex justify-between font-mono text-[10px] tabular-nums text-[var(--stator-fg)]">
                      <span>
                        {updateProgress?.phase === 'installing'
                          ? 'Launching installer...'
                          : 'Downloading update...'}
                      </span>
                      <span>
                        {updateProgress?.percent !== null && updateProgress?.percent !== undefined
                          ? `${Math.round(updateProgress.percent)}%`
                          : formatBytesCompact(updateProgress?.downloadedBytes ?? 0)}
                      </span>
                    </div>
                    <div className="relative h-1.5 bg-[var(--stator-surface-2)] overflow-hidden">
                      <div
                        className="relative h-full w-full origin-left bg-[var(--stator-fg)] stator-progress-shimmer transition-transform duration-150"
                        style={{ transform: `scaleX(${clamp(updateProgress?.percent ?? 15, 0, 100) / 100})` }}
                      />
                    </div>
                  </div>
                )}
                {updateState === 'error' && updateError && (
                  <div
                    role="alert"
                    className="border border-[var(--stator-danger)]/40 bg-[var(--stator-danger-soft)] p-3 space-y-2"
                  >
                    <div className="flex items-start gap-2 text-[var(--stator-danger)]">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-semibold">Update could not be completed</div>
                        <div className="font-mono text-[10px] break-words leading-relaxed opacity-95">
                          {updateError}
                        </div>
                        {/signature|minisign|verify|public\s*key|invalid\s*key/i.test(updateError) && (
                          <div className="text-[11px] text-[var(--stator-fg-muted)] pt-1 leading-relaxed">
                            Older v2.1.1 builds use a retired signing key (B52A6A32C602D165). Download the latest installer once from the release page to move onto key BAFD3C3D43D687E4 for future in-app updates.
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          void openExternalSafe('https://github.com/AYYU945/Stator/releases/latest')
                        }
                        className="inline-flex items-center gap-1.5 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--stator-fg)] rounded-sm cursor-pointer hover:bg-[var(--stator-surface-2)]"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Open Release Page
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--stator-border)]">
                <button
                  type="button"
                  disabled={updateState === 'checking' || updateState === 'downloading'}
                  onClick={() => void handleCheckUpdates()}
                  className="border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-3 py-1.5 text-xs text-[var(--stator-fg)] rounded-sm cursor-pointer hover:bg-[var(--stator-surface-2)] disabled:opacity-50"
                >
                  Check for Updates
                </button>
                {(updateState === 'available' || updateState === 'downloading') && (
                  <button
                    type="button"
                    disabled={updateState === 'downloading'}
                    onClick={() => void handleInstallUpdate()}
                    className="border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-3 py-1.5 text-xs font-medium rounded-sm cursor-pointer hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Install &amp; Restart
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Dismissible Toast with Undo Support */}
      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            data-testid="desktop-toast"
            initial={{ opacity: 0, transform: 'translateY(8px)' }}
            animate={{ opacity: 1, transform: 'translateY(0px)' }}
            exit={{ opacity: 0, transform: 'translateY(8px)' }}
            transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
            className={`fixed bottom-9 right-4 z-40 border bg-[var(--stator-surface)] stator-surface-floating px-3 py-1.5 text-xs flex items-center gap-2 max-w-[420px] ${
              toast.tone === 'error'
                ? 'border-[var(--stator-danger)]/50 text-[var(--stator-danger)]'
                : toast.tone === 'success'
                ? 'border-[var(--stator-success)]/50 text-[var(--stator-fg)]'
                : 'border-[var(--stator-border-control)] text-[var(--stator-fg)]'
            }`}
          >
            {toast.tone === 'error' && <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
            {toast.tone === 'success' && <Check className="w-3.5 h-3.5 shrink-0 text-[var(--stator-success)]" aria-hidden="true" />}
            <span className="truncate">{toast.msg}</span>
            {toast.undoAction && (
              <button
                type="button"
                onClick={() => {
                  const act = toast.undoAction;
                  setToast(null);
                  act?.run();
                }}
                className="border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-2 py-0.5 text-[10px] font-medium cursor-pointer hover:opacity-90 shrink-0"
              >
                {toast.undoAction.label}
              </button>
            )}
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToast(null)}
              className="text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] cursor-pointer shrink-0"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Native Boot / Launch Overlay */}
      <AnimatePresence>
        {showLaunch && (
          <LaunchOverlay
            diagnostics={diagnostics}
            agentsReady={agentsReady}
            active={windowRevealed}
            onDismiss={dismissLaunch}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default DesktopWorkstation;
