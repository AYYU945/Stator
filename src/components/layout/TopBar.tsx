import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Menu,
  ChevronRight,
  Undo2,
  Redo2,
  Command,
  Sun,
  Moon,
  Download,
  Camera,
  Check,
  Pencil,
  Plus,
  History,
  Keyboard,
  RotateCcw,
} from 'lucide-react';
import { ThemeMode } from '../../lib/theme.ts';
import { STATOR_SPRING, STATOR_TRANSITION } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { PWAInstallButton } from '../PWAInstallButton.tsx';
import { AnimatedCheckmark } from '../ui/Primitives.tsx';
import { NumberRoll, useScrollPast } from '../ui/MotionPrimitives.tsx';

export interface EditHistoryStepView {
  id: string;
  label: string;
  timestamp: number;
}

export interface TopBarProps {
  viewTitle: string;
  workspaceTrail?: {
    rootLabel: string;
    sectionLabel: string;
    subLabel?: string;
    onClickRoot?: () => void;
  };
  isStudioView: boolean;
  isHomeView: boolean;
  projectName?: string;
  onRenameProject?: (nextName: string) => void;
  onNavigateHome: () => void;
  saveStatus: 'saved' | 'saving' | 'ephemeral' | 'unsaved';
  canUndo: boolean;
  canRedo: boolean;
  undoLabel?: string;
  redoLabel?: string;
  editHistoryPast?: EditHistoryStepView[];
  editHistoryFuture?: EditHistoryStepView[];
  onUndo: () => void;
  onRedo: () => void;
  onJumpToPastEdit?: (index: number) => void;
  onJumpToFutureEdit?: (index: number) => void;
  onSaveSnapshot?: () => void;
  onOpenCommandPalette: () => void;
  onOpenShortcuts?: () => void;
  onOpenExportCenter: () => void;
  onOpenNewProjectModal: () => void;
  readyCount: number;
  completedCount: number;
  theme: ThemeMode;
  isDark: boolean;
  onThemeChange: (mode: ThemeMode) => void;
  onOpenMobileSidebar: () => void;
}

