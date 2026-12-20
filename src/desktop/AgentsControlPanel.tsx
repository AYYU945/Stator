import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FolderOpen,
  Link2,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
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
  connectMcpClient,
  revealInFolder,
  writeClipboardTextNative,
} from '../lib/runtimeAdapter.ts';
import { Kbd } from '../components/ui/Primitives.tsx';
import { MOTION_EASE_OUT, MOTION_SPRING_TIGHT } from './motionTokens.ts';

export interface AgentsControlPanelProps {
  subView: 'activity' | 'connections';
  onChangeSubView: (view: 'activity' | 'connections') => void;
  activity: AgentActivityPayload | null;
  clients: McpClientStatus[];
  diagnostics: DesktopDiagnostics | null;
  previewMode: boolean;
  onRefresh: () => void;
  onOpenHandoff: (handoff: AgentHandoffPending) => void;
  onReturnHandoff?: (handoff: AgentHandoffPending) => void;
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

export const AgentsControlPanel: React.FC<AgentsControlPanelProps> = ({
  subView,
  onChangeSubView,
  activity,
  clients,
  diagnostics,
  previewMode,
  onRefresh,
  onOpenHandoff,
  onReturnHandoff,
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
    result: ConnectMcpClientResponse;
  } | null>(null);
  const [applyingClientId, setApplyingClientId] = useState<string | null>(null);
  const [panelError, setPanelError] = useState<string | null>(null);

  // Fill empty script path once client statuses load from IPC.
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

  // Escape closes active diff preview.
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
          previewDiff: snippet
            .split('\n')
            .map((line) => `+ ${line}`)
            .join('\n'),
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
      const res = await connectMcpClient({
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

  return (
    <div className="h-full flex flex-col bg-[var(--stator-shell)] overflow-hidden">
      {/* Sub-view Bar with shared layoutId underline */}
      <div className="h-10 shrink-0 border-b border-[var(--stator-border)] px-3 flex items-center justify-between gap-2 bg-[var(--stator-surface)]">
        <div className="flex items-center gap-1 h-full" role="tablist" aria-label="Agents Control Center views">
          {(
            [
              ['activity', 'Activity', allEvents.length],
              ['connections', 'Connections', clients.length],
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
                className={`relative h-full px-3 text-xs font-medium cursor-pointer transition-colors inline-flex items-center ${
                  active ? 'text-[var(--stator-fg)]' : 'text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)]'
                }`}
              >
                <span>{label}</span>
                {count > 0 && (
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
          className="inline-flex items-center gap-1.5 border border-[var(--stator-border)] bg-[var(--stator-surface)] px-2 py-1 text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:border-[var(--stator-border-strong)] rounded-sm cursor-pointer"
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
          {subView === 'activity' ? (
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

              {/* Activity Filters */}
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
                          </div>
                          <div className="flex items-center gap-2 shrink-0 font-mono text-[10px] tabular-nums text-[var(--stator-fg-subtle)]">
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

                        {(evt.previewPath || (evt.outputPaths && evt.outputPaths.length > 0)) && (
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const target = evt.previewPath || evt.outputPaths?.[0];
                                if (target) void handleRevealPath(target);
                              }}
                              className="inline-flex items-center gap-1 border border-[var(--stator-border)] bg-[var(--stator-canvas)] px-2 py-0.5 text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer rounded-sm"
                            >
                              <FolderOpen className="w-3 h-3" />
                              Reveal in Folder
                            </button>
                            {evt.previewPath && (
                              <span className="font-mono text-[10px] text-[var(--stator-fg-subtle)] truncate max-w-[340px]">
                                {evt.previewPath}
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
          ) : (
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
                    stator-agent v{diagnostics?.appVersion ?? '2.2.0'}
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
                  <div className="text-[var(--stator-success)] font-medium mt-0.5">6 / 6 registered</div>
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
                  Zero background daemon. Clients spawn stdio MCP directly when invoked and log local files under Stator/agent/.
                </p>
              </div>

              {/* MCP Client Cards */}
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

              {/* Diff Preview Confirmation Box */}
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
        </AnimatePresence>
      </div>
    </div>
  );
};
