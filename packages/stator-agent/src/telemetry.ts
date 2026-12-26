import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface AgentSessionRecord {
  pid: number;
  clientName: string;
  clientVersion: string | null;
  workspaceDir: string | null;
  startedAt: string;
  updatedAt: string;
  activeTool: string | null;
}

export interface AgentTelemetryEvent {
  id: string;
  timestamp: string;
  pid: number;
  clientName: string;
  tool: string;
  status: 'started' | 'completed' | 'failed';
  durationMs: number;
  workspaceDir: string | null;
  inputPaths: string[];
  outputPaths: string[];
  previewPath: string | null;
  metrics: Record<string, unknown> | null;
  args: Record<string, unknown> | null;
  bytesBefore?: number | null;
  bytesAfter?: number | null;
  policyBlocked?: string | null;
  error?: string;
}

const MAX_EVENTS = 500;

let currentSession: AgentSessionRecord | null = null;
let cleanupRegistered = false;

/** Resolves the platform-standard local Stator agent state directory (zero network/daemon). */
export function resolveAgentStateDir(): string {
  const envOverride = process.env.STATOR_AGENT_STATE_DIR?.trim();
  if (envOverride) return envOverride;

  if (process.platform === 'win32') {
    const localAppData = process.env.LOCALAPPDATA?.trim();
    if (localAppData) return path.join(localAppData, 'Stator', 'agent');
    return path.join(os.homedir(), 'AppData', 'Local', 'Stator', 'agent');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'Stator', 'agent');
  }
  const xdg = process.env.XDG_DATA_HOME?.trim();
  return path.join(xdg || path.join(os.homedir(), '.local', 'share'), 'stator', 'agent');
}

function getSessionFilePath(pid = process.pid): string {
  return path.join(resolveAgentStateDir(), 'sessions', `${pid}.json`);
}

function getEventsFilePath(): string {
  return path.join(resolveAgentStateDir(), 'events.jsonl');
}

function writeSessionFile(record: AgentSessionRecord): void {
  const sessionsDir = path.join(resolveAgentStateDir(), 'sessions');
  fs.mkdirSync(sessionsDir, { recursive: true });
  const target = getSessionFilePath(record.pid);
  const tmp = `${target}.${record.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(record), 'utf8');
  fs.renameSync(tmp, target);
}

function registerExitCleanup(): void {
  if (cleanupRegistered) return;
  cleanupRegistered = true;
  const onExit = () => endSessionHeartbeat();
  process.once('exit', onExit);
  process.once('SIGINT', () => {
    onExit();
    process.exit(130);
  });
  process.once('SIGTERM', () => {
    onExit();
    process.exit(143);
  });
}

/** Starts or refreshes the PID session heartbeat JSON file. Best-effort, never throws. */
export function startSessionHeartbeat(info: {
  clientName: string;
  clientVersion?: string | null;
  workspaceDir?: string | null;
}): void {
  try {
    const now = new Date().toISOString();
    currentSession = {
      pid: process.pid,
      clientName: info.clientName || 'unknown',
      clientVersion: info.clientVersion ?? null,
      workspaceDir: info.workspaceDir ?? process.cwd(),
      startedAt: currentSession?.startedAt ?? now,
      updatedAt: now,
      activeTool: currentSession?.activeTool ?? null,
    };
    writeSessionFile(currentSession);
    registerExitCleanup();
  } catch {
    // Telemetry is strictly best-effort and must never break headless MCP execution.
  }
}

/** Updates the currently executing tool name in the session heartbeat file. */
export function setActiveTool(toolName: string | null): void {
  try {
    if (!currentSession) {
      startSessionHeartbeat({ clientName: 'stator-mcp' });
    }
    if (!currentSession) return;
    currentSession = {
      ...currentSession,
      activeTool: toolName,
      updatedAt: new Date().toISOString(),
    };
    writeSessionFile(currentSession);
  } catch {
    // Best-effort only.
  }
}

/** Removes this process's session heartbeat file cleanly. */
export function endSessionHeartbeat(): void {
  try {
    const target = getSessionFilePath(process.pid);
    if (fs.existsSync(target)) {
      fs.unlinkSync(target);
    }
    currentSession = null;
  } catch {
    // Best-effort only.
  }
}

/** Appends a single JSON line event to events.jsonl, trimming to the newest 500 entries. */
export function appendAgentEvent(event: AgentTelemetryEvent): void {
  try {
    const stateDir = resolveAgentStateDir();
    fs.mkdirSync(stateDir, { recursive: true });
    const eventsPath = getEventsFilePath();
    fs.appendFileSync(eventsPath, `${JSON.stringify(event)}\n`, 'utf8');

    // Keep events.jsonl bounded without rewriting on every single call
    const stat = fs.statSync(eventsPath);
    if (stat.size > 512 * 1024) {
      const lines = fs
        .readFileSync(eventsPath, 'utf8')
        .split(/\r?\n/)
        .filter((l) => l.trim().length > 0);
      if (lines.length > MAX_EVENTS) {
        const trimmed = `${lines.slice(-MAX_EVENTS).join('\n')}\n`;
        const tmp = `${eventsPath}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, trimmed, 'utf8');
        fs.renameSync(tmp, eventsPath);
      }
    }
  } catch {
    // Best-effort only.
  }
}

export function getActiveSessionClientName(): string {
  return currentSession?.clientName ?? 'stator-mcp';
}

export function getActiveSessionWorkspaceDir(): string | null {
  return currentSession?.workspaceDir ?? process.cwd();
}

export function buildEventId(tool: string): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}-${tool}`;
}
