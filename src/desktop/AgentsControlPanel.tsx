import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Columns2,
  Copy,
  FolderOpen,
  Link2,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Terminal,
  Trash2,
  Wrench,
} from 'lucide-react';
import {
  AgentActivityPayload,
  AgentHandoffPending,
  AgentTelemetryEvent,
  ConnectMcpClientResponse,
  DesktopDiagnostics,
  McpClientStatus,
  classifyMcpStatusLabel,
  connectCustomMcpClient,
  connectMcpClient,
  formatBytesCompact,
  pickExportDirectory,
  revealInFolder,
  writeClipboardTextNative,
} from '../lib/runtimeAdapter.ts';
import {
  ALL_MCP_TOOLS,
  CUSTOM_MCP_STARTERS,
  PLAYGROUND_TOOLS,
  evaluatePlaygroundDryRun,
  type AgentPolicy,
  type CustomMcpClientProfile,
  type McpToolName,
} from './agentPolicy.ts';
import { Kbd } from '../components/ui/Primitives.tsx';
import { MOTION_EASE_OUT, MOTION_SPRING_TIGHT } from './motionTokens.ts';

export type AgentsSubView = 'activity' | 'connections' | 'guardrails' | 'playground';

export interface AgentsControlPanelProps {
  subView: AgentsSubView;
  onChangeSubView: (view: AgentsSubView) => void;
  activity: AgentActivityPayload | null;
  clients: McpClientStatus[];
  customClients: CustomMcpClientProfile[];
  onChangeCustomClients: (next: CustomMcpClientProfile[]) => void;
  policy: AgentPolicy;
  onChangePolicy: (next: AgentPolicy) => void;
  diagnostics: DesktopDiagnostics | null;
  previewMode: boolean;
  onRefresh: () => void;
  onOpenHandoff: (handoff: AgentHandoffPending) => void;
  onReturnHandoff?: (handoff: AgentHandoffPending) => void;
  onInspectInStage?: (inputPath: string, outputPath: string) => void;
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

type ActivityStatusFilter = 'all' | 'started' | 'completed' | 'failed';
const MCP_SCRIPT_STORAGE_KEY = 'stator-desktop-mcp-script-path';

function statusToneClasses(status: McpClientStatus['status']): string {
  switch (status) {
    case 'active_now':
      return 'border-[var(--stator-success)]/40 text-[var(--stator-success)] bg-[var(--stator-success-soft)]';
    case 'configured_idle':
      return 'border-[var(--stator-border-strong)] text-[var(--stator-fg)] bg-[var(--stator-surface-2)]';
    case 'path_issue':
      return 'border-[var(--stator-warning)]/40 text-[var(--stator-warning)] bg-[var(--stator-warning-soft)]';
    default:
      return 'border-[var(--stator-border)] text-[var(--stator-fg-muted)] bg-transparent';
  }
}

function eventStatusDot(status: AgentTelemetryEvent['status']): string {
  if (status === 'completed') return 'bg-[var(--stator-success)]';
  if (status === 'failed') return 'bg-[var(--stator-danger)]';
  return 'bg-[var(--stator-fg)] animate-pulse';
}

function renderMetricsSummary(event: AgentTelemetryEvent, onCopyTheme: (css: string) => void) {
  const m = event.metrics;
  if (!m) return null;

  if (event.tool === 'stator_visual_qa') {
    const pass = m.pass === true;
    return (
      <div className="mt-2 border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-2 font-mono text-[11px] tabular-nums">
        <div className="flex items-center justify-between gap-2">
          <span className={pass ? 'text-[var(--stator-success)] font-medium' : 'text-[var(--stator-danger)] font-medium'}>
            {pass ? 'PASS' : 'FAIL'} vision-diff-strip.png
          </span>
          <span className="text-[var(--stator-fg-muted)]">
            PSNR {String(m.psnrDb ?? '--')} dB
          </span>
        </div>
        <div className="mt-1 flex gap-3 text-[var(--stator-fg-subtle)]">
          <span>Changed {String(m.changedPct ?? '--')}%</span>
          <span>Regions {String(m.regionCount ?? 0)}</span>
          {m.mse !== undefined && <span>MSE {String(m.mse)}</span>}
        </div>
      </div>
    );
  }

  if (event.tool === 'stator_video_to_frames') {
    return (
      <div className="mt-2 border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-2 font-mono text-[11px] tabular-nums text-[var(--stator-fg-muted)]">
        <span className="text-[var(--stator-fg)] font-medium">keyframes-sheet.png</span>
        <span className="ml-2">
          {String(m.keptFrameCount ?? 0)} kept / {String(m.totalSampledFrames ?? 0)} sampled ({String(m.sampleFps ?? '--')} fps)
        </span>
      </div>
    );
  }

  if (event.tool === 'stator_extract_tokens') {
    const tokens = Array.isArray(m.tokens)
      ? (m.tokens as Array<{ token?: string; hex?: string; oklchCss?: string }>)
      : [];
    const themeCss = typeof m.tailwindThemeCss === 'string' ? m.tailwindThemeCss : '';
    return (
      <div className="mt-2 border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-2">
        <div className="flex flex-wrap gap-1.5">
          {tokens.map((t, idx) => (
            <div
              key={`${t.token ?? idx}`}
              className="flex items-center gap-1.5 border border-[var(--stator-border)] bg-[var(--stator-surface)] px-1.5 py-0.5 font-mono text-[10px]"
            >
              <span
                className="w-3 h-3 border border-[var(--stator-border-strong)] shrink-0"
                style={{ backgroundColor: t.hex || '#888888' }}
                aria-hidden="true"
              />
              <span className="text-[var(--stator-fg)]">{t.token || t.hex}</span>
            </div>
          ))}
        </div>
        {themeCss && (
          <button
            type="button"
            onClick={() => onCopyTheme(themeCss)}
            className="mt-2 inline-flex items-center gap-1 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-2 py-0.5 text-[11px] text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer rounded-sm"
          >
            <Copy className="w-3 h-3" />
            Copy @theme CSS
          </button>
        )}
      </div>
    );
  }

  if (event.tool === 'stator_ship_web_assets') {
    const telemetry = (m.telemetry && typeof m.telemetry === 'object' ? m.telemetry : {}) as Record<string, unknown>;
    return (
      <div className="mt-2 border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-2 font-mono text-[11px] tabular-nums text-[var(--stator-fg-muted)]">
        <span>Icons: {String(m.iconCount ?? 0)}</span>
        <span className="mx-2 text-[var(--stator-border-control)]">|</span>
        <span>Variants: {String(m.responsiveCount ?? 0)}</span>
        <span className="mx-2 text-[var(--stator-border-control)]">|</span>
        <span className="text-[var(--stator-success)]">
          WebP -{String(telemetry.savedPctWebp ?? '--')}% / AVIF -{String(telemetry.savedPctAvif ?? '--')}%
        </span>
      </div>
    );
  }

  if (event.tool === 'stator_scrub_exif') {
    return (
      <div className="mt-2 border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-2 font-mono text-[11px] tabular-nums flex items-center gap-2 text-[var(--stator-success)]">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
        <span>
          0 residual tags verified ({String(m.scrubbedCount ?? 0)} scrubbed / {String(m.scannedCount ?? 0)} scanned)
        </span>
      </div>
    );
  }

  return null;
}

function deriveInitialMcpPath(clients: McpClientStatus[], previewMode: boolean): string {
  try {
    const saved = window.localStorage.getItem(MCP_SCRIPT_STORAGE_KEY);
    if (saved && saved.trim()) return saved;
  } catch {
    // ignore storage errors
  }
  for (const client of clients) {
    const args = client.configuredEntry?.args;
    if (Array.isArray(args) && typeof args[0] === 'string' && args[0].trim()) {
      return args[0];
    }
  }
  return previewMode ? 'C:/Projects/Stator/packages/stator-agent/dist/mcp.js' : '';
}

function buildCustomSnippet(keyPath: string, scriptPath: string): string {
  const segments = keyPath
    .split('.')
    .map((s) => s.trim())
    .filter(Boolean);
  const entry = {
    command: 'node',
    args: [scriptPath || '<STATOR_REPO>/packages/stator-agent/dist/mcp.js'],
  };
  let node: Record<string, unknown> = { stator: entry };
  for (let i = segments.length - 1; i >= 0; i--) {
    node = { [segments[i]]: node };
  }
  return JSON.stringify(node, null, 2);
}

export const AgentsControlPanel: React.FC<AgentsControlPanelProps> = ({
  subView,
  onChangeSubView,
  activity,
  clients,
  customClients,
  onChangeCustomClients,
  policy,
  onChangePolicy,
  diagnostics,
  previewMode,
  onRefresh,
  onOpenHandoff,
  onReturnHandoff,
  onInspectInStage,
  onToast,
}) => {
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ActivityStatusFilter>('all');
  const [eventQuery, setEventQuery] = useState('');
  const [mcpScriptPath, setMcpScriptPath] = useState(() =>
    deriveInitialMcpPath(clients, previewMode)
  );
  const [diffPreview, setDiffPreview] = useState<{
    clientId: string;
    clientName: string;
    custom?: CustomMcpClientProfile;
    result: ConnectMcpClientResponse;
  } | null>(null);
  const [applyingClientId, setApplyingClientId] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);

