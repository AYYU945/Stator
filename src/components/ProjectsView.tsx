import React, { useState, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Search,
  Pin,
  PinOff,
  Trash2,
  Copy,
  Download,
  Pencil,
  Upload,
  FolderPlus,
  AlertTriangle,
  History,
  Check,
} from 'lucide-react';
import { ProjectRecord, ProjectType } from '../types/project.ts';
import { formatRelativeTime } from '../types/history.ts';
import { STATOR_TRANSITION, getRowStaggerDelay } from '../lib/motion.ts';
import { playUiSound } from '../lib/uiSound.ts';
import { SegmentedControl } from './ui/Primitives.tsx';
import { ErrorShakeBox } from './ui/MotionPrimitives.tsx';

export interface ProjectsViewProps {
  projects: ProjectRecord[];
  onCreateProject: (type: ProjectType) => void;
  onOpenNewProjectModal?: () => void;
  onOpenProject: (id: string) => void;
  onRenameProject: (id: string, name: string) => void;
  onDuplicateProject: (id: string) => void;
  onTogglePinProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onExportProjectJson: (id: string) => void;
  onImportProjectJson: (file: File) => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  onCreateProject,
  onOpenNewProjectModal,
  onOpenProject,
  onRenameProject,
  onDuplicateProject,
  onTogglePinProject,
  onDeleteProject,
  onExportProjectJson,
  onImportProjectJson,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ProjectType>('all');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameShakeKey, setRenameShakeKey] = useState<number | null>(null);
  const [justRenamedId, setJustRenamedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const commitInlineRename = (projId: string, originalName: string) => {
    const trimmed = draftName.trim();
    if (!trimmed) {
      playUiSound('subtleError');
      setRenameError('Name cannot be empty');
      setRenameShakeKey(Date.now());
      return;
    }
    setRenameError(null);
    setRenamingId(null);
    if (trimmed !== originalName) {
      onRenameProject(projId, trimmed);
      setJustRenamedId(projId);
      window.setTimeout(() => {
        setJustRenamedId((cur) => (cur === projId ? null : cur));
      }, 1400);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      const okType = typeFilter === 'all' || p.type === typeFilter;
      const okQuery =
        !q || p.name.toLowerCase().includes(q) || p.assets.some((a) => a.name.toLowerCase().includes(q));
      return okType && okQuery;
    });
  }, [projects, search, typeFilter]);

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <input
        ref={jsonInputRef}
        type="file"
        accept=".json,.stator.json,application/json"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportProjectJson(f);
          e.target.value = '';
        }}
      />

      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--stator-border)]">
        <div>
          <p className="text-xs font-medium text-[var(--stator-fg-muted)] mb-1">
            Local project library
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--stator-fg)]">
            Saved Projects ({projects.length})
          </h1>
          <p className="text-xs sm:text-sm text-[var(--stator-fg-muted)] mt-1">
            Projects store your non-destructive edits, presets, snapshots, and small source assets locally.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            className="h-9 px-3 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import .stator.json</span>
          </button>
          <button
            type="button"
            onClick={() => (onOpenNewProjectModal ? onOpenNewProjectModal() : onCreateProject('blank'))}
            className="h-9 px-3.5 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>New Project</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-3.5 h-3.5 text-[var(--stator-fg-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by project or filename…"
            aria-label="Filter projects"
            className="w-full h-9 pl-8 pr-3 rounded-lg bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] placeholder:text-[var(--stator-fg-muted)]"
          />
        </div>

        <div className="overflow-x-auto max-w-full">
          <SegmentedControl
            layoutId="stator-projects-type-filter"
            ariaLabel="Filter projects by type"
            size="sm"
            value={typeFilter}
            onChange={setTypeFilter}
            options={(['all', 'video', 'image', 'audio', 'gif', 'batch', 'blank'] as const).map((t) => ({
              value: t,
              label: <span className="capitalize">{t}</span>,
            }))}
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] stator-surface-elevated py-14 px-6 text-center">
          <p className="text-sm font-medium text-[var(--stator-fg)]">No matching local projects</p>
          <p className="text-xs text-[var(--stator-fg-muted)] mt-1">
            Create a project or import a saved `.stator.json` file to populate your workspace.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] stator-surface-elevated divide-y divide-[var(--stator-border)] overflow-hidden">
          <AnimatePresence initial={false}>
            {filtered.map((proj, idx) => {
              const missingCount = proj.assets.filter((a) => !a.hasCachedBlob).length;
              return (
                <motion.div
                  key={proj.id}
                  initial={{ opacity: 0, y: 5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, height: 0, overflow: 'hidden' }}
                  transition={{
                    ...STATOR_TRANSITION.micro,
                    delay: getRowStaggerDelay(idx),
                  }}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[var(--stator-surface-2)]/40 transition-colors"
                >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="w-16 h-11 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] overflow-hidden flex items-center justify-center text-[11px] font-mono text-[var(--stator-fg-muted)] shrink-0">
                    {proj.thumbnailDataUrl ? (
                      <img src={proj.thumbnailDataUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <span>{proj.type}</span>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    {renamingId === proj.id ? (
                      <div className="space-y-1">
                        <ErrorShakeBox shakeKey={renameShakeKey} className="inline-block">
                          <input
                            type="text"
                            value={draftName}
                            aria-invalid={Boolean(renameError)}
                            onChange={(e) => {
                              setDraftName(e.target.value);
                              if (renameError) setRenameError(null);
                            }}
                            onBlur={() => {
                              if (!draftName.trim()) {
                                setRenameError(null);
                                setRenamingId(null);
                                return;
                              }
                              commitInlineRename(proj.id, proj.name);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitInlineRename(proj.id, proj.name);
                              }
                              if (e.key === 'Escape') {
                                setRenameError(null);
                                setRenamingId(null);
                              }
                            }}
                            autoFocus
                            className={`h-7 px-2 rounded bg-[var(--stator-surface-2)] border text-sm font-semibold text-[var(--stator-fg)] ${
                              renameError
                                ? 'border-[var(--stator-danger)]'
                                : 'border-[var(--stator-border-control)]'
                            }`}
                          />
                        </ErrorShakeBox>
                        {renameError && (
                          <p role="alert" className="text-[11px] text-[var(--stator-danger)]">
                            {renameError}
                          </p>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenProject(proj.id)}
                          className="text-sm font-semibold text-[var(--stator-fg)] hover:opacity-80 truncate block cursor-pointer"
                        >
                          {proj.name}
                        </button>
                        <AnimatePresence>
                          {justRenamedId === proj.id && (
                            <motion.span
                              initial={{ opacity: 0, scale: 0.85 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.14 }}
                              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--stator-success)] shrink-0"
                            >
                              <Check className="w-3 h-3" />
                              <span>Saved</span>
                            </motion.span>
                          )}
                        </AnimatePresence>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono text-[var(--stator-fg-subtle)] mt-0.5">
                      <span className="uppercase">{proj.type}</span>
                      <span>·</span>
                      <span>
                        {proj.assets.length} asset{proj.assets.length === 1 ? '' : 's'}
                      </span>
                      <span>·</span>
                      <span>Updated {formatRelativeTime(proj.updatedAt)}</span>
                      {proj.snapshots.length > 0 && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1">
                            <History className="w-3 h-3" />
                            {proj.snapshots.length} snapshot{proj.snapshots.length === 1 ? '' : 's'}
                          </span>
                        </>
                      )}
                      {missingCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-[var(--stator-warning)] inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            {missingCount} reconnect needed
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onOpenProject(proj.id)}
                    className="h-8 px-3 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] text-xs font-medium cursor-pointer transition-all active:scale-[0.98]"
                  >
                    Open Studio
                  </button>
                  <button
                    type="button"
                    onClick={() => onTogglePinProject(proj.id)}
                    aria-label={proj.pinned ? 'Unpin' : 'Pin'}
                    className="h-8 w-8 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border)] flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer transition-all active:scale-[0.95]"
                  >
                    {proj.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftName(proj.name);
                      setRenameError(null);
                      setRenamingId(proj.id);
                    }}
                    aria-label="Rename"
                    className="h-8 w-8 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border)] flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer transition-all active:scale-[0.95]"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateProject(proj.id)}
                    aria-label="Duplicate"
                    className="h-8 w-8 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border)] flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer transition-all active:scale-[0.95]"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onExportProjectJson(proj.id)}
                    aria-label="Export JSON"
                    className="h-8 w-8 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border)] flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer transition-all active:scale-[0.95]"
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  <AnimatePresence mode="wait" initial={false}>
                    {confirmDeleteId === proj.id ? (
                      <motion.div
                        key="confirm"
                        initial={{ opacity: 0, scale: 0.94 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.94 }}
                        transition={STATOR_TRANSITION.micro}
                        className="flex items-center gap-1"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            playUiSound('subtleError');
                            onDeleteProject(proj.id);
                            setConfirmDeleteId(null);
                          }}
                          className="h-8 px-2.5 rounded-lg bg-[#9B2C3E] hover:bg-[#822333] text-white text-xs font-medium cursor-pointer active:scale-[0.98]"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-8 px-2 text-xs text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
                        >
                          Cancel
                        </button>
                      </motion.div>
                    ) : (
                      <motion.button
                        key="trash"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={STATOR_TRANSITION.micro}
                        type="button"
                        onClick={() => {
                          playUiSound('tick');
                          setConfirmDeleteId(proj.id);
                        }}
                        aria-label="Delete project"
                        className="h-8 w-8 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-danger)] transition-colors cursor-pointer active:scale-[0.96]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </motion.button>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
            );
          })}
          </AnimatePresence>
        </div>
      )}
    </div>
  );
};
