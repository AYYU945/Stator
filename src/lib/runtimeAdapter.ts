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

/** Safe synchronous runtime probe that never throws in Web/SSR/Node environments. */
export function isDesktopRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    isTauri?: boolean;
    __TAURI_INTERNALS__?: { invoke?: unknown };
  };
  return w.isTauri === true || typeof w.__TAURI_INTERNALS__?.invoke === 'function';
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

export async function pickExportDirectory(): Promise<string | null> {
  if (!isDesktopRuntime()) return null;
  const { open } = await import('@tauri-apps/plugin-dialog');
  const picked = await open({
    directory: true,
    multiple: false,
    title: 'Select Export Folder',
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
      // Extra sidecar inputs (watermark PNG, SRT subtitles, palette PNG) stay on WASM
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