  // Custom MCP client editor state
  const [newClientName, setNewClientName] = useState('');
  const [newClientPath, setNewClientPath] = useState('');
  const [newClientKey, setNewClientKey] = useState('mcpServers');

  // Guardrails workspace root input
  const [newRootInput, setNewRootInput] = useState('');

  // Playground state
  const [pgTool, setPgTool] = useState<McpToolName>('stator_trim_crop');
  const [pgArgsText, setPgArgsText] = useState(() =>
    JSON.stringify(PLAYGROUND_TOOLS[1].sampleArgs, null, 2)
  );
  const [pgPreview, setPgPreview] = useState<{
    allowed: boolean;
    reasons: string[];
    resolvedCommand: string;
  } | null>(null);
  const [pgJsonError, setPgJsonError] = useState<string | null>(null);

  useEffect(() => {
    if (mcpScriptPath.trim()) return;
    const derived = deriveInitialMcpPath(clients, previewMode);
    if (derived) setMcpScriptPath(derived);
  }, [clients, mcpScriptPath, previewMode]);

  useEffect(() => {
    try {
      if (mcpScriptPath.trim()) {
        window.localStorage.setItem(MCP_SCRIPT_STORAGE_KEY, mcpScriptPath.trim());
      }
    } catch {
      // ignore storage errors
    }
  }, [mcpScriptPath]);

