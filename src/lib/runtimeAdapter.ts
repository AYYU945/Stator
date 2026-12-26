export const NATIVE_INPUT_PLACEHOLDER = '__STATOR_INPUT__';
export const NATIVE_OUTPUT_PLACEHOLDER = '__STATOR_OUTPUT__';

export interface DesktopDiagnostics {
  platform: string;
  arch: string;
  cpuCores: number;
  appVersion: string;
  nativeFfmpegAvailable: boolean;
  nativeFfmpegPath: string | null;
  nativeFfmpegVersion: string | null;
  hardwareEncoders?: string[];
  recommendedEncoder?: string;
}

export interface BatchWriteResult {
  writtenCount: number;
  writtenPaths: string[];
  totalBytes: number;
}

export interface NativeFfmpegResult {
  outputBytes: number[];
  elapsedMs: number;
  stderrTail: string;
}

export interface FfmpegProgressEvent {
  jobId: string;
  fps: number;
  speed: string;
  outTimeMs: number;
  percent: number | null;
}

export interface NativeFfmpegPathResult {
  outputPath: string;
  outputBytesLen: number;
  elapsedMs: number;
  commandLine: string;
  stderrTail: string;
}

export interface LocalDirectoryEntry {
  path: string;
  name: string;
  ext: string;
  sizeBytes: number;
  modifiedMs: number;
  hasExifHeader: boolean;
}

export interface AgentHandoffPending {
  schema: string;
  id: string;
  imagePath: string;
  workspaceDir: string;
  instruction: string;
  mode: string;
  createdAt: string;
}

export interface AgentHandoffPayload {
  handoffDir: string;
  pending: AgentHandoffPending;
  imageBytes: number[] | null;
}

export interface CompleteHandoffResponse {
  resultPath: string;
  outputPath: string | null;
}

export interface AgentSessionInfo {
  pid: number;
  clientName: string;
  clientVersion?: string | null;
  workspaceDir?: string | null;
  startedAt?: string | null;
  updatedAt?: string | null;
  activeTool?: string | null;
}

export interface AgentTelemetryEvent {
  id: string;
  timestamp: string;
  pid: number;
  clientName: string;
  tool: string;
  status: 'started' | 'completed' | 'failed';
  durationMs: number;
  workspaceDir?: string | null;
  inputPaths?: string[];
  outputPaths?: string[];
  previewPath?: string | null;
  metrics?: Record<string, unknown> | null;
  args?: Record<string, unknown> | null;
  error?: string;
}

export interface AgentActivityPayload {
  stateDir: string;
  sessions: AgentSessionInfo[];
  events: AgentTelemetryEvent[];
  pendingHandoffs: AgentHandoffPending[];
}

export type McpClientStatusId =
  | 'not_configured'
  | 'configured_idle'
  | 'active_now'
  | 'path_issue';

export interface McpClientStatus {
  id: string;
  name: string;
  configPath: string;
  status: McpClientStatusId;
  configuredEntry: Record<string, unknown> | null;
  issueReason: string | null;
  manualCommand: string;
  manualSnippet: string;
}

export interface ConnectMcpClientResponse {
  configPath: string;
  backupPath: string | null;
  previewDiff: string;
  willCreateFile: boolean;
  status: string;
}

export interface MediaProbeInfo {
  path: string;
  width: number;
  height: number;
  codec: string;
  pixFmt: string;
  fps: number;
  durationSec: number;
  bitrateBps: number;
  audioBitrateBps: number;
  hasAudio: boolean;
  sizeBytes: number;
}

export interface ImageTargetSizeResult {
  outputPath: string;
  outputBytesLen: number;
  finalQuality: number;
  iterations: number;
  elapsedMs: number;
  commandLine: string;
}

export interface ConnectCustomMcpClientRequest {
  name: string;
  configPath: string;
  keyPath: string;
  mcpScriptPath: string;
  nodeBinary?: string;
  dryRun: boolean;
}

export type TaskbarProgressStatus = 'none' | 'normal' | 'indeterminate' | 'paused' | 'error';

export interface DesktopWindowControls {
  minimize: () => Promise<void>;
  toggleMaximize: () => Promise<boolean>;
  close: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
  startDragging: () => Promise<void>;
}

/** Safe synchronous runtime probe that never throws in Web/SSR/Node environments. */
export function isDesktopRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    isTauri?: boolean;
    __TAURI_INTERNALS__?: { invoke?: unknown };
  };
  return w.isTauri === true || typeof w.__TAURI_INTERNALS__?.invoke === 'function';
}

