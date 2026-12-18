import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  Download,
  FileCode2,
  Film,
  FolderOpen,
  Grid,
  History,
  Image as ImageIcon,
  Layers,
  List,
  Maximize2,
  Minus,
  Moon,
  Play,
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
  detectMcpClients,
  formatBytesCompact,
  formatProgressSummary,
  getAgentActivity,
  getDesktopDiagnostics,
  getDesktopWindowControls,
  installDesktopUpdate,
  isDesktopRuntime,
  isMacDesktop,
  pickExportDirectory,
  readLocalDirectory,
  revealInFolder,
  runNativeFfmpegPath,
  subscribeAgentActivity,
  toLocalAssetUrl,
  writeClipboardTextNative,
} from '../lib/runtimeAdapter.ts';
import { useDesktopChrome } from './useDesktopChrome.ts';
import { AgentsControlPanel } from './AgentsControlPanel.tsx';
import {
  PREVIEW_AGENT_ACTIVITY,
  PREVIEW_DIAGNOSTICS,
  PREVIEW_EXPORT_HISTORY,
  PREVIEW_LIBRARY_DIR,
  PREVIEW_LIBRARY_FILES,
  PREVIEW_MCP_CLIENTS,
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

interface OpenTab {
  id: string;
  label: string;
  path: string;
  ext: string;
}

interface ActiveJob {
  jobId: string;
  label: string;
  inputPath: string;
  outputPath: string;
  commandLine: string;
  startedAtMs: number;
  progress: FfmpegProgressEvent;
  status: 'running' | 'completed' | 'failed' | 'canceled';
  error?: string;
}

interface ContextMenuState {
  x: number;
  y: number;
  entry: LocalDirectoryEntry;
}

const EXPLORER_WIDTH_KEY = 'stator-desktop-explorer-w';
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

function readStoredExplorerWidth(): number {
  try {
    const raw = window.localStorage.getItem(EXPLORER_WIDTH_KEY);
    const parsed = raw ? Number(raw) : 240;
    return Number.isFinite(parsed) ? clamp(parsed, 180, 380) : 240;
  } catch {
    return 240;
  }
}

export const DesktopWorkstation: React.FC<DesktopWorkstationProps> = ({
  isDark,
  onToggleTheme,
  previewMode = false,
}) => {
  const mac = isMacDesktop();
  const windowControls = useMemo(() => getDesktopWindowControls(), []);

  const [mode, setMode] = useState<WorkstationMode>('library');
  const [editTool, setEditTool] = useState<EditSubTool>('markup');
  const [agentsSubView, setAgentsSubView] = useState<'activity' | 'connections'>('activity');
  const [sidebarsVisible, setSidebarsVisible] = useState(true);
  const [explorerWidth, setExplorerWidth] = useState<number>(() => readStoredExplorerWidth());
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [drawerTab, setDrawerTab] = useState<'queue' | 'console'>('queue');
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState('');
  const [isMaximized, setIsMaximized] = useState(false);

  const [diagnostics, setDiagnostics] = useState<DesktopDiagnostics | null>(
    previewMode ? PREVIEW_DIAGNOSTICS : null
  );
  const [libraryDir, setLibraryDir] = useState<string>(previewMode ? PREVIEW_LIBRARY_DIR : '');
  const [libraryFiles, setLibraryFiles] = useState<LocalDirectoryEntry[]>(
    previewMode ? PREVIEW_LIBRARY_FILES : []
  );
  const [libraryView, setLibraryView] = useState<'grid' | 'table'>('table');
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>('all');

  const [tabs, setTabs] = useState<OpenTab[]>(() =>
    previewMode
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
    previewMode ? PREVIEW_LIBRARY_FILES[0].path : null
  );
  const [activeAssetUrl, setActiveAssetUrl] = useState<string | null>(null);
  const [activeDimensions, setActiveDimensions] = useState<string>('1920x1080');

  // Canvas pan/zoom + peek state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [checkerboard, setCheckerboard] = useState(true);
  const [peekingOriginal, setPeekingOriginal] = useState(false);
  const panDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  // Inspector controls
  const [outputTemplate, setOutputTemplate] = useState('{dir}/out/{name}.{ext}');
  const [targetExt, setTargetExt] = useState('mp4');
  const [encoder, setEncoder] = useState(
    previewMode ? PREVIEW_DIAGNOSTICS.recommendedEncoder || 'libx264' : 'libx264'
  );
  const [qualityCrf, setQualityCrf] = useState(23);
  const [scalePct, setScalePct] = useState(100);

  // Queue / Console / History
  const [activeJobs, setActiveJobs] = useState<ActiveJob[]>([]);
  const [consoleLines, setConsoleLines] = useState<string[]>(() =>
    previewMode
      ? [
          '[18:24:11] $ ffmpeg -y -hide_banner -i "C:/Projects/Stator/media/studio-demo.mp4" -c:v h264_nvenc -cq 23 -c:a copy "C:/Projects/Stator/media/out/studio-demo.mp4"',
          '[18:24:15] done in 4120 ms (6.5 MB output)',
        ]
      : ['Stator Desktop Workstation console ready. Local processing only.']
  );
  const [exportHistory, setExportHistory] = useState<PreviewExportHistoryItem[]>(
    previewMode ? PREVIEW_EXPORT_HISTORY : []
  );

  // Agents state
  const [agentActivity, setAgentActivity] = useState<AgentActivityPayload | null>(
    previewMode ? PREVIEW_AGENT_ACTIVITY : null
  );
  const [mcpClients, setMcpClients] = useState<McpClientStatus[]>(
    previewMode ? PREVIEW_MCP_CLIENTS : []
  );

  // Context menu + toast + manual updater dialog (never auto-checks on startup)
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [updaterOpen, setUpdaterOpen] = useState(false);
  const [updateState, setUpdateState] = useState<'idle' | 'checking' | 'up-to-date' | 'available' | 'downloading' | 'error'>('idle');
  const [updateInfo, setUpdateInfo] = useState<DesktopUpdateCheckResult | null>(null);
  const [updateProgress, setUpdateProgress] = useState<DesktopUpdateProgress | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const refreshAgents = useCallback(async () => {
    if (previewMode) return;
    const [act, clients] = await Promise.all([getAgentActivity(), detectMcpClients()]);
    if (act) setAgentActivity(act);
    setMcpClients(clients);
  }, [previewMode]);

  // Initial diagnostics, agent snapshot, and watcher subscription
  useEffect(() => {
    if (previewMode) return;
    void (async () => {
      const diag = await getDesktopDiagnostics(true);
      if (diag) {
        setDiagnostics(diag);
        if (diag.recommendedEncoder) setEncoder(diag.recommendedEncoder);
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

  // Resolve asset URL when active tab changes
  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? null,
    [tabs, activeTabId]
  );

  useEffect(() => {
    if (!activeTab || previewMode || !isDesktopRuntime()) {
      setActiveAssetUrl(null);
      return;
    }
    if (!IMAGE_EXTS.has(activeTab.ext)) {
      setActiveAssetUrl(null);
      return;
    }
    let mounted = true;
    void toLocalAssetUrl(activeTab.path).then((url) => {
      if (mounted) setActiveAssetUrl(url);
    });
    return () => {
      mounted = false;
    };
  }, [activeTab, previewMode]);

  // Close context menu on any outside click or Escape
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('click', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [contextMenu]);

  const openFileTab = useCallback((entry: { path: string; name: string; ext: string }) => {
    setTabs((prev) => {
      if (prev.some((t) => t.id === entry.path)) return prev;
      return [...prev, { id: entry.path, label: entry.name, path: entry.path, ext: entry.ext }];
    });
    setActiveTabId(entry.path);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const closeTab = useCallback((id: string) => {
    setTabs((prev) => {
      const idx = prev.findIndex((t) => t.id === id);
      const next = prev.filter((t) => t.id !== id);
      setActiveTabId((curr) => {
        if (curr !== id) return curr;
        if (next.length === 0) return null;
        return next[Math.min(idx, next.length - 1)].id;
      });
      return next;
    });
  }, []);

  const handleOpenFolder = useCallback(async () => {
    if (previewMode) {
      showToast('Preview mode: folder picker uses sample local directory');
      return;
    }
    const dir = await pickExportDirectory('Open Media Folder');
    if (!dir) return;
    try {
      const entries = await readLocalDirectory(dir);
      setLibraryDir(dir);
      setLibraryFiles(entries);
      setMode('library');
      showToast(`Loaded ${entries.length} local file${entries.length === 1 ? '' : 's'}`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  }, [previewMode, showToast]);

  const handleDropLocalPaths = useCallback(
    (paths: string[]) => {
      if (paths.length === 0) return;
      const newEntries: LocalDirectoryEntry[] = paths.map((p) => {
        const norm = p.replace(/\\/g, '/');
        const name = norm.slice(norm.lastIndexOf('/') + 1) || p;
        const dot = name.lastIndexOf('.');
        const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
        return {
          path: p,
          name,
          ext,
          sizeBytes: 0,
          modifiedMs: Date.now(),
          hasExifHeader: false,
        };
      });
      setLibraryFiles((prev) => {
        const existing = new Set(prev.map((f) => f.path));
        return [...newEntries.filter((e) => !existing.has(e.path)), ...prev];
      });
      openFileTab(newEntries[0]);
      setMode('library');
      showToast(`Opened ${newEntries.length} local path${newEntries.length === 1 ? '' : 's'}`);
    },
    [openFileTab, showToast]
  );

  useDesktopChrome({
    onOpenCommandPalette: () => setCommandOpen((v) => !v),
    onToggleSidebars: () => setSidebarsVisible((v) => !v),
    onPeekOriginalChange: setPeekingOriginal,
    onDropLocalPaths: handleDropLocalPaths,
    onPasteClipboardImage: (file) => {
      showToast(`Pasted clipboard image (${formatBytesCompact(file.size)})`);
      setMode('edit');
    },
  });

  // Resize left explorer drag handle
  const startExplorerResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const origW = explorerWidth;
    const onMove = (ev: PointerEvent) => {
      const next = clamp(origW + (ev.clientX - startX), 180, 380);
      setExplorerWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      try {
        window.localStorage.setItem(EXPLORER_WIDTH_KEY, String(explorerWidth));
      } catch {
        // ignore storage errors
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(EXPLORER_WIDTH_KEY, String(explorerWidth));
    } catch {
      // ignore storage errors
    }
  }, [explorerWidth]);

  // Scrubbable numeric label helper
  const makeScrubHandler = (
    value: number,
    min: number,
    max: number,
    setter: (next: number) => void
  ) => (e: React.PointerEvent) => {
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

  const resolvedOutputPath = useMemo(() => {
    if (!activeTab) return outputTemplate;
    return buildOutputPathPreview(outputTemplate, activeTab.path, targetExt);
  }, [activeTab, outputTemplate, targetExt]);

  const ffmpegArgs = useMemo(() => {
    const args: string[] = [];
    if (VIDEO_EXTS.has(targetExt)) {
      args.push('-c:v', encoder);
      if (encoder === 'h264_nvenc') args.push('-cq', String(qualityCrf));
      else args.push('-crf', String(qualityCrf));
      if (scalePct !== 100) args.push('-vf', `scale=iw*${(scalePct / 100).toFixed(2)}:-2`);
      args.push('-c:a', 'copy');
    } else if (scalePct !== 100) {
      args.push('-vf', `scale=iw*${(scalePct / 100).toFixed(2)}:-1`);
    }
    return args;
  }, [encoder, qualityCrf, scalePct, targetExt]);

  const cliCommandPreview = useMemo(() => {
    const src = activeTab ? `"${activeTab.path}"` : '"<input>"';
    const dst = `"${resolvedOutputPath}"`;
    return `ffmpeg -y -hide_banner -i ${src} ${ffmpegArgs.join(' ')} ${dst}`.replace(/\s+/g, ' ').trim();
  }, [activeTab, ffmpegArgs, resolvedOutputPath]);

  const handleRunExport = async () => {
    if (!activeTab) {
      showToast('Select a local file tab before exporting.');
      return;
    }
    const jobId = `job-${Date.now()}`;
    setDrawerOpen(true);
    setDrawerTab('queue');

    if (previewMode) {
      const mockJob: ActiveJob = {
        jobId,
        label: activeTab.label,
        inputPath: activeTab.path,
        outputPath: resolvedOutputPath,
        commandLine: cliCommandPreview,
        startedAtMs: Date.now(),
        progress: { jobId, fps: 142.4, speed: '4.7x', outTimeMs: 12400, percent: 62.0 },
        status: 'running',
      };
      setActiveJobs((prev) => [mockJob, ...prev]);
      setConsoleLines((prev) => [...prev, `[preview] $ ${cliCommandPreview}`]);
      showToast('Preview: queued simulated native FFmpeg job');
      return;
    }

    const newJob: ActiveJob = {
      jobId,
      label: activeTab.label,
      inputPath: activeTab.path,
      outputPath: resolvedOutputPath,
      commandLine: cliCommandPreview,
      startedAtMs: Date.now(),
      progress: { jobId, fps: 0, speed: '0x', outTimeMs: 0, percent: 0 },
      status: 'running',
    };
    setActiveJobs((prev) => [newJob, ...prev]);
    setConsoleLines((prev) => [...prev, `$ ${cliCommandPreview}`]);

    try {
      const res = await runNativeFfmpegPath(
        {
          jobId,
          inputPath: activeTab.path,
          outputPath: resolvedOutputPath,
          args: ffmpegArgs,
        },
        (evt) => {
          setActiveJobs((prev) =>
            prev.map((j) => (j.jobId === jobId ? { ...j, progress: evt } : j))
          );
        }
      );
      setActiveJobs((prev) =>
        prev.map((j) =>
          j.jobId === jobId
            ? {
                ...j,
                status: 'completed',
                progress: { ...j.progress, percent: 100 },
              }
            : j
        )
      );
      setConsoleLines((prev) => [
        ...prev,
        `done in ${res.elapsedMs} ms (${formatBytesCompact(res.outputBytesLen)})`,
        ...(res.stderrTail ? [res.stderrTail] : []),
      ]);
      const originalBytes = libraryFiles.find((f) => f.path === activeTab.path)?.sizeBytes ?? 0;
      setExportHistory((prev) => [
        {
          id: jobId,
          inputPath: activeTab.path,
          outputPath: res.outputPath,
          originalBytes,
          outputBytes: res.outputBytesLen,
          elapsedMs: res.elapsedMs,
          encoder,
          commandLine: res.commandLine,
          timestamp: new Date().toLocaleTimeString(),
        },
        ...prev,
      ]);
      showToast(`Exported ${activeTab.label}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setActiveJobs((prev) =>
        prev.map((j) => (j.jobId === jobId ? { ...j, status: 'failed', error: msg } : j))
      );
      setConsoleLines((prev) => [...prev, `error: ${msg}`]);
      showToast('Native FFmpeg export failed');
    }
  };

  const handleCancelJob = async (jobId: string) => {
    if (previewMode) {
      setActiveJobs((prev) =>
        prev.map((j) => (j.jobId === jobId ? { ...j, status: 'canceled' } : j))
      );
      showToast('Canceled preview job');
      return;
    }
    try {
      await cancelFfmpegJob(jobId);
      setActiveJobs((prev) =>
        prev.map((j) => (j.jobId === jobId ? { ...j, status: 'canceled' } : j))
      );
      setConsoleLines((prev) => [...prev, `canceled ${jobId}`]);
      showToast('Canceled FFmpeg job');
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err));
    }
  };

  const handleOpenHandoff = (hf: AgentHandoffPending) => {
    const norm = hf.imagePath.replace(/\\/g, '/');
    const name = norm.slice(norm.lastIndexOf('/') + 1) || hf.imagePath;
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 ? name.slice(dot + 1).toLowerCase() : 'png';
    openFileTab({ path: hf.imagePath, name, ext });
    if (hf.mode === 'bg-remover') setEditTool('bg-remover');
    else if (hf.mode === 'markup') setEditTool('markup');
    setMode('edit');
  };

  const filteredLibrary = useMemo(() => {
    return libraryFiles.filter((f) => {
      if (libraryFilter === 'images') return IMAGE_EXTS.has(f.ext);
      if (libraryFilter === 'video') return VIDEO_EXTS.has(f.ext);
      if (libraryFilter === 'exif') return f.hasExifHeader;
      return true;
    });
  }, [libraryFiles, libraryFilter]);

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

  const encoderOptions = useMemo(() => {
    const list = ['libx264', 'libx265', 'libaom-av1'];
    for (const hw of diagnostics?.hardwareEncoders ?? []) {
      if (!list.includes(hw)) list.unshift(hw);
    }
    return list;
  }, [diagnostics]);

  const handleCheckUpdates = useCallback(async () => {
    setUpdaterOpen(true);
    setUpdateError(null);
    setUpdateProgress(null);
    setUpdateState('checking');
    if (previewMode) {
      setUpdateInfo({
        available: false,
        version: null,
        currentVersion: diagnostics?.appVersion ?? '2.1.1',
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
      showToast('Preview mode: signed updater install disabled');
      setUpdateState('up-to-date');
      return;
    }
    try {
      await installDesktopUpdate((p) => setUpdateProgress(p));
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : String(err));
      setUpdateState('error');
    }
  }, [previewMode, showToast]);

  const commandItems = useMemo(
    () => [
      { label: 'Check for Updates', run: () => void handleCheckUpdates() },
      { label: 'Open Folder in Library', run: () => void handleOpenFolder() },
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
      { label: 'Toggle Sidebars (Tab)', run: () => setSidebarsVisible((v) => !v) },
      { label: 'Toggle Bottom Drawer', run: () => setDrawerOpen((v) => !v) },
      { label: 'Toggle Light / Dark Theme', run: () => onToggleTheme() },
      {
        label: 'Copy FFmpeg CLI Command',
        run: () => {
          void writeClipboardTextNative(cliCommandPreview);
          showToast('Copied FFmpeg CLI command');
        },
      },
      { label: 'Run Native FFmpeg Export', run: () => void handleRunExport() },
    ],
    [cliCommandPreview, handleCheckUpdates, handleOpenFolder, onToggleTheme, showToast]
  );

  const visibleCommands = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    if (!q) return commandItems;
    return commandItems.filter((c) => c.label.toLowerCase().includes(q));
  }, [commandItems, commandQuery]);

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
    const next = await windowControls.toggleMaximize();
    setIsMaximized(next);
  };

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
      <header
        data-tauri-drag-region
        className={`h-[36px] shrink-0 flex items-center border-b border-[var(--stator-border)] bg-[var(--stator-shell)] ${
          mac ? 'pl-[74px]' : 'pl-2'
        }`}
      >
        {/* Brand mark */}
        <div
          data-tauri-drag-region
          className="flex items-center gap-1.5 pr-3 border-r border-[var(--stator-border)] h-full shrink-0"
        >
          <span className="w-2.5 h-2.5 bg-[var(--stator-fg)] inline-block" aria-hidden="true" />
          <span className="text-xs font-semibold tracking-tight">Stator</span>
          <span className="font-mono text-[10px] text-[var(--stator-fg-subtle)]">
            v{diagnostics?.appVersion ?? '2.1.1'}
          </span>
        </div>

        {/* Open Document Tabs */}
        <div className="flex-1 min-w-0 flex items-center h-full overflow-x-auto no-scrollbar">
          {tabs.map((tab) => {
            const active = tab.id === activeTabId;
            return (
              <div
                key={tab.id}
                className={`h-full flex items-center gap-1.5 px-2.5 border-r border-[var(--stator-border)] text-[11px] shrink-0 max-w-[190px] cursor-pointer ${
                  active
                    ? 'bg-[var(--stator-canvas)] text-[var(--stator-fg)] font-medium'
                    : 'bg-transparent text-[var(--stator-fg-muted)] hover:bg-[var(--stator-surface-2)]'
                }`}
                onClick={() => setActiveTabId(tab.id)}
              >
                {VIDEO_EXTS.has(tab.ext) ? (
                  <Film className="w-3 h-3 shrink-0 opacity-70" />
                ) : (
                  <ImageIcon className="w-3 h-3 shrink-0 opacity-70" />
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
            title="Open local folder"
            onClick={() => void handleOpenFolder()}
            className="h-full px-2 text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Titlebar Controls */}
        <div className="flex items-center h-full shrink-0">
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="h-[24px] mx-1.5 px-2 inline-flex items-center gap-1.5 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] rounded-sm cursor-pointer"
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
            title="Check for Updates"
            aria-label="Check for Updates"
            className="h-full w-9 inline-flex items-center justify-center border-l border-[var(--stator-border)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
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
                onClick={() => void windowControls.minimize()}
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
                onClick={() => void windowControls.close()}
                className="h-full w-10 inline-flex items-center justify-center text-[var(--stator-fg-muted)] hover:bg-[var(--stator-danger)] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* ZONE 2: Main Locked Workspace */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Slim Mode Rail (44px) */}
        <nav
          aria-label="Workstation modes"
          className="w-[44px] shrink-0 flex flex-col items-center py-2 gap-1 border-r border-[var(--stator-border)] bg-[var(--stator-shell)]"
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
                className={`relative w-8 h-8 inline-flex items-center justify-center rounded-sm border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-[var(--stator-cta-bg)]'
                    : 'bg-transparent text-[var(--stator-fg-muted)] border-transparent hover:bg-[var(--stator-surface-2)] hover:text-[var(--stator-fg)]'
                }`}
              >
                {item.icon}
                {item.badge !== undefined && item.badge > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-0.5 flex items-center justify-center bg-[var(--stator-fg)] text-[var(--stator-canvas)] border border-[var(--stator-canvas)] font-mono text-[9px] tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Resizable Left Explorer */}
        {sidebarsVisible && (
          <>
            <aside
              style={{ width: explorerWidth }}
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
                        title="Open folder"
                        className="p-1 border border-[var(--stator-border)] bg-[var(--stator-surface)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] rounded-sm cursor-pointer"
                      >
                        <FolderOpen className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setLibraryView(libraryView === 'grid' ? 'table' : 'grid')}
                        title="Toggle grid/table"
                        className="p-1 border border-[var(--stator-border)] bg-[var(--stator-surface)] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] rounded-sm cursor-pointer"
                      >
                        {libraryView === 'grid' ? <List className="w-3 h-3" /> : <Grid className="w-3 h-3" />}
                      </button>
                    </div>
                  </div>

                  {/* Quick Filters */}
                  <div className="px-2 py-1.5 border-b border-[var(--stator-border)] flex gap-1 shrink-0">
                    {(['all', 'images', 'video', 'exif'] as LibraryFilter[]).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setLibraryFilter(f)}
                        className={`px-1.5 py-0.5 text-[10px] border rounded-sm cursor-pointer ${
                          libraryFilter === f
                            ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-[var(--stator-cta-bg)]'
                            : 'bg-transparent text-[var(--stator-fg-muted)] border-[var(--stator-border)] hover:text-[var(--stator-fg)]'
                        }`}
                      >
                        {f === 'exif' ? 'Has EXIF' : f[0].toUpperCase() + f.slice(1)}
                      </button>
                    ))}
                  </div>

                  <div className="px-2.5 py-1 border-b border-[var(--stator-border)] font-mono text-[10px] text-[var(--stator-fg-subtle)] truncate shrink-0">
                    {libraryDir || 'No folder selected'}
                  </div>

                  <div className="flex-1 min-h-0 overflow-y-auto p-1.5">
                    {filteredLibrary.length === 0 ? (
                      <div className="p-4 text-center text-[11px] text-[var(--stator-fg-subtle)]">
                        Drop local files or open a folder to browse media.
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
                              className={`text-left border p-1.5 rounded-sm cursor-pointer ${
                                selected
                                  ? 'border-[var(--stator-fg)] bg-[var(--stator-surface-2)]'
                                  : 'border-[var(--stator-border)] bg-[var(--stator-surface)] hover:border-[var(--stator-border-strong)]'
                              }`}
                            >
                              <div className="h-12 flex items-center justify-center bg-[var(--stator-canvas)] border border-[var(--stator-border)]">
                                {VIDEO_EXTS.has(entry.ext) ? (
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
                              className={`w-full text-left px-2 py-1.5 border rounded-sm flex items-center justify-between gap-2 cursor-pointer ${
                                selected
                                  ? 'border-[var(--stator-fg)] bg-[var(--stator-surface-2)]'
                                  : 'border-transparent hover:bg-[var(--stator-surface)] hover:border-[var(--stator-border)]'
                              }`}
                            >
                              <div className="min-w-0 flex items-center gap-1.5">
                                {VIDEO_EXTS.has(entry.ext) ? (
                                  <Film className="w-3 h-3 shrink-0 text-[var(--stator-fg-subtle)]" />
                                ) : (
                                  <ImageIcon className="w-3 h-3 shrink-0 text-[var(--stator-fg-subtle)]" />
                                )}
                                <span className="text-[11px] truncate text-[var(--stator-fg)]">
                                  {entry.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0 font-mono text-[9px] tabular-nums text-[var(--stator-fg-subtle)]">
                                {entry.hasExifHeader && (
                                  <span className="border border-[var(--stator-warning)]/40 text-[var(--stator-warning)] px-1">
                                    EXIF
                                  </span>
                                )}
                                <span>{formatBytesCompact(entry.sizeBytes)}</span>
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
                        className={`w-full text-left px-2.5 py-1.5 text-xs border rounded-sm cursor-pointer ${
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
                      Uses zero network egress.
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
                    <button
                      type="button"
                      onClick={() => setAgentsSubView('activity')}
                      className={`w-full text-left px-2.5 py-1.5 text-xs border rounded-sm cursor-pointer flex items-center justify-between ${
                        agentsSubView === 'activity'
                          ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-[var(--stator-cta-bg)]'
                          : 'text-[var(--stator-fg-muted)] border-transparent hover:bg-[var(--stator-surface-2)]'
                      }`}
                    >
                      <span>Live Activity</span>
                      <span className="font-mono text-[10px] tabular-nums">
                        {agentActivity?.events.length ?? 0}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAgentsSubView('connections')}
                      className={`w-full text-left px-2.5 py-1.5 text-xs border rounded-sm cursor-pointer flex items-center justify-between ${
                        agentsSubView === 'connections'
                          ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-[var(--stator-cta-bg)]'
                          : 'text-[var(--stator-fg-muted)] border-transparent hover:bg-[var(--stator-surface-2)]'
                      }`}
                    >
                      <span>Connections</span>
                      <span className="font-mono text-[10px] tabular-nums">{mcpClients.length}</span>
                    </button>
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
                  <div className="h-9 px-2.5 border-b border-[var(--stator-border)] flex items-center text-[11px] font-semibold">
                    Export History
                  </div>
                  <div className="p-2 text-[11px] text-[var(--stator-fg-muted)] font-mono tabular-nums">
                    {exportHistory.length} recorded export{exportHistory.length === 1 ? '' : 's'}
                  </div>
                </div>
              )}
            </aside>

            {/* Explorer Drag Resize Handle */}
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize left explorer"
              onPointerDown={startExplorerResize}
              className="w-1 shrink-0 cursor-col-resize bg-transparent hover:bg-[var(--stator-border-control)] transition-colors"
            />
          </>
        )}

        {/* Center Viewport */}
        <main className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[var(--stator-canvas)]">
          {mode === 'agents' ? (
            <AgentsControlPanel
              subView={agentsSubView}
              onChangeSubView={setAgentsSubView}
              activity={agentActivity}
              clients={mcpClients}
              diagnostics={diagnostics}
              previewMode={previewMode}
              onRefresh={() => void refreshAgents()}
              onOpenHandoff={handleOpenHandoff}
              onToast={showToast}
            />
          ) : mode === 'edit' ? (
            <div className="flex-1 min-h-0 overflow-y-auto p-4 select-text">
              {editTool === 'markup' && <MarkupStudioTab onToast={showToast} />}
              {editTool === 'bg-remover' && <BgRemoverTab onToast={showToast} />}
              {editTool === 'color-grade' && <ColorGradeTab onToast={showToast} />}
              {editTool === 'palette' && <ColorPaletteTab onToast={showToast} />}
              {editTool === 'mockup' && <MockupStudioTab onToast={showToast} />}
              {editTool === 'svg' && <SvgStudioTab onToast={showToast} />}
            </div>
          ) : mode === 'qa' ? (
            <div className="flex-1 min-h-0 overflow-y-auto p-4 select-text">
              <ImageDiffTab onToast={showToast} />
            </div>
          ) : mode === 'history' ? (
            <div className="flex-1 min-h-0 overflow-y-auto p-4">
              <div className="border border-[var(--stator-border)] bg-[var(--stator-surface)] overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[var(--stator-border)] bg-[var(--stator-shell)] text-[10px] font-mono text-[var(--stator-fg-subtle)]">
                      <th className="py-2 px-3">Time</th>
                      <th className="py-2 px-3">Output</th>
                      <th className="py-2 px-3">Encoder</th>
                      <th className="py-2 px-3 text-right">Original</th>
                      <th className="py-2 px-3 text-right">Output</th>
                      <th className="py-2 px-3 text-right">Elapsed</th>
                      <th className="py-2 px-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="font-mono text-[11px] tabular-nums divide-y divide-[var(--stator-border)]">
                    {exportHistory.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-[var(--stator-fg-subtle)] font-sans text-xs">
                          No completed exports in this session.
                        </td>
                      </tr>
                    ) : (
                      exportHistory.map((item) => (
                        <tr key={item.id} className="hover:bg-[var(--stator-shell)]">
                          <td className="py-2 px-3 text-[var(--stator-fg-subtle)]">{item.timestamp}</td>
                          <td className="py-2 px-3 truncate max-w-[260px]" title={item.outputPath}>
                            {item.outputPath}
                          </td>
                          <td className="py-2 px-3">{item.encoder}</td>
                          <td className="py-2 px-3 text-right">{formatBytesCompact(item.originalBytes)}</td>
                          <td className="py-2 px-3 text-right text-[var(--stator-success)]">
                            {formatBytesCompact(item.outputBytes)}
                          </td>
                          <td className="py-2 px-3 text-right">{item.elapsedMs} ms</td>
                          <td className="py-2 px-3 text-right whitespace-nowrap space-x-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (previewMode) showToast(`Preview: reveal ${item.outputPath}`);
                                else void revealInFolder(item.outputPath);
                              }}
                              className="border border-[var(--stator-border)] px-1.5 py-0.5 text-[10px] hover:border-[var(--stator-border-strong)] cursor-pointer"
                            >
                              Reveal
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void writeClipboardTextNative(item.commandLine);
                                showToast('Copied FFmpeg CLI');
                              }}
                              className="border border-[var(--stator-border)] px-1.5 py-0.5 text-[10px] hover:border-[var(--stator-border-strong)] cursor-pointer"
                            >
                              Copy CLI
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* Matte Neutral Pan/Zoom Canvas */
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
              <div className="h-8 shrink-0 px-3 border-b border-[var(--stator-border)] bg-[var(--stator-shell)] flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-2 min-w-0 font-mono text-[10px] text-[var(--stator-fg-muted)]">
                  <span className="truncate">{activeTab ? activeTab.path : 'No document selected'}</span>
                  {peekingOriginal && (
                    <span className="border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-1.5 py-0.5 text-[var(--stator-fg)]">
                      Original Peek
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCheckerboard((c) => !c)}
                    className={`border px-1.5 py-0.5 text-[10px] cursor-pointer rounded-sm ${
                      checkerboard
                        ? 'border-[var(--stator-fg)] text-[var(--stator-fg)] bg-[var(--stator-surface)]'
                        : 'border-[var(--stator-border)] text-[var(--stator-fg-muted)]'
                    }`}
                  >
                    Checker
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setPan({ x: 0, y: 0 });
                    }}
                    className="border border-[var(--stator-border)] px-1.5 py-0.5 font-mono text-[10px] tabular-nums text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] rounded-sm cursor-pointer"
                  >
                    {Math.round(zoom * 100)}%
                  </button>
                  <span className="hidden md:inline-flex items-center gap-1 text-[10px] text-[var(--stator-fg-subtle)]">
                    <Kbd>Space</Kbd> Peek
                  </span>
                </div>
              </div>

              <div
                className={`flex-1 min-h-0 relative overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing ${
                  checkerboard ? 'stator-checkerboard' : 'bg-[var(--stator-stage)]'
                }`}
                onWheel={(e) => {
                  e.preventDefault();
                  const delta = e.deltaY < 0 ? 0.12 : -0.12;
                  setZoom((z) => Number(clamp(z + delta, 0.25, 6).toFixed(2)));
                }}
                onPointerDown={(e) => {
                  panDragRef.current = {
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: pan.x,
                    origY: pan.y,
                  };
                }}
                onPointerMove={(e) => {
                  const drag = panDragRef.current;
                  if (!drag) return;
                  setPan({
                    x: drag.origX + (e.clientX - drag.startX),
                    y: drag.origY + (e.clientY - drag.startY),
                  });
                }}
                onPointerUp={() => {
                  panDragRef.current = null;
                }}
                onPointerLeave={() => {
                  panDragRef.current = null;
                }}
              >
                <div
                  style={{
                    transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  }}
                  className="transition-transform duration-75"
                >
                  {activeAssetUrl ? (
                    <img
                      src={activeAssetUrl}
                      alt={activeTab?.label || 'Active media'}
                      draggable={false}
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        setActiveDimensions(`${img.naturalWidth}x${img.naturalHeight}`);
                      }}
                      className="max-h-[60vh] max-w-[60vw] object-contain border border-white/10"
                    />
                  ) : activeTab ? (
                    <div className="w-[420px] max-w-[70vw] aspect-video border border-white/15 bg-[#16171a] flex flex-col items-center justify-center p-6 text-center text-[#e4e4e7]">
                      {VIDEO_EXTS.has(activeTab.ext) ? (
                        <Film className="w-8 h-8 opacity-70" />
                      ) : (
                        <ImageIcon className="w-8 h-8 opacity-70" />
                      )}
                      <div className="mt-3 text-sm font-medium">{activeTab.label}</div>
                      <div className="mt-1 font-mono text-[10px] text-[#a1a1aa] break-all">
                        {activeTab.path}
                      </div>
                      <div className="mt-3 flex items-center gap-2 font-mono text-[10px] text-[#a1a1aa]">
                        <span className="border border-white/15 px-1.5 py-0.5 uppercase">
                          {activeTab.ext}
                        </span>
                        <span className="border border-white/15 px-1.5 py-0.5">
                          {activeDimensions}
                        </span>
                        <span className="border border-white/15 px-1.5 py-0.5">
                          Zero-copy path
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="border border-dashed border-white/20 p-8 text-center text-[#a1a1aa]">
                      <Maximize2 className="w-5 h-5 mx-auto opacity-70" />
                      <p className="mt-2 text-xs">Drop local files or open a folder to start.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>

        {/* Right Inspector (280px) */}
        {sidebarsVisible && (
          <aside className="w-[280px] shrink-0 border-l border-[var(--stator-border)] bg-[var(--stator-shell)] flex flex-col overflow-hidden">
            <div className="h-9 px-3 border-b border-[var(--stator-border)] flex items-center justify-between shrink-0">
              <span className="text-[11px] font-semibold">Inspector</span>
              <span className="font-mono text-[10px] text-[var(--stator-fg-subtle)]">
                {activeTab ? activeTab.ext.toUpperCase() : 'NONE'}
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
              {/* Encoder */}
              <div className="space-y-1.5">
                <label htmlFor="desktop-encoder" className="block text-[11px] text-[var(--stator-fg-muted)]">
                  Encoder
                </label>
                <select
                  id="desktop-encoder"
                  value={encoder}
                  onChange={(e) => setEncoder(e.target.value)}
                  className="w-full border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-2 py-1 font-mono text-xs text-[var(--stator-fg)] rounded-sm"
                >
                  {encoderOptions.map((enc) => (
                    <option key={enc} value={enc}>
                      {enc}
                      {diagnostics?.hardwareEncoders?.includes(enc) ? ' (GPU)' : ' (CPU)'}
                    </option>
                  ))}
                </select>
              </div>

              {/* Target Extension */}
              <div className="space-y-1.5">
                <label htmlFor="desktop-format" className="block text-[11px] text-[var(--stator-fg-muted)]">
                  Output Format
                </label>
                <select
                  id="desktop-format"
                  value={targetExt}
                  onChange={(e) => setTargetExt(e.target.value)}
                  className="w-full border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-2 py-1 font-mono text-xs text-[var(--stator-fg)] rounded-sm"
                >
                  {['mp4', 'webm', 'mov', 'webp', 'avif', 'png', 'jpg'].map((ext) => (
                    <option key={ext} value={ext}>
                      .{ext}
                    </option>
                  ))}
                </select>
              </div>

              {/* Scrubbable CRF / Quality */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    onPointerDown={makeScrubHandler(qualityCrf, 10, 40, setQualityCrf)}
                    className="text-[var(--stator-fg-muted)] cursor-ew-resize underline decoration-dotted underline-offset-2"
                    title="Drag horizontally to scrub value"
                  >
                    Quality / CRF
                  </span>
                  <span className="font-mono tabular-nums text-[var(--stator-fg)]">{qualityCrf}</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={40}
                  value={qualityCrf}
                  onChange={(e) => setQualityCrf(Number(e.target.value))}
                  aria-label="Quality CRF"
                  className="w-full stator-slider"
                  style={{ '--slider-pct': `${((qualityCrf - 10) / 30) * 100}%` } as React.CSSProperties}
                />
              </div>

              {/* Scrubbable Scale */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span
                    onPointerDown={makeScrubHandler(scalePct, 25, 100, setScalePct)}
                    className="text-[var(--stator-fg-muted)] cursor-ew-resize underline decoration-dotted underline-offset-2"
                    title="Drag horizontally to scrub value"
                  >
                    Scale %
                  </span>
                  <span className="font-mono tabular-nums text-[var(--stator-fg)]">{scalePct}%</span>
                </div>
                <input
                  type="range"
                  min={25}
                  max={100}
                  step={5}
                  value={scalePct}
                  onChange={(e) => setScalePct(Number(e.target.value))}
                  aria-label="Output scale percent"
                  className="w-full stator-slider"
                  style={{ '--slider-pct': `${((scalePct - 25) / 75) * 100}%` } as React.CSSProperties}
                />
              </div>

              {/* Output Path Template */}
              <div className="space-y-1.5 pt-2 border-t border-[var(--stator-border)]">
                <label htmlFor="desktop-out-template" className="block text-[11px] text-[var(--stator-fg-muted)]">
                  Output Path Template
                </label>
                <input
                  id="desktop-out-template"
                  type="text"
                  value={outputTemplate}
                  onChange={(e) => setOutputTemplate(e.target.value)}
                  className="w-full border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-2 py-1 font-mono text-[11px] text-[var(--stator-fg)] rounded-sm"
                />
                <div className="font-mono text-[10px] text-[var(--stator-fg-subtle)] break-all">
                  {resolvedOutputPath}
                </div>
              </div>

              {/* Actions */}
              <div className="space-y-2 pt-2 border-t border-[var(--stator-border)]">
                <button
                  type="button"
                  onClick={() => void handleRunExport()}
                  className="w-full h-8 inline-flex items-center justify-center gap-1.5 border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] text-xs font-medium rounded-sm cursor-pointer hover:opacity-90"
                >
                  <Play className="w-3.5 h-3.5" />
                  Export via Native FFmpeg
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void writeClipboardTextNative(cliCommandPreview);
                    showToast('Copied as FFmpeg CLI');
                  }}
                  className="w-full h-8 inline-flex items-center justify-center gap-1.5 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[var(--stator-fg)] text-xs rounded-sm cursor-pointer hover:bg-[var(--stator-surface-2)]"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copy as FFmpeg / CLI
                </button>
              </div>
            </div>
          </aside>
        )}
      </div>

      {/* ZONE 3: Collapsible Bottom Drawer (Queue / Console) */}
      <section className="shrink-0 border-t border-[var(--stator-border)] bg-[var(--stator-shell)]">
        <div className="h-7 px-2 flex items-center justify-between border-b border-[var(--stator-border)]">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                setDrawerTab('queue');
                setDrawerOpen(true);
              }}
              className={`px-2 py-0.5 text-[11px] font-medium rounded-sm cursor-pointer ${
                drawerTab === 'queue' && drawerOpen
                  ? 'bg-[var(--stator-surface-2)] text-[var(--stator-fg)]'
                  : 'text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
              }`}
            >
              Queue
              <span className="ml-1 font-mono text-[10px] tabular-nums">{activeJobs.length}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDrawerTab('console');
                setDrawerOpen(true);
              }}
              className={`px-2 py-0.5 text-[11px] font-medium rounded-sm cursor-pointer inline-flex items-center gap-1 ${
                drawerTab === 'console' && drawerOpen
                  ? 'bg-[var(--stator-surface-2)] text-[var(--stator-fg)]'
                  : 'text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
              }`}
            >
              <Terminal className="w-3 h-3" />
              Console
            </button>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen((o) => !o)}
            aria-label={drawerOpen ? 'Collapse bottom drawer' : 'Expand bottom drawer'}
            className="p-0.5 text-[var(--stator-fg-subtle)] hover:text-[var(--stator-fg)] cursor-pointer"
          >
            {drawerOpen ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>

        {drawerOpen && (
          <div className="h-[112px] overflow-y-auto p-2 bg-[var(--stator-canvas)]">
            {drawerTab === 'queue' ? (
              activeJobs.length === 0 ? (
                <div className="h-full flex items-center justify-center text-[11px] text-[var(--stator-fg-subtle)]">
                  No active native FFmpeg jobs.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {activeJobs.map((job) => {
                    const pct = job.progress.percent ?? 0;
                    const elapsed = Date.now() - job.startedAtMs;
                    return (
                      <div
                        key={job.jobId}
                        className="border border-[var(--stator-border)] bg-[var(--stator-surface)] px-2.5 py-1.5 flex items-center gap-3"
                      >
                        <div className="min-w-0 w-40">
                          <div className="text-[11px] font-medium truncate">{job.label}</div>
                          <div className="font-mono text-[9px] text-[var(--stator-fg-subtle)] uppercase">
                            {job.status}
                          </div>
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="h-1.5 bg-[var(--stator-surface-2)] overflow-hidden">
                            <div
                              className="h-full bg-[var(--stator-fg)] transition-[width] duration-150"
                              style={{ width: `${clamp(pct, 0, 100)}%` }}
                            />
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] tabular-nums text-[var(--stator-fg-muted)]">
                            {job.error
                              ? job.error
                              : formatProgressSummary(job.progress, elapsed)}
                          </div>
                        </div>
                        {job.status === 'running' && (
                          <button
                            type="button"
                            onClick={() => void handleCancelJob(job.jobId)}
                            className="border border-[var(--stator-danger)]/40 text-[var(--stator-danger)] px-2 py-0.5 text-[10px] rounded-sm cursor-pointer hover:bg-[var(--stator-danger-soft)]"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            ) : (
              <pre className="font-mono text-[10px] text-[var(--stator-fg-muted)] whitespace-pre-wrap select-text">
                {consoleLines.join('\n')}
              </pre>
            )}
          </div>
        )}
      </section>

      {/* ZONE 4: 24px Status Bar */}
      <footer
        data-testid="desktop-status-bar"
        className="h-[24px] shrink-0 px-3 border-t border-[var(--stator-border)] bg-[var(--stator-shell)] flex items-center justify-between font-mono text-[10px] tabular-nums text-[var(--stator-fg-muted)] overflow-hidden whitespace-nowrap"
      >
        <div className="flex items-center gap-2 min-w-0 truncate">
          <span>{diagnostics?.nativeFfmpegAvailable ? 'Native FFmpeg' : 'FFmpeg Unavailable'}</span>
          <span className="text-[var(--stator-border-control)]">|</span>
          <span>{encoder}</span>
          <span className="text-[var(--stator-border-control)]">|</span>
          <span>{diagnostics?.cpuCores ?? 0} Threads</span>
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
      </footer>

      {/* Custom Monochrome Luxe Context Menu */}
      {contextMenu && (
        <div
          style={{ left: Math.min(contextMenu.x, window.innerWidth - 190), top: Math.min(contextMenu.y, window.innerHeight - 160) }}
          className="fixed z-50 w-[180px] border border-[var(--stator-border-strong)] bg-[var(--stator-surface)] stator-surface-floating py-1 text-xs"
        >
          {[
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
              label: 'Scrub EXIF',
              action: () => {
                showToast(`Queued EXIF scrub for ${contextMenu.entry.name}`);
              },
            },
            {
              label: 'Reveal in Folder',
              action: () => {
                if (previewMode) showToast(`Preview: reveal ${contextMenu.entry.path}`);
                else void revealInFolder(contextMenu.entry.path);
              },
            },
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => {
                item.action();
                setContextMenu(null);
              }}
              className="w-full text-left px-3 py-1.5 text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Ctrl+K Command Palette */}
      {commandOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-start justify-center pt-[14vh]"
          onClick={() => setCommandOpen(false)}
        >
          <div
            role="dialog"
            aria-label="Workstation Command Palette"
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
                onChange={(e) => setCommandQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setCommandOpen(false);
                  if (e.key === 'Enter' && visibleCommands[0]) {
                    visibleCommands[0].run();
                    setCommandOpen(false);
                    setCommandQuery('');
                  }
                }}
                className="flex-1 bg-transparent text-xs text-[var(--stator-fg)] outline-none select-text"
              />
              <Kbd>Esc</Kbd>
            </div>
            <div className="max-h-[300px] overflow-y-auto py-1">
              {visibleCommands.map((cmd) => (
                <button
                  key={cmd.label}
                  type="button"
                  onClick={() => {
                    cmd.run();
                    setCommandOpen(false);
                    setCommandQuery('');
                  }}
                  className="w-full text-left px-3 py-2 text-xs text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer flex items-center justify-between"
                >
                  <span>{cmd.label}</span>
                  <Check className="w-3 h-3 opacity-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Manual Software Update Dialog */}
      {updaterOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
          onClick={() => {
            if (updateState !== 'downloading') setUpdaterOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-label="Software Updates"
            onClick={(e) => e.stopPropagation()}
            className="w-[420px] max-w-[92vw] border border-[var(--stator-border-strong)] bg-[var(--stator-surface)] stator-modal-sheet p-4 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-[var(--stator-border)] pb-2">
              <div>
                <h2 className="text-xs font-semibold text-[var(--stator-fg)]">Software Updates</h2>
                <p className="font-mono text-[10px] text-[var(--stator-fg-subtle)] mt-0.5 tabular-nums">
                  Current version: v{diagnostics?.appVersion ?? '2.1.1'}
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

            <div className="text-xs text-[var(--stator-fg-muted)] space-y-2">
              {updateState === 'idle' && (
                <p>Updates are manual only. Stator never checks in the background.</p>
              )}
              {updateState === 'checking' && (
                <p className="font-mono text-[11px]">Checking signed release feed...</p>
              )}
              {updateState === 'up-to-date' && (
                <p className="text-[var(--stator-success)] font-medium">
                  Up to date (v{diagnostics?.appVersion ?? '2.1.1'}).
                </p>
              )}
              {updateState === 'available' && updateInfo && (
                <div className="space-y-2">
                  <p className="text-[var(--stator-fg)] font-medium">
                    Update available: v{updateInfo.version}
                  </p>
                  {updateInfo.body && (
                    <pre className="max-h-36 overflow-auto border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-2 font-mono text-[10px] whitespace-pre-wrap text-[var(--stator-fg-muted)]">
                      {updateInfo.body}
                    </pre>
                  )}
                </div>
              )}
              {updateState === 'downloading' && (
                <div className="space-y-1.5">
                  <div className="flex justify-between font-mono text-[10px] tabular-nums">
                    <span>
                      {updateProgress?.phase === 'installing'
                        ? 'Installing verified update...'
                        : 'Downloading signed update...'}
                    </span>
                    <span>
                      {updateProgress?.percent !== null && updateProgress?.percent !== undefined
                        ? `${Math.round(updateProgress.percent)}%`
                        : formatBytesCompact(updateProgress?.downloadedBytes ?? 0)}
                    </span>
                  </div>
                  <div className="h-1.5 bg-[var(--stator-surface-2)] overflow-hidden">
                    <div
                      className="h-full bg-[var(--stator-fg)] transition-[width] duration-150"
                      style={{ width: `${clamp(updateProgress?.percent ?? 15, 0, 100)}%` }}
                    />
                  </div>
                </div>
              )}
              {updateState === 'error' && updateError && (
                <div className="border border-[var(--stator-danger)]/35 bg-[var(--stator-danger-soft)] p-2 font-mono text-[10px] text-[var(--stator-danger)] break-words">
                  {updateError}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--stator-border)]">
              <button
                type="button"
                disabled={updateState === 'checking' || updateState === 'downloading'}
                onClick={() => void handleCheckUpdates()}
                className="border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-2.5 py-1 text-xs text-[var(--stator-fg)] rounded-sm cursor-pointer hover:bg-[var(--stator-surface-2)] disabled:opacity-50"
              >
                Check for Updates
              </button>
              {updateState === 'available' && (
                <button
                  type="button"
                  onClick={() => void handleInstallUpdate()}
                  className="border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-2.5 py-1 text-xs font-medium rounded-sm cursor-pointer hover:opacity-90"
                >
                  Install &amp; Restart
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Transient Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-9 right-4 z-40 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] stator-surface-floating px-3 py-1.5 text-xs text-[var(--stator-fg)]"
        >
          {toast}
        </div>
      )}
    </div>
  );
};

export default DesktopWorkstation;