  useEffect(() => {
    if (!diffPreview) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDiffPreview(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [diffPreview]);

  const runningSessions = (activity?.sessions ?? []).filter((s) => Boolean(s.activeTool));
  const pendingHandoffs = activity?.pendingHandoffs ?? [];
  const allEvents = activity?.events ?? [];

  const filteredEvents = useMemo(() => {
    const q = eventQuery.trim().toLowerCase();
    return allEvents.filter((evt) => {
      if (statusFilter !== 'all' && evt.status !== statusFilter) return false;
      if (!q) return true;
      return (
        evt.tool.toLowerCase().includes(q) ||
        evt.clientName.toLowerCase().includes(q) ||
        (evt.error || '').toLowerCase().includes(q)
      );
    });
  }, [allEvents, eventQuery, statusFilter]);

  const enabledToolCount = ALL_MCP_TOOLS.filter((t) => policy.tools[t] !== false).length;

  const copyText = async (text: string, label: string) => {
    try {
      await writeClipboardTextNative(text);
      onToast(`Copied ${label}`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Could not copy ${label}`;
      setPanelError(msg);
      onToast(msg, 'error');
    }
  };

  const handleRevealPath = async (target: string) => {
    if (previewMode) {
      onToast(`Preview: reveal ${target}`, 'info');
      return;
    }
    try {
      await revealInFolder(target);
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Could not reveal ${target}`;
      setPanelError(msg);
      onToast(msg, 'error');
    }
  };

  const handlePreviewConnect = async (client: McpClientStatus) => {
    setPanelError(null);
    const trimmed = mcpScriptPath.trim();
    if (!trimmed) {
      const msg = 'Enter the path to packages/stator-agent/dist/mcp.js first.';
      setPanelError(msg);
      onToast(msg, 'error');
      return;
    }
    if (previewMode) {
      const snippet = client.manualSnippet.replaceAll(
        '<STATOR_REPO>/packages/stator-agent/dist/mcp.js',
        trimmed
      );
      setDiffPreview({
        clientId: client.id,
        clientName: client.name,
        result: {
          configPath: client.configPath,
          backupPath: null,
          willCreateFile: client.status === 'not_configured',
          status: 'preview',
          previewDiff: snippet.split('\n').map((l) => `+ ${l}`).join('\n'),
        },
      });
      return;
    }
    try {
      setApplyingClientId(client.id);
      const res = await connectMcpClient({
        clientId: client.id,
        mcpScriptPath: trimmed,
        dryRun: true,
      });
      setDiffPreview({ clientId: client.id, clientName: client.name, result: res });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPanelError(msg);
      onToast(msg, 'error');
    } finally {
      setApplyingClientId(null);
    }
  };

  const handlePreviewCustomConnect = async (custom: CustomMcpClientProfile) => {
    setPanelError(null);
    const trimmed = mcpScriptPath.trim();
    if (!trimmed) {
      const msg = 'Enter the path to packages/stator-agent/dist/mcp.js first.';
      setPanelError(msg);
      onToast(msg, 'error');
      return;
    }
    if (previewMode) {
      const snippet = buildCustomSnippet(custom.keyPath, trimmed);
      setDiffPreview({
        clientId: custom.id,
        clientName: custom.name,
        custom,
        result: {
          configPath: custom.configPath,
          backupPath: null,
          willCreateFile: false,
          status: 'preview',
          previewDiff: snippet.split('\n').map((l) => `+ ${l}`).join('\n'),
        },
      });
      return;
    }
    try {
      setApplyingClientId(custom.id);
      const res = await connectCustomMcpClient({
        name: custom.name,
        configPath: custom.configPath,
        keyPath: custom.keyPath,
        mcpScriptPath: trimmed,
        dryRun: true,
      });
      setDiffPreview({ clientId: custom.id, clientName: custom.name, custom, result: res });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPanelError(msg);
      onToast(msg, 'error');
    } finally {
      setApplyingClientId(null);
    }
  };

  const handleApplyConnect = async () => {
    if (!diffPreview) return;
    setPanelError(null);
    if (previewMode) {
      onToast(`Preview: would write ${diffPreview.result.configPath} with .bak backup`, 'info');
      setDiffPreview(null);
      return;
    }
    try {
      setApplyingClientId(diffPreview.clientId);
      const res = diffPreview.custom
        ? await connectCustomMcpClient({
            name: diffPreview.custom.name,
            configPath: diffPreview.custom.configPath,
            keyPath: diffPreview.custom.keyPath,
            mcpScriptPath: mcpScriptPath.trim(),
            dryRun: false,
          })
        : await connectMcpClient({
            clientId: diffPreview.clientId,
            mcpScriptPath: mcpScriptPath.trim(),
            dryRun: false,
          });
      onToast(
        res.backupPath
          ? `Connected ${diffPreview.clientName} (backup saved)`
          : `Connected ${diffPreview.clientName}`,
        'success'
      );
      setDiffPreview(null);
      onRefresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setPanelError(msg);
      onToast(msg, 'error');
    } finally {
      setApplyingClientId(null);
    }
  };

  const handleAddCustomClient = () => {
    const name = newClientName.trim();
    const configPath = newClientPath.trim();
    const keyPath = newClientKey.trim() || 'mcpServers';
    if (!name || !configPath) {
      onToast('Provide client name and JSON config path.', 'error');
      return;
    }
    const created: CustomMcpClientProfile = {
      id: `custom-${Date.now()}`,
      name,
      configPath,
      keyPath,
    };
    onChangeCustomClients([...customClients, created]);
    setNewClientName('');
    setNewClientPath('');
    onToast(`Added custom MCP client: ${name}`, 'success');
  };

  const handleAddAllowedRoot = (rawPath?: string) => {
    const p = (rawPath ?? newRootInput).trim();
    if (!p) return;
    if (policy.allowedRoots.includes(p)) {
      onToast('Workspace root already listed.', 'info');
      return;
    }
    onChangePolicy({ ...policy, allowedRoots: [...policy.allowedRoots, p] });
    setNewRootInput('');
    onToast(`Added allowed root: ${p}`, 'success');
  };

  const handleBrowseAllowedRoot = async () => {
    if (previewMode) {
      handleAddAllowedRoot('C:/Projects/Stator/media');
      return;
    }
    try {
      const dir = await pickExportDirectory('Select Allowed Workspace Root');
      if (dir) handleAddAllowedRoot(dir);
    } catch (err) {
      onToast(err instanceof Error ? err.message : String(err), 'error');
    }
  };

  const handleRunPlaygroundDryRun = () => {
    setPgJsonError(null);
    try {
      const parsed = JSON.parse(pgArgsText || '{}') as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        setPgJsonError('Arguments must be a JSON object.');
        return;
      }
      const res = evaluatePlaygroundDryRun(pgTool, parsed as Record<string, unknown>, policy);
      setPgPreview(res);
    } catch (err) {
      setPgJsonError(err instanceof Error ? err.message : 'Invalid JSON arguments.');
      setPgPreview(null);
    }
  };

  const handleSelectPlaygroundTool = (tool: McpToolName) => {
    setPgTool(tool);
    setPgJsonError(null);
    const tpl = PLAYGROUND_TOOLS.find((t) => t.tool === tool);
    if (tpl) setPgArgsText(JSON.stringify(tpl.sampleArgs, null, 2));
    setPgPreview(null);
  };

  const copyAgentPrompt = () => {
    const prompt = `Call MCP tool \`${pgTool}\` with arguments:\n\`\`\`json\n${pgArgsText.trim() || '{}'}\n\`\`\``;
    void copyText(prompt, 'agent prompt');
  };

  return (
    <div className="h-full flex flex-col bg-[var(--stator-shell)] overflow-hidden">
      {/* Sub-view Bar */}
      <div className="h-10 shrink-0 border-b border-[var(--stator-border)] px-3 flex items-center justify-between gap-2 bg-[var(--stator-surface)] overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 h-full shrink-0" role="tablist" aria-label="Agents Control Center views">
          {(
            [
              ['activity', 'Activity', allEvents.length],
              ['connections', 'Connections', clients.length + customClients.length],
              ['guardrails', 'Guardrails', enabledToolCount],
              ['playground', 'Playground', null],
            ] as const
          ).map(([id, label, count]) => {
            const active = subView === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onChangeSubView(id)}
                className={`relative h-full px-3 text-xs font-medium cursor-pointer transition-colors inline-flex items-center whitespace-nowrap ${
                  active ? 'text-[var(--stator-fg)]' : 'text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                }`}
              >
                <span>{label}</span>
                {count !== null && (
                  <span className="ml-1.5 font-mono text-[10px] tabular-nums text-[var(--stator-fg-subtle)]">
                    {count}
                  </span>
                )}
                {active && (
                  <motion.span
                    layoutId="agents-subview-underline"
                    transition={MOTION_SPRING_TIGHT}
                    className="absolute bottom-0 left-0 right-0 h-[2px] bg-[var(--stator-fg)]"
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => {
            setPanelError(null);
            onRefresh();
          }}
          title="Refresh agent state"
          className="inline-flex items-center gap-1.5 border border-[var(--stator-border)] bg-[var(--stator-surface)] px-2 py-1 text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:border-[var(--stator-border-strong)] rounded-sm cursor-pointer shrink-0"
        >
          <RefreshCw className="w-3 h-3" />
          Refresh
        </button>
      </div>

      {/* Inline Error Banner */}
      <AnimatePresence>
        {panelError && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="shrink-0 overflow-hidden"
          >
            <div className="border-b border-[var(--stator-danger)]/35 bg-[var(--stator-danger-soft)] px-4 py-2 flex items-center justify-between gap-2 text-[11px] text-[var(--stator-danger)]">
              <span className="font-mono break-words">{panelError}</span>
              <button
                type="button"
                onClick={() => setPanelError(null)}
                className="border border-[var(--stator-danger)]/40 px-1.5 py-0.5 text-[10px] rounded-sm cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Scrollable Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        <AnimatePresence mode="wait">
          {subView === 'activity' && (
            <motion.div
              key="agents-activity"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
              className="space-y-4"
            >
              {/* Live Running Strip */}
              <div className="border border-[var(--stator-border)] bg-[var(--stator-surface)] shadow-[var(--stator-inner-highlight)] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Activity className="w-3.5 h-3.5 text-[var(--stator-fg)] shrink-0" />
                  <span className="text-xs font-medium text-[var(--stator-fg)] truncate">
                    {runningSessions.length > 0
                      ? `${runningSessions.length} active tool call${runningSessions.length === 1 ? '' : 's'}`
                      : 'No agent tools running right now'}
                  </span>
                </div>
                {runningSessions.length > 0 && (
                  <span className="font-mono text-[11px] tabular-nums text-[var(--stator-fg-muted)] shrink-0">
                    {runningSessions.map((s) => `${s.clientName}: ${s.activeTool}`).join(', ')}
                  </span>
                )}
              </div>

              {/* Filters */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1" role="group" aria-label="Filter agent events">
                  {(['all', 'started', 'completed', 'failed'] as ActivityStatusFilter[]).map((f) => {
                    const active = statusFilter === f;
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setStatusFilter(f)}
                        aria-pressed={active}
                        className={`px-2 py-1 text-[11px] border rounded-sm cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] border-[var(--stator-cta-bg)]'
                            : 'bg-[var(--stator-surface)] text-[var(--stator-fg-muted)] border-[var(--stator-border)] hover:text-[var(--stator-fg)]'
                        }`}
                      >
                        {f === 'started' ? 'Running' : f[0].toUpperCase() + f.slice(1)}
                      </button>
                    );
                  })}
                </div>

                <div className="relative flex-1 min-w-[180px] max-w-[260px]">
                  <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-[var(--stator-fg-subtle)] pointer-events-none" />
                  <input
                    type="text"
                    value={eventQuery}
                    onChange={(e) => setEventQuery(e.target.value)}
                    placeholder="Filter tool or client..."
                    aria-label="Filter agent events"
                    className="w-full pl-6 pr-2 py-1 border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] text-[11px] text-[var(--stator-fg)] rounded-sm"
                  />
                </div>
              </div>

              {/* Needs Review Handoff Banner */}
              {pendingHandoffs.map((hf) => (
                <div
                  key={hf.id}
                  className="border border-[var(--stator-border-control)] bg-[var(--stator-surface)] shadow-[var(--stator-inner-highlight)] p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="inline-block w-1.5 h-1.5 bg-[var(--stator-warning)]" />
                      <span className="text-xs font-semibold text-[var(--stator-fg)]">
                        Needs Review ({hf.mode})
                      </span>
                      <span className="font-mono text-[10px] text-[var(--stator-fg-subtle)]">{hf.id}</span>
                    </div>
                    <p className="mt-1 text-xs text-[var(--stator-fg-muted)]">{hf.instruction}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-[var(--stator-fg-subtle)] truncate">
                      {hf.imagePath}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenHandoff(hf)}
                      className="border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-2.5 py-1 text-xs font-medium rounded-sm cursor-pointer hover:opacity-90"
                    >
                      Open in Edit
                    </button>
                    {onReturnHandoff && (
                      <button
                        type="button"
                        onClick={() => onReturnHandoff(hf)}
                        className="inline-flex items-center gap-1.5 border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-2.5 py-1 text-xs text-[var(--stator-fg)] rounded-sm cursor-pointer hover:bg-[var(--stator-surface-2)]"
                      >
                        Return to Agent
                        <Kbd>Ctrl+Enter</Kbd>
                      </button>
                    )}
                  </div>
                </div>
              ))}

              {/* Event Feed */}
              {filteredEvents.length === 0 ? (
                <div className="border border-dashed border-[var(--stator-border-strong)] p-6 text-center">
                  <Terminal className="w-5 h-5 mx-auto text-[var(--stator-fg-subtle)]" />
                  <p className="mt-2 text-xs text-[var(--stator-fg-muted)]">
                    {allEvents.length === 0 ? (
                      <>
                        No local agent events recorded yet. Events appear automatically from{' '}
                        <span className="font-mono">{activity?.stateDir ?? 'Stator/agent/events.jsonl'}</span>.
                      </>
                    ) : (
                      'No events match the current filter.'
                    )}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {filteredEvents.map((evt) => {
                    const isExpanded = expandedEventId === evt.id;
                    const srcPath = evt.inputPaths?.[0] ?? null;
                    const outPath = evt.previewPath || evt.outputPaths?.[0] || null;
                    const canInspectInStage = Boolean(
                      evt.status === 'completed' && srcPath && outPath && onInspectInStage
                    );
                    const extEvt = evt as AgentTelemetryEvent & {
                      bytesBefore?: number | null;
                      bytesAfter?: number | null;
                      policyBlocked?: string | null;
                    };
                    return (
                      <div
                        key={`${evt.id}-${evt.status}-${evt.timestamp}`}
                        className="border border-[var(--stator-border)] bg-[var(--stator-surface)] shadow-[var(--stator-inner-highlight)] p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex items-center gap-2">
                            <span className={`w-2 h-2 shrink-0 ${eventStatusDot(evt.status)}`} />
                            <span className="font-mono text-xs font-medium text-[var(--stator-fg)] truncate">
                              {evt.tool}
                            </span>
                            <span className="border border-[var(--stator-border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--stator-fg-muted)] shrink-0">
                              {evt.clientName}
                            </span>
                            {extEvt.policyBlocked && (
                              <span className="border border-[var(--stator-warning)]/50 bg-[var(--stator-warning-soft)] text-[var(--stator-warning)] px-1.5 py-0.5 font-mono text-[10px] shrink-0">
                                Policy Blocked
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0 font-mono text-[10px] tabular-nums text-[var(--stator-fg-subtle)]">
                            {typeof extEvt.bytesBefore === 'number' && typeof extEvt.bytesAfter === 'number' && (
                              <span>
                                {formatBytesCompact(extEvt.bytesBefore)} &rarr; {formatBytesCompact(extEvt.bytesAfter)}
                              </span>
                            )}
                            <span>{evt.status === 'started' ? 'running' : `${evt.durationMs} ms`}</span>
                            <button
                              type="button"
                              onClick={() => setExpandedEventId(isExpanded ? null : evt.id)}
                              className="inline-flex items-center gap-0.5 border border-[var(--stator-border)] px-1.5 py-0.5 text-[10px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer rounded-sm"
                              aria-expanded={isExpanded}
                            >
                              {isExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
                              JSON
                            </button>
                          </div>
                        </div>

                        {evt.error && (
                          <div className="mt-2 border border-[var(--stator-danger)]/35 bg-[var(--stator-danger-soft)] px-2 py-1 font-mono text-[11px] text-[var(--stator-danger)]">
                            {evt.error}
                          </div>
                        )}

                        {renderMetricsSummary(evt, (css) => void copyText(css, '@theme CSS'))}

                        {(outPath || canInspectInStage) && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {canInspectInStage && srcPath && outPath && (
                              <button
                                type="button"
                                onClick={() => onInspectInStage?.(srcPath, outPath)}
                                className="inline-flex items-center gap-1 border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-2 py-0.5 text-[11px] font-medium cursor-pointer hover:opacity-90"
                              >
                                <Columns2 className="w-3 h-3" />
                                Inspect in Stage
                              </button>
                            )}
                            {outPath && (
                              <button
                                type="button"
                                onClick={() => void handleRevealPath(outPath)}
                                className="inline-flex items-center gap-1 border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-2 py-0.5 text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer rounded-sm"
                              >
                                <FolderOpen className="w-3 h-3" />
                                Reveal in Folder
                              </button>
                            )}
                            {outPath && (
                              <span className="font-mono text-[10px] text-[var(--stator-fg-subtle)] truncate max-w-[300px]">
                                {outPath}
                              </span>
                            )}
                          </div>
                        )}

                        <AnimatePresence initial={false}>
                          {isExpanded && (
                            <motion.pre
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                              transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
                              className="mt-2 max-h-48 overflow-auto border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-2 font-mono text-[10px] text-[var(--stator-fg-muted)] select-text"
                            >
                              {JSON.stringify(
                                {
                                  args: evt.args,
                                  metrics: evt.metrics,
                                  inputPaths: evt.inputPaths,
                                  outputPaths: evt.outputPaths,
                                  policyBlocked: extEvt.policyBlocked ?? undefined,
                                },
                                null,
                                2
                              )}
                            </motion.pre>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              )}
            </motion.div>
          )}

          {subView === 'connections' && (
            <motion.div
              key="agents-connections"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
              className="space-y-4"
            >
              {/* Engine Health Strip */}
              <div className="border border-[var(--stator-border)] bg-[var(--stator-surface)] shadow-[var(--stator-inner-highlight)] p-3 grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-[11px] tabular-nums">
                <div>
                  <div className="text-[10px] text-[var(--stator-fg-subtle)]">Node / Agent</div>
                  <div className="text-[var(--stator-fg)] font-medium mt-0.5">
                    stator-agent v{diagnostics?.appVersion ?? '2.2.5'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--stator-fg-subtle)]">FFmpeg</div>
                  <div className="text-[var(--stator-fg)] font-medium mt-0.5">
                    {diagnostics?.nativeFfmpegAvailable ? 'Native Ready' : 'Missing'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--stator-fg-subtle)]">Encoder</div>
                  <div className="text-[var(--stator-fg)] font-medium mt-0.5">
                    {diagnostics?.recommendedEncoder ?? 'libx264'}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-[var(--stator-fg-subtle)]">MCP Tools</div>
                  <div className="text-[var(--stator-success)] font-medium mt-0.5">
                    {enabledToolCount} / {ALL_MCP_TOOLS.length} enabled
                  </div>
                </div>
              </div>

              {/* Target mcp.js path */}
              <div className="border border-[var(--stator-border)] bg-[var(--stator-surface)] shadow-[var(--stator-inner-highlight)] p-3">
                <label
                  htmlFor="stator-mcp-script-path"
                  className="block text-[11px] font-medium text-[var(--stator-fg)]"
                >
                  Local stator-mcp Script Path
                </label>
                <input
                  id="stator-mcp-script-path"
                  type="text"
                  value={mcpScriptPath}
                  placeholder="/path/to/Stator/packages/stator-agent/dist/mcp.js"
                  onChange={(e) => setMcpScriptPath(e.target.value)}
                  className="mt-1.5 w-full border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-2.5 py-1.5 font-mono text-xs text-[var(--stator-fg)] rounded-sm"
                />
                <p className="mt-1 text-[11px] text-[var(--stator-fg-subtle)]">
                  Zero background daemon. Clients spawn stdio MCP directly and read shared local presets.json and agent-policy.json.
                </p>
              </div>

              {/* Built-in MCP Client Cards */}
              <div className="space-y-3">
                {clients.map((client) => {
                  const isIssue = client.status === 'path_issue';
                  const actionLabel = isIssue
                    ? 'Repair Path'
                    : client.status === 'not_configured'
                    ? 'Connect Stator'
                    : 'Re-check Path';
                  return (
                    <div
                      key={client.id}
                      className="border border-[var(--stator-border)] bg-[var(--stator-surface)] shadow-[var(--stator-inner-highlight)] p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Link2 className="w-3.5 h-3.5 text-[var(--stator-fg-muted)] shrink-0" />
                          <span className="text-xs font-semibold text-[var(--stator-fg)]">{client.name}</span>
                          <span
                            className={`border px-1.5 py-0.5 font-mono text-[10px] ${statusToneClasses(client.status)}`}
                          >
                            {classifyMcpStatusLabel(client.status)}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void copyText(client.manualCommand, `${client.name} CLI`)}
                            className="inline-flex items-center gap-1 border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-2 py-1 text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] rounded-sm cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            Copy CLI
                          </button>
                          <button
                            type="button"
                            onClick={() => void copyText(client.manualSnippet, `${client.name} config`)}
                            className="inline-flex items-center gap-1 border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-2 py-1 text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] rounded-sm cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            Copy Config
                          </button>
                          <button
                            type="button"
                            disabled={applyingClientId === client.id}
                            onClick={() => void handlePreviewConnect(client)}
                            className="inline-flex items-center gap-1 border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-2.5 py-1 text-[11px] font-medium rounded-sm cursor-pointer hover:opacity-90 disabled:opacity-50"
                          >
                            {isIssue ? <Wrench className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                            {actionLabel}
                          </button>
                        </div>
                      </div>
                      <div className="mt-1.5 font-mono text-[10px] text-[var(--stator-fg-subtle)] truncate">
                        {client.configPath}
                      </div>
                      {client.issueReason && (
                        <div className="mt-2 flex items-center gap-1.5 border border-[var(--stator-warning)]/35 bg-[var(--stator-warning-soft)] px-2 py-1 text-[11px] text-[var(--stator-warning)]">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>{client.issueReason}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Custom MCP Client Profiles */}
              <div className="border border-[var(--stator-border)] bg-[var(--stator-surface)] p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[var(--stator-fg)]">
                    Custom MCP Clients
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {CUSTOM_MCP_STARTERS.map((starter) => (
                      <button
                        key={starter.id}
                        type="button"
                        onClick={() => {
                          setNewClientName(starter.name);
                          setNewClientPath(starter.configPath);
                          setNewClientKey(starter.keyPath);
                        }}
                        className="border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-2 py-0.5 font-mono text-[10px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
                      >
                        + {starter.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    placeholder="Client name"
                    aria-label="Custom MCP client name"
                    value={newClientName}
                    onChange={(e) => setNewClientName(e.target.value)}
                    className="sm:col-span-3 border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-2 py-1 text-[11px]"
                  />
                  <input
                    type="text"
                    placeholder="Config JSON path"
                    aria-label="Custom MCP config JSON path"
                    value={newClientPath}
                    onChange={(e) => setNewClientPath(e.target.value)}
                    className="sm:col-span-5 border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-2 py-1 font-mono text-[10px]"
                  />
                  <input
                    type="text"
                    placeholder="Key path (mcpServers)"
                    aria-label="Custom MCP JSON key path"
                    value={newClientKey}
                    onChange={(e) => setNewClientKey(e.target.value)}
                    className="sm:col-span-2 border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-2 py-1 font-mono text-[10px]"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomClient}
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1 border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-2 py-1 text-[11px] font-medium cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Add
                  </button>
                </div>

                {customClients.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-[var(--stator-border)]">
                    {customClients.map((custom) => (
                      <div
                        key={custom.id}
                        className="border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-2.5 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-[var(--stator-fg)]">{custom.name}</span>
                            <span className="font-mono text-[10px] border border-[var(--stator-border)] px-1 text-[var(--stator-fg-subtle)]">
                              {custom.keyPath}
                            </span>
                          </div>
                          <div className="font-mono text-[10px] text-[var(--stator-fg-subtle)] truncate mt-0.5">
                            {custom.configPath}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void copyText(buildCustomSnippet(custom.keyPath, mcpScriptPath.trim()), `${custom.name} snippet`)
                            }
                            className="inline-flex items-center gap-1 border border-[var(--stator-border)] bg-[var(--stator-surface)] px-2 py-1 text-[10px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            Snippet
                          </button>
                          <button
                            type="button"
                            onClick={() => void handlePreviewCustomConnect(custom)}
                            className="inline-flex items-center gap-1 border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-2 py-1 text-[10px] font-medium cursor-pointer"
                          >
                            Preview Diff
                          </button>
                          <button
                            type="button"
                            aria-label={`Remove custom client ${custom.name}`}
                            onClick={() =>
                              onChangeCustomClients(customClients.filter((c) => c.id !== custom.id))
                            }
                            className="p-1 border border-[var(--stator-border)] text-[var(--stator-fg-subtle)] hover:text-[var(--stator-danger)] cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Diff Preview Box */}
              <AnimatePresence>
                {diffPreview && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
                    className="border border-[var(--stator-border-control)] bg-[var(--stator-surface)] shadow-[var(--stator-shadow-sm),var(--stator-inner-highlight)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--stator-fg)]">
                        Patch Preview: {diffPreview.clientName}
                      </span>
                      <span className="font-mono text-[10px] text-[var(--stator-fg-subtle)]">
                        {diffPreview.result.willCreateFile ? 'Creates new file' : 'Saves timestamped .bak backup first'}
                      </span>
                    </div>
                    <pre className="mt-2 max-h-48 overflow-auto border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-2 font-mono text-[10px] text-[var(--stator-fg-muted)] select-text">
                      {diffPreview.result.previewDiff}
                    </pre>
                    <div className="mt-2 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setDiffPreview(null)}
                        className="border border-[var(--stator-border-control)] bg-[var(--stator-surface)] px-2.5 py-1 text-xs text-[var(--stator-fg)] rounded-sm cursor-pointer hover:bg-[var(--stator-surface-2)]"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={applyingClientId !== null}
                        onClick={() => void handleApplyConnect()}
                        className="border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-2.5 py-1 text-xs font-medium rounded-sm cursor-pointer hover:opacity-90 disabled:opacity-50"
                      >
                        Write Patch with Backup
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {subView === 'guardrails' && (
            <motion.div
              key="agents-guardrails"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
              className="space-y-4"
            >
              {/* Global Defaults */}
              <div className="border border-[var(--stator-border)] bg-[var(--stator-surface)] p-3 space-y-2.5">
                <div className="flex items-center gap-2">
                  <Shield className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
                  <span className="text-xs font-semibold text-[var(--stator-fg)]">Global Agent Defaults</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-2.5 py-2 text-[11px] text-[var(--stator-fg)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={policy.alwaysScrubExif}
                      onChange={(e) => onChangePolicy({ ...policy, alwaysScrubExif: e.target.checked })}
                      className="accent-[var(--stator-fg)]"
                    />
                    Always scrub EXIF on agent outputs
                  </label>
                  <label className="flex items-center gap-2 border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-2.5 py-2 text-[11px] text-[var(--stator-fg)] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={policy.neverOverwriteSource}
                      onChange={(e) => onChangePolicy({ ...policy, neverOverwriteSource: e.target.checked })}
                      className="accent-[var(--stator-fg)]"
                    />
                    Never overwrite original source files
                  </label>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <label htmlFor="agent-max-mb" className="text-[11px] text-[var(--stator-fg-muted)]">
                    Max output file size (MB, optional)
                  </label>
                  <input
                    id="agent-max-mb"
                    type="number"
                    min={1}
                    placeholder="No limit"
                    value={policy.maxOutputMb ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value.trim();
                      const v = raw === '' ? null : Number(raw);
                      onChangePolicy({
                        ...policy,
                        maxOutputMb: v !== null && Number.isFinite(v) && v > 0 ? v : null,
                      });
                    }}
                    className="w-28 border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-2 py-1 font-mono text-[11px] tabular-nums"
                  />
                </div>
              </div>

              {/* Allowed Workspace Roots */}
              <div className="border border-[var(--stator-border)] bg-[var(--stator-surface)] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-[var(--stator-fg)]">Allowed Workspace Roots</div>
                    <p className="text-[10.5px] text-[var(--stator-fg-subtle)]">
                      When non-empty, stator-agent strictly blocks read/write paths outside these canonicalized folders.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleBrowseAllowedRoot()}
                    className="inline-flex items-center gap-1 border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-2 py-1 text-[11px] text-[var(--stator-fg)] cursor-pointer hover:bg-[var(--stator-surface-2)] shrink-0"
                  >
                    <FolderOpen className="w-3 h-3" />
                    Add Folder
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    placeholder="Paste folder path to allow..."
                    aria-label="Workspace root path"
                    value={newRootInput}
                    onChange={(e) => setNewRootInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleAddAllowedRoot();
                    }}
                    className="flex-1 min-w-0 border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-2 py-1 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddAllowedRoot()}
                    className="border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-2.5 py-1 text-[11px] font-medium cursor-pointer"
                  >
                    Add
                  </button>
                </div>

                {policy.allowedRoots.length === 0 ? (
                  <div className="border border-dashed border-[var(--stator-border-strong)] p-3 text-center font-mono text-[10.5px] text-[var(--stator-fg-subtle)]">
                    Unrestricted local paths (add a folder to enable workspace sandboxing).
                  </div>
                ) : (
                  <div className="space-y-1">
                    {policy.allowedRoots.map((root) => (
                      <div
                        key={root}
                        className="flex items-center justify-between gap-2 border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-2.5 py-1.5 font-mono text-[11px]"
                      >
                        <span className="truncate text-[var(--stator-fg)]">{root}</span>
                        <button
                          type="button"
                          aria-label={`Remove root ${root}`}
                          onClick={() =>
                            onChangePolicy({
                              ...policy,
                              allowedRoots: policy.allowedRoots.filter((r) => r !== root),
                            })
                          }
                          className="text-[var(--stator-fg-subtle)] hover:text-[var(--stator-danger)] cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Per-Tool Enable/Disable Matrix */}
              <div className="border border-[var(--stator-border)] bg-[var(--stator-surface)] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[var(--stator-fg)]">MCP Tool Access</span>
                  <span className="font-mono text-[10px] tabular-nums text-[var(--stator-fg-subtle)]">
                    {enabledToolCount} / {ALL_MCP_TOOLS.length} enabled
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {ALL_MCP_TOOLS.map((tool) => {
                    const enabled = policy.tools[tool] !== false;
                    return (
                      <label
                        key={tool}
                        className={`flex items-center justify-between gap-2 border px-2.5 py-1.5 cursor-pointer font-mono text-[11px] ${
                          enabled
                            ? 'border-[var(--stator-border)] bg-[var(--stator-canvas)] text-[var(--stator-fg)]'
                            : 'border-[var(--stator-danger)]/35 bg-[var(--stator-danger-soft)] text-[var(--stator-fg-muted)]'
                        }`}
                      >
                        <span className="truncate">{tool}</span>
                        <input
                          type="checkbox"
                          checked={enabled}
                          onChange={(e) =>
                            onChangePolicy({
                              ...policy,
                              tools: { ...policy.tools, [tool]: e.target.checked },
                            })
                          }
                          className="accent-[var(--stator-fg)] shrink-0"
                        />
                      </label>
                    );
                  })}
                </div>
              </div>
            </motion.div>
          )}

          {subView === 'playground' && (
            <motion.div
              key="agents-playground"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16, ease: MOTION_EASE_OUT }}
              className="space-y-3"
            >
              <div className="border border-[var(--stator-border)] bg-[var(--stator-surface)] p-3 space-y-3">
                <div className="space-y-1">
                  <label htmlFor="pg-tool-select" className="block text-[11px] font-medium text-[var(--stator-fg)]">
                    MCP Tool
                  </label>
                  <select
                    id="pg-tool-select"
                    value={pgTool}
                    onChange={(e) => handleSelectPlaygroundTool(e.target.value as McpToolName)}
                    className="w-full border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-2.5 py-1.5 font-mono text-xs text-[var(--stator-fg)]"
                  >
                    {PLAYGROUND_TOOLS.map((t) => (
                      <option key={t.tool} value={t.tool}>
                        {t.tool}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-[var(--stator-fg-muted)]">
                    {PLAYGROUND_TOOLS.find((t) => t.tool === pgTool)?.description}
                  </p>
                </div>

                <div className="space-y-1">
                  <label htmlFor="pg-args-json" className="block text-[11px] font-medium text-[var(--stator-fg)]">
                    JSON Arguments
                  </label>
                  <textarea
                    id="pg-args-json"
                    rows={8}
                    value={pgArgsText}
                    onChange={(e) => setPgArgsText(e.target.value)}
                    className="w-full border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] p-2.5 font-mono text-[11px] text-[var(--stator-fg)] select-text"
                  />
                </div>

                {pgJsonError && (
                  <div className="border border-[var(--stator-danger)]/40 bg-[var(--stator-danger-soft)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--stator-danger)]">
                    {pgJsonError}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRunPlaygroundDryRun}
                    className="inline-flex items-center gap-1.5 border border-[var(--stator-cta-bg)] bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] px-3 py-1.5 text-xs font-medium cursor-pointer hover:opacity-90"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Preview / Dry Run
                  </button>
                  <button
                    type="button"
                    onClick={copyAgentPrompt}
                    className="inline-flex items-center gap-1.5 border border-[var(--stator-border-control)] bg-[var(--stator-canvas)] px-3 py-1.5 text-xs text-[var(--stator-fg)] cursor-pointer hover:bg-[var(--stator-surface-2)]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    Copy Agent Prompt
                  </button>
                </div>
              </div>

              {pgPreview && (
                <div
                  data-testid="playground-dryrun-output"
                  className="border border-[var(--stator-border-control)] bg-[var(--stator-surface)] p-3 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--stator-fg)]">Dry-Run Result</span>
                    <span
                      className={`border px-1.5 py-0.5 font-mono text-[10px] ${
                        pgPreview.allowed
                          ? 'border-[var(--stator-success)]/45 bg-[var(--stator-success-soft)] text-[var(--stator-success)]'
                          : 'border-[var(--stator-danger)]/45 bg-[var(--stator-danger-soft)] text-[var(--stator-danger)]'
                      }`}
                    >
                      {pgPreview.allowed ? 'ALLOWED BY POLICY' : 'BLOCKED BY POLICY'}
                    </span>
                  </div>

                  {pgPreview.reasons.length > 0 && (
                    <ul className="space-y-1 font-mono text-[10.5px] text-[var(--stator-danger)]">
                      {pgPreview.reasons.map((r) => (
                        <li key={r}>- {r}</li>
                      ))}
                    </ul>
                  )}

                  <div className="space-y-1">
                    <div className="text-[10px] font-mono text-[var(--stator-fg-subtle)]">
                      Resolved Command (no files written)
                    </div>
                    <pre className="overflow-auto border border-[var(--stator-border)] bg-[var(--stator-canvas)] p-2 font-mono text-[10.5px] text-[var(--stator-fg)] whitespace-pre-wrap select-text">
                      {pgPreview.resolvedCommand}
                    </pre>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};