/** Strict localhost-only preview gate for Playwright inspection of Desktop Workstation UI. */
export function isDesktopPreviewMode(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location?.hostname;
  if (host !== 'localhost' && host !== '127.0.0.1') return false;
  try {
    return new URLSearchParams(window.location.search).get('statorDesktopPreview') === '1';
  } catch {
    return false;
  }
}

export function shouldLoadDesktopWorkstation(): boolean {
  return isDesktopRuntime() || isDesktopPreviewMode();
}

export function isMacDesktop(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /mac/i.test(navigator.platform || navigator.userAgent || '');
}

export function isWindowsDesktop(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /win/i.test(navigator.platform || navigator.userAgent || '');
}

const DESKTOP_STALE_CACHE_PREFIXES = ['workbox-', 'stator-wasm-binaries-'];

/**
 * Disables Service Workers inside Tauri Desktop and removes any stale SW
 * registrations or Workbox/PWA asset caches without touching user data.
 * On Web Studio (non-Tauri), registers the PWA service worker on window load.
 */
export async function syncServiceWorkerForRuntime(
  isProd = import.meta.env.PROD,
  baseUrl = import.meta.env.BASE_URL || '/'
): Promise<'unregistered' | 'registered' | 'skipped'> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return 'skipped';
  }
  if (isDesktopRuntime()) {
    try {
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.allSettled(registrations.map((reg) => reg.unregister()));
    } catch {
      // Ignore SW cleanup errors in restricted webview contexts
    }
    if (typeof caches !== 'undefined') {
      try {
        const keys = await caches.keys();
        const stale = keys.filter((k) =>
          DESKTOP_STALE_CACHE_PREFIXES.some((prefix) => k.startsWith(prefix))
        );
        await Promise.allSettled(stale.map((k) => caches.delete(k)));
      } catch {
        // Ignore cache storage errors
      }
    }
    return 'unregistered';
  }
  if (!isProd || typeof window === 'undefined') return 'skipped';
  const swUrl = `${baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`}sw.js`;
  const register = () => {
    void navigator.serviceWorker.register(swUrl).catch(() => {});
  };
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, { once: true });
  return 'registered';
}

async function invokeDesktop<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!isDesktopRuntime()) {
    throw new Error('Desktop IPC unavailable in web browser runtime.');
  }
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

let cachedDiagnostics: DesktopDiagnostics | null = null;

export async function getDesktopDiagnostics(forceRefresh = false): Promise<DesktopDiagnostics | null> {
  if (!isDesktopRuntime()) return null;
  if (cachedDiagnostics && !forceRefresh) return cachedDiagnostics;
  try {
    cachedDiagnostics = await invokeDesktop<DesktopDiagnostics>('get_desktop_diagnostics');
    return cachedDiagnostics;
  } catch {
    return null;
  }
}

export async function showDesktopWindow(): Promise<void> {
  if (!isDesktopRuntime()) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().show();
  } catch {
    // Ignore in preview/test environments
  }
}

export function getDesktopWindowControls(): DesktopWindowControls {
  if (!isDesktopRuntime()) {
    return {
      minimize: async () => {},
      toggleMaximize: async () => false,
      close: async () => {},
      isMaximized: async () => false,
      startDragging: async () => {},
    };
  }
  return {
    minimize: async () => {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().minimize();
    },
    toggleMaximize: async () => {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      await win.toggleMaximize();
      return win.isMaximized();
    },
    close: async () => {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().close();
    },
    isMaximized: async () => {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      return getCurrentWindow().isMaximized();
    },
    startDragging: async () => {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().startDragging();
    },
  };
}

export async function pickExportDirectory(title = 'Select Export Folder'): Promise<string | null> {
  if (!isDesktopRuntime()) return null;
  const { open } = await import('@tauri-apps/plugin-dialog');
  const picked = await open({
    directory: true,
    multiple: false,
    title,
  });
  return typeof picked === 'string' && picked.trim() ? picked : null;
}

export async function exportFilesToDirectory(
  directory: string,
  files: Array<{ filename: string; bytes: Uint8Array }>
): Promise<BatchWriteResult> {
  return invokeDesktop<BatchWriteResult>('write_batch_outputs', {
    directory,
    files: files.map((f) => ({
      filename: f.filename,
      bytes: Array.from(f.bytes),
    })),
  });
}

/**
 * Rewrites single-input/single-output FFmpeg args to native placeholders.
 * Returns null if the command references sidecar MEMFS files or unsupported protocols.
 */
export function prepareNativeFfmpegArgs(
  args: string[],
  inputName: string,
  outputName: string
): string[] | null {
  let inputCount = 0;
  const mapped: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === inputName) {
      inputCount++;
      mapped.push(NATIVE_INPUT_PLACEHOLDER);
    } else if (token === outputName) {
      mapped.push(NATIVE_OUTPUT_PLACEHOLDER);
    } else if (
      token === '-i' &&
      i + 1 < args.length &&
      args[i + 1] !== inputName
    ) {
      return null;
    } else {
      mapped.push(token);
    }
  }

  if (inputCount !== 1) return null;
  return mapped;
}

export async function transcodeWithNativeFfmpeg(request: {
  inputBytes: Uint8Array;
  inputExt: string;
  outputExt: string;
  args: string[];
}): Promise<{ outputBytes: Uint8Array; elapsedMs: number; stderrTail: string }> {
  const res = await invokeDesktop<NativeFfmpegResult>('run_native_ffmpeg', {
    request: {
      inputBytes: Array.from(request.inputBytes),
      inputExt: request.inputExt,
      outputExt: request.outputExt,
      args: request.args,
    },
  });
  return {
    outputBytes: new Uint8Array(res.outputBytes),
    elapsedMs: res.elapsedMs,
    stderrTail: res.stderrTail,
  };
}

export async function runNativeFfmpegPath(
  request: {
    jobId: string;
    inputPath: string;
    outputPath: string;
    args: string[];
    durationMs?: number;
  },
  onProgress?: (event: FfmpegProgressEvent) => void
): Promise<NativeFfmpegPathResult> {
  if (!isDesktopRuntime()) {
    throw new Error('Zero-copy native FFmpeg requires Stator Desktop.');
  }
  const { Channel, invoke } = await import('@tauri-apps/api/core');
  const channel = new Channel<FfmpegProgressEvent>();
  if (onProgress) {
    channel.onmessage = onProgress;
  }
  return invoke<NativeFfmpegPathResult>('run_native_ffmpeg_path', {
    request: {
      jobId: request.jobId,
      inputPath: request.inputPath,
      outputPath: request.outputPath,
      args: request.args,
      durationMs: request.durationMs ?? null,
    },
    onProgress: channel,
  });
}

export async function cancelFfmpegJob(jobId: string): Promise<boolean> {
  if (!isDesktopRuntime()) return false;
  return invokeDesktop<boolean>('cancel_ffmpeg_job', { jobId });
}

export async function readLocalDirectory(dirPath: string): Promise<LocalDirectoryEntry[]> {
  if (!isDesktopRuntime()) return [];
  return invokeDesktop<LocalDirectoryEntry[]>('read_local_directory', { dirPath });
}

export async function expandLocalPaths(paths: string[]): Promise<LocalDirectoryEntry[]> {
  if (!isDesktopRuntime()) return [];
  return invokeDesktop<LocalDirectoryEntry[]>('expand_local_paths', { paths });
}

export async function openLocalPath(path: string): Promise<void> {
  if (!isDesktopRuntime()) return;
  await invokeDesktop<void>('open_local_path', { path });
}

export function isSafeHttpsUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('https://') || trimmed.length <= 'https://'.length) return false;
  return !/[\s\u0000-\u001F\u007F]/.test(trimmed);
}

export async function openExternalUrl(url: string): Promise<void> {
  const trimmed = url.trim();
  if (!isSafeHttpsUrl(trimmed)) {
    throw new Error('Only valid https:// URLs can be opened externally.');
  }
  if (isDesktopRuntime()) {
    await invokeDesktop<void>('open_external_url', { url: trimmed });
    return;
  }
  if (typeof window !== 'undefined') {
    window.open(trimmed, '_blank', 'noopener,noreferrer');
  }
}

export async function scrubExifFile(path: string): Promise<LocalDirectoryEntry> {
  return invokeDesktop<LocalDirectoryEntry>('scrub_exif_file', { path });
}

export async function pickMediaFiles(title = 'Select Media Files'): Promise<string[]> {
  if (!isDesktopRuntime()) return [];
  const { open } = await import('@tauri-apps/plugin-dialog');
  const picked = (await open({
    directory: false,
    multiple: true,
    title,
    filters: [
      {
        name: 'Media',
        extensions: [
          'png', 'jpg', 'jpeg', 'webp', 'avif', 'heic', 'heif', 'gif', 'svg', 'bmp', 'tiff', 'tif',
          'mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v',
        ],
      },
    ],
  })) as unknown;
  if (Array.isArray(picked)) return picked.filter((p): p is string => typeof p === 'string' && Boolean(p.trim()));
  if (typeof picked === 'string' && picked.trim()) return [picked];
  return [];
}

export async function revealInFolder(path: string): Promise<void> {
  if (!isDesktopRuntime()) return;
  try {
    await invokeDesktop<void>('reveal_in_folder', { path });
  } catch {
    const { revealItemInDir } = await import('@tauri-apps/plugin-opener');
    await revealItemInDir(path);
  }
}

export async function getConfigDir(): Promise<string | null> {
  if (!isDesktopRuntime()) return null;
  try {
    return await invokeDesktop<string>('get_config_dir');
  } catch {
    return null;
  }
}

export async function readSharedConfig(name: 'presets.json' | 'agent-policy.json'): Promise<string | null> {
  if (!isDesktopRuntime()) return null;
  return invokeDesktop<string | null>('read_shared_config', { name });
}

export async function writeSharedConfig(
  name: 'presets.json' | 'agent-policy.json',
  content: string
): Promise<string | null> {
  if (!isDesktopRuntime()) return null;
  return invokeDesktop<string>('write_shared_config', { name, content });
}

export async function probeMediaFile(path: string): Promise<MediaProbeInfo> {
  return invokeDesktop<MediaProbeInfo>('probe_media_file', { path });
}

export async function copyFileToClipboardNative(path: string): Promise<void> {
  if (!isDesktopRuntime()) {
    throw new Error('Copying local files to OS clipboard requires Stator Desktop.');
  }
  await invokeDesktop<void>('copy_file_to_clipboard', { path });
}

export async function setTaskbarProgress(
  status: TaskbarProgressStatus,
  percent?: number | null
): Promise<void> {
  if (!isDesktopRuntime()) return;
  try {
    await invokeDesktop<void>('set_taskbar_progress', {
      status,
      percent: percent ?? null,
    });
  } catch {
    // Non-fatal on unsupported Linux desktop environments
  }
}

export async function runNativeImageTargetSize(request: {
  inputPath: string;
  outputPath: string;
  targetExt: string;
  targetBytes: number;
  baseArgs: string[];
}): Promise<ImageTargetSizeResult> {
  return invokeDesktop<ImageTargetSizeResult>('run_native_image_target_size', { request });
}

export async function runNativeFfmpegTwoPass(
  request: {
    jobId: string;
    inputPath: string;
    outputPath: string;
    commonArgs: string[];
    videoBitrateKbps: number;
    audioArgs: string[];
    durationMs?: number;
  },
  onProgress?: (event: FfmpegProgressEvent) => void
): Promise<NativeFfmpegPathResult> {
  if (!isDesktopRuntime()) {
    throw new Error('Two-pass native FFmpeg requires Stator Desktop.');
  }
  const { Channel, invoke } = await import('@tauri-apps/api/core');
  const channel = new Channel<FfmpegProgressEvent>();
  if (onProgress) {
    channel.onmessage = onProgress;
  }
  return invoke<NativeFfmpegPathResult>('run_native_ffmpeg_two_pass', {
    request: {
      jobId: request.jobId,
      inputPath: request.inputPath,
      outputPath: request.outputPath,
      commonArgs: request.commonArgs,
      videoBitrateKbps: request.videoBitrateKbps,
      audioArgs: request.audioArgs,
      durationMs: request.durationMs ?? null,
    },
    onProgress: channel,
  });
}

export async function connectCustomMcpClient(
  request: ConnectCustomMcpClientRequest
): Promise<ConnectMcpClientResponse> {
  return invokeDesktop<ConnectMcpClientResponse>('connect_custom_mcp_client', {
    request: {
      name: request.name,
      configPath: request.configPath,
      keyPath: request.keyPath,
      mcpScriptPath: request.mcpScriptPath,
      nodeBinary: request.nodeBinary ?? null,
      dryRun: request.dryRun,
    },
  });
}

export async function getAgentActivity(): Promise<AgentActivityPayload | null> {
  if (!isDesktopRuntime()) return null;
  return invokeDesktop<AgentActivityPayload>('get_agent_activity');
}

export async function subscribeAgentActivity(onChange: () => void): Promise<() => void> {
  if (!isDesktopRuntime()) return () => {};
  try {
    await invokeDesktop<string>('start_agent_watcher');
    const { listen } = await import('@tauri-apps/api/event');
    const unlisten = await listen('stator:agent-activity', () => onChange());
    return unlisten;
  } catch {
    return () => {};
  }
}

export async function detectMcpClients(): Promise<McpClientStatus[]> {
  if (!isDesktopRuntime()) return [];
  return invokeDesktop<McpClientStatus[]>('detect_mcp_clients');
}

export async function connectMcpClient(request: {
  clientId: string;
  mcpScriptPath: string;
  nodeBinary?: string;
  dryRun: boolean;
}): Promise<ConnectMcpClientResponse> {
  return invokeDesktop<ConnectMcpClientResponse>('connect_mcp_client', {
    request: {
      clientId: request.clientId,
      mcpScriptPath: request.mcpScriptPath,
      nodeBinary: request.nodeBinary ?? null,
      dryRun: request.dryRun,
    },
  });
}

export async function readClipboardTextNative(): Promise<string> {
  if (isDesktopRuntime()) {
    const { readText } = await import('@tauri-apps/plugin-clipboard-manager');
    return (await readText()) ?? '';
  }
  return navigator.clipboard?.readText ? navigator.clipboard.readText() : '';
}

export async function writeClipboardTextNative(text: string): Promise<void> {
  if (isDesktopRuntime()) {
    const { writeText } = await import('@tauri-apps/plugin-clipboard-manager');
    await writeText(text);
    return;
  }
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
  }
}

export async function readClipboardImageNative(): Promise<File | null> {
  if (!isDesktopRuntime()) return null;
  try {
    const { readImage } = await import('@tauri-apps/plugin-clipboard-manager');
    const img = await readImage();
    const rgba = await img.rgba();
    const size = await img.size();
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.putImageData(new ImageData(new Uint8ClampedArray(rgba), size.width, size.height), 0, 0);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return null;
    return new File([blob], `clipboard-${Date.now()}.png`, { type: 'image/png' });
  } catch {
    return null;
  }
}

export async function writeClipboardImageNative(blob: Blob): Promise<boolean> {
  if (!isDesktopRuntime()) return false;
  try {
    const bmp = await createImageBitmap(blob);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = bmp.width;
      canvas.height = bmp.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return false;
      ctx.drawImage(bmp, 0, 0);
      const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
      const { writeImage } = await import('@tauri-apps/plugin-clipboard-manager');
      const { Image } = await import('@tauri-apps/api/image');
      const tauriImg = await Image.new(new Uint8Array(data.buffer), bmp.width, bmp.height);
      await writeImage(tauriImg);
      return true;
    } finally {
      bmp.close();
    }
  } catch {
    return false;
  }
}

export async function toLocalAssetUrl(localPath: string): Promise<string | null> {
  if (!isDesktopRuntime()) return null;
  try {
    const { convertFileSrc } = await import('@tauri-apps/api/core');
    return convertFileSrc(localPath);
  } catch {
    return null;
  }
}

export async function openAgentHandoffFile(handoffDir?: string): Promise<AgentHandoffPayload | null> {
  if (!isDesktopRuntime()) return null;
  let dir = handoffDir;
  if (!dir) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const picked = await open({
      directory: true,
      multiple: false,
      title: 'Select .stator/handoff Folder',
    });
    if (typeof picked !== 'string' || !picked.trim()) return null;
    dir = picked;
  }
  return invokeDesktop<AgentHandoffPayload>('read_agent_handoff', { handoffDir: dir });
}

export async function completeAgentHandoff(request: {
  handoffDir: string;
  id: string;
  note: string;
  outputFilename?: string;
  outputBytes?: Uint8Array;
}): Promise<CompleteHandoffResponse> {
  return invokeDesktop<CompleteHandoffResponse>('complete_agent_handoff', {
    request: {
      handoffDir: request.handoffDir,
      id: request.id,
      note: request.note,
      outputFilename: request.outputFilename ?? null,
      outputBytes: request.outputBytes ? Array.from(request.outputBytes) : null,
    },
  });
}

export interface DesktopUpdateCheckResult {
  available: boolean;
  version: string | null;
  currentVersion: string | null;
  body: string | null;
  date: string | null;
}

export interface DesktopUpdateProgress {
  phase: 'started' | 'downloading' | 'installing';
  downloadedBytes: number;
  totalBytes: number | null;
  percent: number | null;
}

interface PendingUpdateHandle {
  downloadAndInstall: (
    onEvent?: (event: {
      event: 'Started' | 'Progress' | 'Finished';
      data?: { contentLength?: number; chunkLength?: number };
    }) => void
  ) => Promise<void>;
  close: () => Promise<void>;
}

let pendingDesktopUpdate: PendingUpdateHandle | null = null;

/** Manual-only signed update check. Never called automatically on startup. */
export async function checkForDesktopUpdate(): Promise<DesktopUpdateCheckResult> {
  if (!isDesktopRuntime()) {
    return {
      available: false,
      version: null,
      currentVersion: null,
      body: null,
      date: null,
    };
  }
  if (pendingDesktopUpdate) {
    await pendingDesktopUpdate.close().catch(() => {});
    pendingDesktopUpdate = null;
  }
  const { check } = await import('@tauri-apps/plugin-updater');
  const update = await check();
  if (!update) {
    return {
      available: false,
      version: null,
      currentVersion: null,
      body: null,
      date: null,
    };
  }
  pendingDesktopUpdate = update as unknown as PendingUpdateHandle;
  return {
    available: true,
    version: update.version,
    currentVersion: update.currentVersion,
    body: update.body ?? null,
    date: update.date ?? null,
  };
}

/** Downloads, verifies signature, installs pending update, and relaunches Stator Desktop. */
export async function installDesktopUpdate(
  onProgress?: (progress: DesktopUpdateProgress) => void
): Promise<boolean> {
  if (!isDesktopRuntime() || !pendingDesktopUpdate) return false;
  const update = pendingDesktopUpdate;
  let downloadedBytes = 0;
  let totalBytes: number | null = null;

  await update.downloadAndInstall((event) => {
    if (event.event === 'Started') {
      totalBytes = event.data?.contentLength ?? null;
      onProgress?.({ phase: 'started', downloadedBytes: 0, totalBytes, percent: 0 });
    } else if (event.event === 'Progress') {
      downloadedBytes += event.data?.chunkLength ?? 0;
      const percent =
        totalBytes && totalBytes > 0
          ? Math.min(100, (downloadedBytes / totalBytes) * 100)
          : null;
      onProgress?.({ phase: 'downloading', downloadedBytes, totalBytes, percent });
    } else if (event.event === 'Finished') {
      onProgress?.({ phase: 'installing', downloadedBytes, totalBytes, percent: 100 });
    }
  });

  pendingDesktopUpdate = null;
  if (!isWindowsDesktop()) {
    const { relaunch } = await import('@tauri-apps/plugin-process');
    await relaunch();
  }
  return true;
}

// ---------------------------------------------------------------------------
// Pure Desktop Workstation Formatters & Helpers
// ---------------------------------------------------------------------------

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatFfmpegEta(percent: number | null, elapsedMs: number): string {
  if (percent === null || percent <= 0.5 || elapsedMs <= 0) return 'ETA --';
  if (percent >= 99.9) return 'ETA 0s';
  const remainingMs = (elapsedMs * (100 - percent)) / percent;
  const secs = Math.max(0, Math.round(remainingMs / 1000));
  if (secs < 60) return `ETA ${secs}s`;
  const mins = Math.floor(secs / 60);
  return `ETA ${mins}m ${secs % 60}s`;
}

export function formatProgressSummary(evt: FfmpegProgressEvent, elapsedMs: number): string {
  const fps = evt.fps > 0 ? `${evt.fps.toFixed(1)} fps` : '-- fps';
  const pct = evt.percent !== null ? `${evt.percent.toFixed(1)}%` : '--%';
  return `${pct} | ${fps} | ${evt.speed || '0x'} | ${formatFfmpegEta(evt.percent, elapsedMs)}`;
}

export function classifyMcpStatusLabel(status: McpClientStatusId): string {
  switch (status) {
    case 'active_now':
      return 'Active Now';
    case 'configured_idle':
      return 'Configured (Idle)';
    case 'path_issue':
      return 'Path Issue';
    default:
      return 'Not Configured';
  }
}

export function buildOutputPathPreview(template: string, inputPath: string, targetExt: string): string {
  const norm = inputPath.replace(/\\/g, '/');
  const slash = norm.lastIndexOf('/');
  const dir = slash >= 0 ? norm.slice(0, slash) : '.';
  const base = slash >= 0 ? norm.slice(slash + 1) : norm;
  const dot = base.lastIndexOf('.');
  const name = dot > 0 ? base.slice(0, dot) : base;
  const ext = targetExt.replace(/^\./, '').toLowerCase() || 'out';
  return template
    .replaceAll('{dir}', dir)
    .replaceAll('{name}', name)
    .replaceAll('{ext}', ext);
}