function formatStepTime(ts: number): string {
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 10) return 'just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const mins = Math.round(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export const TopBar: React.FC<TopBarProps> = ({
  viewTitle,
  workspaceTrail,
  isStudioView,
  isHomeView,
  projectName,
  onRenameProject,
  onNavigateHome,
  saveStatus,
  canUndo,
  canRedo,
  undoLabel,
  redoLabel,
  editHistoryPast = [],
  editHistoryFuture = [],
  onUndo,
  onRedo,
  onJumpToPastEdit,
  onJumpToFutureEdit,
  onSaveSnapshot,
  onOpenCommandPalette,
  onOpenShortcuts,
  onOpenExportCenter,
  onOpenNewProjectModal,
  readyCount,
  completedCount,
  isDark,
  onThemeChange,
  onOpenMobileSidebar,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(projectName || '');
  const [historyOpen, setHistoryOpen] = useState(false);
  const historyWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!historyOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (historyWrapRef.current && !historyWrapRef.current.contains(e.target as Node)) {
        setHistoryOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHistoryOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [historyOpen]);

  const commitRename = () => {
    setEditingName(false);
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== projectName && onRenameProject) {
      onRenameProject(trimmed);
    }
  };

  const toggleLightDark = () => {
    playUiSound('tick');
    onThemeChange(isDark ? 'light' : 'dark');
  };

  const isScrolled = useScrollPast(8);
  const showContextualExport = isStudioView || completedCount > 0 || readyCount > 0;
  const activeCount = completedCount > 0 ? completedCount : readyCount;
  const totalHistorySteps = editHistoryPast.length + editHistoryFuture.length;

  return (
    <motion.header
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={STATOR_TRANSITION.view}
      className={`h-14 w-full border-b border-[var(--stator-border)] px-3.5 sm:px-6 flex items-center justify-between gap-3 sticky top-0 z-20 shrink-0 transition-[background-color,box-shadow,backdrop-filter] duration-200 ${
        isScrolled ? 'stator-navbar-scrolled' : 'bg-[var(--stator-surface)]'
      }`}
    >
      {/* Left: Mobile drawer + Unified Workspace Breadcrumb Trail */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Open navigation sidebar"
          className="lg:hidden w-9 h-9 rounded-lg flex items-center justify-center border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer shrink-0"
        >
          <Menu className="w-4 h-4" />
        </button>

        {isStudioView && projectName ? (
          <nav aria-label="Studio breadcrumb" className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onNavigateHome}
              className="hidden sm:inline text-xs font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] stator-link-underline cursor-pointer shrink-0"
            >
              Studio
            </button>
            <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-[var(--stator-fg-subtle)] shrink-0" />
            <span className="hidden md:inline text-xs font-medium text-[var(--stator-fg-muted)] whitespace-nowrap shrink-0">
              {workspaceTrail?.sectionLabel || viewTitle}
            </span>
            <ChevronRight className="hidden md:inline w-3.5 h-3.5 text-[var(--stator-fg-subtle)] shrink-0" />
            {editingName ? (
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') commitRename();
                    if (e.key === 'Escape') setEditingName(false);
                  }}
                  autoFocus
                  aria-label="Project name"
                  className="h-7 px-2 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-semibold text-[var(--stator-fg)] w-40 sm:w-56 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={commitRename}
                  aria-label="Save name"
                  className="p-1 text-[var(--stator-success)] cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraftName(projectName);
                  setEditingName(true);
                }}
                title="Click to rename active studio session"
                className="group inline-flex items-center gap-1.5 px-1.5 py-1 rounded-md hover:bg-[var(--stator-surface-2)] text-xs sm:text-sm font-semibold text-[var(--stator-fg)] truncate max-w-[180px] sm:max-w-[260px] cursor-pointer"
              >
                <span className="truncate">{projectName}</span>
                <Pencil className="w-3 h-3 text-[var(--stator-fg-muted)] opacity-0 group-hover:opacity-100 shrink-0" />
              </button>
            )}

            <div className="hidden xl:inline-flex items-center whitespace-nowrap shrink-0 text-xs text-[var(--stator-fg-muted)] ml-1">
              <span className="mr-1.5 opacity-60">·</span>
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={saveStatus}
                  initial={{ opacity: 0, y: 2 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -2 }}
                  transition={STATOR_TRANSITION.micro}
                  className="inline-flex items-center gap-1"
                >
                  {saveStatus === 'saved' && (
                    <AnimatedCheckmark className="w-3 h-3 text-[var(--stator-success)]" />
                  )}
                  <span>
                    {saveStatus === 'ephemeral'
                      ? 'Ephemeral'
                      : saveStatus === 'saving'
                      ? 'Saving…'
                      : saveStatus === 'unsaved'
                      ? 'Unsaved edits'
                      : 'Saved'}
                  </span>
                </motion.span>
              </AnimatePresence>
            </div>
          </nav>
        ) : workspaceTrail ? (
          <nav aria-label="Workspace breadcrumb" className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={workspaceTrail.onClickRoot || onNavigateHome}
              className="hidden sm:inline text-xs font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] stator-link-underline cursor-pointer shrink-0"
            >
              {workspaceTrail.rootLabel}
            </button>
            <ChevronRight className="hidden sm:inline w-3.5 h-3.5 text-[var(--stator-fg-subtle)] shrink-0" />
            <span className="text-xs sm:text-sm font-semibold tracking-tight text-[var(--stator-fg)] whitespace-nowrap shrink-0">
              {workspaceTrail.sectionLabel}
            </span>
            {workspaceTrail.subLabel && (
              <>
                <ChevronRight className="w-3.5 h-3.5 text-[var(--stator-fg-subtle)] shrink-0" />
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={workspaceTrail.subLabel}
                    initial={{ opacity: 0, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -3 }}
                    transition={STATOR_TRANSITION.micro}
                    className="text-xs sm:text-sm font-medium text-[var(--stator-fg-muted)] truncate max-w-[180px] sm:max-w-[260px]"
                  >
                    {workspaceTrail.subLabel}
                  </motion.span>
                </AnimatePresence>
              </>
            )}
          </nav>
        ) : (
          <div className="flex items-center gap-2 min-w-0">
            <AnimatePresence mode="wait" initial={false}>
              <motion.h1
                key={viewTitle}
                initial={{ opacity: 0, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -3 }}
                transition={STATOR_TRANSITION.micro}
                className="text-sm font-medium tracking-tight text-[var(--stator-fg)] truncate"
              >
                {viewTitle}
              </motion.h1>
            </AnimatePresence>
          </div>
        )}
      </div>

      {/* Right: Studio Edit Controls + Visual History + Utilities + Contextual Primary Action */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {isStudioView && (
          <div className="hidden sm:flex items-center gap-1 pr-2 border-r border-[var(--stator-border)]">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              title={undoLabel ? `Undo ${undoLabel} (Ctrl/Cmd+Z)` : 'Nothing to undo'}
              aria-label="Undo edit"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              title={redoLabel ? `Redo ${redoLabel} (Ctrl/Cmd+Shift+Z)` : 'Nothing to redo'}
              aria-label="Redo edit"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] disabled:opacity-35 disabled:pointer-events-none cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>

            {/* Visual Edit History Stack Popover */}
            <div ref={historyWrapRef} className="relative">
              <button
                type="button"
                aria-expanded={historyOpen}
                aria-label="Open edit history stack"
                title={
                  totalHistorySteps > 0
                    ? `Edit History (${editHistoryPast.length} applied)`
                    : 'No edits recorded yet'
                }
                onClick={() => {
                  playUiSound('tick');
                  setHistoryOpen((v) => !v);
                }}
                className={`h-8 px-2 rounded-lg text-xs font-mono tabular-nums inline-flex items-center gap-1 transition-colors cursor-pointer ${
                  historyOpen
                    ? 'bg-[var(--stator-surface-2)] text-[var(--stator-fg)]'
                    : 'text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)]'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                {editHistoryPast.length > 0 && (
                  <span className="text-[11px]">{editHistoryPast.length}</span>
                )}
              </button>

              <AnimatePresence>
                {historyOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    transition={STATOR_SPRING.tactile}
                    className="absolute right-0 top-10 z-50 w-72 rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border-strong)] stator-surface-floating overflow-hidden"
                  >
                    <div className="px-3.5 py-2.5 border-b border-[var(--stator-border)] flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--stator-fg)]">
                        Edit History
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                        {editHistoryPast.length} step{editHistoryPast.length === 1 ? '' : 's'}
                      </span>
                    </div>

                    <div className="max-h-64 overflow-y-auto p-1.5 space-y-0.5">
                      {totalHistorySteps === 0 ? (
                        <p className="px-2.5 py-5 text-center text-xs text-[var(--stator-fg-muted)]">
                          Edits you make in the Inspector or Canvas appear here for 1-click rewind.
                        </p>
                      ) : (
                        <>
                          {/* Original Baseline */}
                          <button
                            type="button"
                            onClick={() => {
                              playUiSound('click');
                              onJumpToPastEdit?.(-1);
                              setHistoryOpen(false);
                            }}
                            disabled={editHistoryPast.length === 0}
                            className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:cursor-default ${
                              editHistoryPast.length === 0
                                ? 'bg-[var(--stator-surface-2)] text-[var(--stator-fg)] font-semibold'
                                : 'text-[var(--stator-fg-muted)] hover:bg-[var(--stator-surface-2)] hover:text-[var(--stator-fg)]'
                            }`}
                          >
                            <span className="inline-flex items-center gap-1.5 truncate">
                              <RotateCcw className="w-3 h-3 shrink-0" />
                              <span>Original Baseline</span>
                            </span>
                            {editHistoryPast.length === 0 && (
                              <span className="text-[10px] font-mono">Current</span>
                            )}
                          </button>

                          {/* Applied Past Edits */}
                          {editHistoryPast.map((step, idx) => {
                            const isCurrent = idx === editHistoryPast.length - 1;
                            return (
                              <button
                                key={step.id}
                                type="button"
                                onClick={() => {
                                  if (!isCurrent) {
                                    playUiSound('click');
                                    onJumpToPastEdit?.(idx);
                                    setHistoryOpen(false);
                                  }
                                }}
                                className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                                  isCurrent
                                    ? 'bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] font-medium'
                                    : 'text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer'
                                }`}
                              >
                                <span className="truncate">
                                  {idx + 1}. {step.label}
                                </span>
                                <span
                                  className={`text-[10px] font-mono shrink-0 ${
                                    isCurrent ? 'opacity-80' : 'text-[var(--stator-fg-muted)]'
                                  }`}
                                >
                                  {isCurrent ? 'Current' : formatStepTime(step.timestamp)}
                                </span>
                              </button>
                            );
                          })}

                          {/* Undone Future Edits (Redoable) */}
                          {editHistoryFuture.map((step, idx) => (
                            <button
                              key={step.id}
                              type="button"
                              onClick={() => {
                                playUiSound('click');
                                onJumpToFutureEdit?.(idx);
                                setHistoryOpen(false);
                              }}
                              className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 text-[var(--stator-fg-muted)] opacity-65 hover:opacity-100 hover:bg-[var(--stator-surface-2)] transition-all cursor-pointer"
                            >
                              <span className="truncate line-through decoration-[var(--stator-fg-subtle)]">
                                {step.label}
                              </span>
                              <span className="text-[10px] font-mono shrink-0">Redo</span>
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {onSaveSnapshot && (
              <button
                type="button"
                onClick={() => {
                  playUiSound('click');
                  onSaveSnapshot();
                }}
                title="Save non-destructive project snapshot"
                aria-label="Save project snapshot"
                className="h-8 px-2.5 rounded-lg text-xs font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] inline-flex items-center gap-1.5 transition-colors active:scale-[0.98] cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span className="hidden xl:inline">Snapshot</span>
              </button>
            )}
          </div>
        )}

        <PWAInstallButton />

        {onOpenShortcuts && (
          <button
            type="button"
            onClick={() => {
              playUiSound('tick');
              onOpenShortcuts();
            }}
            title="Keyboard Shortcuts (?)"
            aria-label="Open keyboard shortcuts reference"
            className="hidden sm:inline-flex h-8 w-8 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] stator-surface-elevated text-xs font-mono text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] items-center justify-center transition-all active:scale-[0.98] cursor-pointer"
          >
            <Keyboard className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          type="button"
          onClick={() => {
            playUiSound('tick');
            onOpenCommandPalette();
          }}
          title="Command Palette (Ctrl/Cmd+K)"
          aria-label="Open Command Palette"
          className="h-8 px-2.5 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] stator-surface-elevated text-xs font-mono text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] inline-flex items-center gap-1 transition-all active:scale-[0.98] cursor-pointer"
        >
          <Command className="w-3 h-3" />
          <span className="hidden sm:inline">K</span>
        </button>

        <button
          type="button"
          onClick={toggleLightDark}
          title={isDark ? 'Switch to Soft Ivory (Light)' : 'Switch to Graphite Black (Dark)'}
          aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
          className="h-8 px-2.5 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] stator-surface-elevated text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 transition-all active:scale-[0.98] cursor-pointer overflow-hidden"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={isDark ? 'sun' : 'moon'}
              initial={{ opacity: 0, rotate: -35, scale: 0.75 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={{ opacity: 0, rotate: 35, scale: 0.75 }}
              transition={STATOR_TRANSITION.micro}
              className="inline-flex items-center justify-center"
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </motion.span>
          </AnimatePresence>
          <span className="hidden md:inline">{isDark ? 'Light' : 'Dark'}</span>
        </button>

        {isHomeView && (
          <button
            type="button"
            onClick={() => {
              playUiSound('tick');
              onOpenNewProjectModal();
            }}
            className="lg:hidden h-8 px-3 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] stator-surface-elevated text-xs font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 transition-all active:scale-[0.98]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New</span>
          </button>
        )}

        {showContextualExport && (
          <button
            type="button"
            onClick={() => {
              playUiSound('tick');
              onOpenExportCenter();
            }}
            className="stator-light-sweep h-8 px-3 sm:px-3.5 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] stator-surface-elevated text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-all active:scale-[0.98]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
            {activeCount > 0 && (
              <span className="font-mono tabular-nums text-[11px] opacity-80">
                (<NumberRoll value={activeCount} />)
              </span>
            )}
          </button>
        )}
      </div>
    </motion.header>
  );
};
