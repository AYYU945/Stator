import React, { useState, useMemo, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Video,
  Image as ImageIcon,
  Music,
  Film,
  Layers,
  FilePlus2,
  FolderUp,
  Search,
  Pin,
  PinOff,
  Trash2,
  Copy,
  Download,
  Pencil,
  LayoutGrid,
  List as ListIcon,
  ArrowRight,
  AlertTriangle,
  Plus,
  Upload,
} from 'lucide-react';
import { ProjectRecord, ProjectType } from '../types/project.ts';
import { formatRelativeTime } from '../types/history.ts';
import { DroppedMediaFile, extractFilesFromDataTransfer } from '../utils/folderDrop.ts';
import { STATOR_SPRING, STATOR_TRANSITION, getRowStaggerDelay } from '../lib/motion.ts';
import { playUiSound } from '../lib/uiSound.ts';
import { SegmentedControl } from './ui/Primitives.tsx';
import {
  HeroWordReveal,
  InteractiveCard,
  MagneticCta,
  NumberRoll,
  ScrollReveal,
} from './ui/MotionPrimitives.tsx';
import { UnifiedStudioMode } from '../lib/sharedMediaContext.tsx';
import { UNIFIED_STUDIO_MODES } from './studio/UnifiedStudioBar.tsx';

export interface HomeDashboardProps {
  projects: ProjectRecord[];
  ephemeralMode: boolean;
  recentProjectTypes: ProjectType[];
  onCreateProject: (type: ProjectType) => void;
  onOpenNewProjectModal: () => void;
  onOpenProject: (projectId: string) => void;
  onRenameProject: (projectId: string, name: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onTogglePinProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onExportProjectJson: (projectId: string) => void;
  onImportProjectJson: (file: File) => void;
  onImportMediaFiles: (files: Array<File | DroppedMediaFile>) => void;
  onLoadSamples: () => void;
  onOpenAllProjects: () => void;
  onLaunchUnifiedMode?: (mode: UnifiedStudioMode) => void;
}

const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  video: 'Video',
  image: 'Image',
  audio: 'Audio',
  gif: 'GIF / Animation',
  batch: 'Batch',
  blank: 'Blank',
};

const TEMPLATE_META: Record<ProjectType, { label: string; icon: React.ComponentType<{ className?: string }> }> = {
  video: { label: 'Video Project', icon: Video },
  image: { label: 'Image Project', icon: ImageIcon },
  audio: { label: 'Audio Project', icon: Music },
  gif: { label: 'GIF / Animation', icon: Film },
  batch: { label: 'Batch Conversion', icon: Layers },
  blank: { label: 'Blank Workspace', icon: FilePlus2 },
};

function renderTypeBadgeIcon(type: ProjectType, sizeClass = 'w-5 h-5') {
  switch (type) {
    case 'video':
      return <Video className={sizeClass} strokeWidth={1.6} />;
    case 'image':
      return <ImageIcon className={sizeClass} strokeWidth={1.6} />;
    case 'audio':
      return <Music className={sizeClass} strokeWidth={1.6} />;
    case 'gif':
      return <Film className={sizeClass} strokeWidth={1.6} />;
    case 'batch':
      return <Layers className={sizeClass} strokeWidth={1.6} />;
    default:
      return <FilePlus2 className={sizeClass} strokeWidth={1.6} />;
  }
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  projects,
  ephemeralMode,
  recentProjectTypes,
  onCreateProject,
  onOpenNewProjectModal,
  onOpenProject,
  onRenameProject,
  onDuplicateProject,
  onTogglePinProject,
  onDeleteProject,
  onExportProjectJson,
  onImportProjectJson,
  onImportMediaFiles,
  onLoadSamples,
  onOpenAllProjects,
  onLaunchUnifiedMode,
}) => {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | ProjectType>('all');
  const [sortBy, setSortBy] = useState<'recent' | 'name'>('recent');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);

  const mediaInputRef = useRef<HTMLInputElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  const sortedByRecent = useMemo(() => {
    return [...projects].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  }, [projects]);

  const latestProject = sortedByRecent[0] || null;
  const isReturningUser = projects.length > 0;

  const filteredProjects = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects
      .filter((p) => {
        const matchesType = typeFilter === 'all' || p.type === typeFilter;
        const matchesQuery =
          !q ||
          p.name.toLowerCase().includes(q) ||
          p.assets.some((a) => a.name.toLowerCase().includes(q));
        return matchesType && matchesQuery;
      })
      .sort((a, b) => {
        if (Number(b.pinned) !== Number(a.pinned)) return Number(b.pinned) - Number(a.pinned);
        if (sortBy === 'name') return a.name.localeCompare(b.name);
        return b.lastOpenedAt - a.lastOpenedAt;
      });
  }, [projects, search, typeFilter, sortBy]);

  const commitRename = (projectId: string) => {
    const clean = renameDraft.trim();
    if (clean) onRenameProject(projectId, clean);
    setRenamingId(null);
  };

  const countMissingAssets = (p: ProjectRecord) =>
    p.assets.filter((a) => !a.hasCachedBlob).length;

  const quickTemplates = useMemo(() => {
    const list = recentProjectTypes.length > 0 ? recentProjectTypes : (['video', 'image', 'audio'] as ProjectType[]);
    return list.slice(0, 3);
  }, [recentProjectTypes]);

  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          if (!isDragActive) setIsDragActive(true);
        }
      }}
      onDragLeave={(e) => {
        const rel = e.relatedTarget as Node | null;
        if (rel && e.currentTarget.contains(rel)) return;
        setIsDragActive(false);
      }}
      onDrop={(e) => {
        if (!e.dataTransfer?.types?.includes('Files')) return;
        e.preventDefault();
        setIsDragActive(false);
        void extractFilesFromDataTransfer(e.dataTransfer).then((dropped) => {
          if (dropped.length > 0) {
            playUiSound('click');
            onImportMediaFiles(dropped);
          }
        });
      }}
      className="relative w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-7 sm:py-9"
    >
      {/* Magnetic Full-Dashboard Drop Veil */}
      <AnimatePresence>
        {isDragActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={STATOR_TRANSITION.micro}
            className="fixed inset-0 z-40 pointer-events-none flex items-center justify-center p-6 bg-[var(--stator-bg)]/75 backdrop-blur-[4px]"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: 4 }}
              transition={STATOR_SPRING.editorial}
              className="w-full max-w-lg rounded-2xl bg-[var(--stator-surface)] border-2 border-dashed border-[var(--stator-cta-bg)] stator-modal-sheet px-8 py-12 text-center space-y-3"
            >
              <div className="w-12 h-12 mx-auto rounded-xl bg-[var(--stator-surface-2)] border border-[var(--stator-border)] flex items-center justify-center text-[var(--stator-fg)]">
                <FolderUp className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <p className="text-base font-semibold tracking-tight text-[var(--stator-fg)]">
                Release to open in Stator Studio
              </p>
              <p className="text-xs text-[var(--stator-fg-muted)]">
                Video, audio, images, or entire folders · processed strictly on-device
              </p>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <input
        ref={mediaInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onImportMediaFiles(Array.from(e.target.files));
            e.target.value = '';
          }
        }}
      />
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

      {/* Main Split: Central Studio Dashboard + Condensed Right Creation Rail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
        <div className="lg:col-span-8 xl:col-span-9 space-y-8 min-w-0">
          {/* Calm Editorial Hero Header with WordByWordReveal + Subtle Architectural Grid */}
          <header className="relative space-y-2 pt-1">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-x-6 -top-6 -bottom-4 stator-grid-backdrop opacity-80 -z-10"
            />
            <HeroWordReveal
              as="h2"
              text={isReturningUser ? 'Welcome back.' : 'Create something.'}
              className="text-[30px] sm:text-[36px] font-semibold tracking-[-0.025em] leading-[1.14] text-[var(--stator-fg)] text-balance"
            />
            <motion.p
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...STATOR_TRANSITION.stage, delay: 0.08 }}
              className="text-[14px] sm:text-[15px] text-[var(--stator-fg-muted)] max-w-2xl"
            >
              {isReturningUser
                ? 'Pick up where you left off, or jump into any tool across the unified Studio.'
                : 'Your all-in-one local media studio. Drop video, audio, images, or PDFs anywhere—every byte stays on your device.'}
            </motion.p>
            {ephemeralMode && (
              <p className="text-xs text-[var(--stator-fg-muted)] pt-1">
                Ephemeral session active · Local project persistence is paused.
              </p>
            )}
          </header>

          {!isReturningUser ? (
            /* FIRST-LAUNCH STATE: Tranquil Primary Intake Canvas + All-in-One Studio Launch Grid */
            <div className="space-y-8">
            <motion.section
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ ...STATOR_TRANSITION.view, delay: 0.12 }}
              onDragOver={(e) => {
                e.preventDefault();
                if (!isDragActive) setIsDragActive(true);
              }}
              onDragLeave={(e) => {
                const rel = e.relatedTarget as Node | null;
                if (rel && e.currentTarget.contains(rel)) return;
                setIsDragActive(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragActive(false);
                void extractFilesFromDataTransfer(e.dataTransfer).then((dropped) => {
                  if (dropped.length > 0) onImportMediaFiles(dropped);
                });
              }}
              className={`rounded-2xl border border-dashed stator-surface-elevated transition-all duration-200 px-6 py-14 sm:py-16 text-center flex flex-col items-center justify-center gap-5 ${
                isDragActive
                  ? 'border-[var(--stator-cta-bg)] bg-[var(--stator-surface-2)] scale-[0.995] stator-border-flow-active'
                  : 'border-[var(--stator-border-control)] bg-[var(--stator-surface)]'
              }`}
            >
              <div className="w-12 h-12 rounded-xl bg-[var(--stator-surface-2)] border border-[var(--stator-border)] flex items-center justify-center text-[var(--stator-fg)]">
                <FolderUp className="w-5 h-5" strokeWidth={1.75} />
              </div>

              <div className="space-y-1.5 max-w-md">
                <p className="text-base font-medium text-[var(--stator-fg)]">
                  {isDragActive ? 'Drop files or folders to open Studio' : 'Drop media files, folders, or browse from disk'}
                </p>
                <p className="text-[13px] text-[var(--stator-fg-muted)] leading-relaxed">
                  MP4, MOV, MKV, WAV, MP3, FLAC, PNG, JPEG, WebP, AVIF, HEIC, SVG, or PDF · Paste with ⌘V
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <MagneticCta
                  type="button"
                  onClick={() => {
                    playUiSound('click');
                    mediaInputRef.current?.click();
                  }}
                  className="h-10 px-5 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] stator-surface-elevated text-[13px] font-medium inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Import Media</span>
                </MagneticCta>
                <button
                  type="button"
                  onClick={onOpenNewProjectModal}
                  className="lg:hidden h-10 px-4 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-[13px] font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Project</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onLoadSamples}
                className="text-xs font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] stator-link-underline cursor-pointer"
              >
                Try sample media
              </button>
            </motion.section>

            {onLaunchUnifiedMode && (
              <ScrollReveal variant="fadeUp" delay={0.08} className="space-y-3">
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="text-[16px] font-medium tracking-tight text-[var(--stator-fg)]">
                    All-in-One Studio Workspaces
                  </h3>
                  <span className="text-xs text-[var(--stator-fg-muted)]">
                    Shared media tray stays synced across all 6 modes
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                  {UNIFIED_STUDIO_MODES.map((mode, idx) => {
                    const Icon = mode.icon;
                    return (
                      <motion.div
                        key={mode.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ ...STATOR_TRANSITION.stage, delay: getRowStaggerDelay(idx) }}
                      >
                        <InteractiveCard
                          onClick={() => {
                            playUiSound('click');
                            onLaunchUnifiedMode(mode.id);
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onLaunchUnifiedMode(mode.id);
                            }
                          }}
                          className="group rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex items-start justify-between gap-3 cursor-pointer h-full"
                        >
                          <div className="relative z-10 flex items-start gap-3 min-w-0">
                            <div className="w-9 h-9 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] flex items-center justify-center text-[var(--stator-fg)] shrink-0">
                              <Icon className="w-4 h-4" />
                            </div>
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-[13px] font-semibold text-[var(--stator-fg)] truncate">
                                {mode.label}
                              </p>
                              <p className="text-xs text-[var(--stator-fg-muted)] leading-snug">
                                {mode.hint}
                              </p>
                            </div>
                          </div>
                          <ArrowRight className="relative z-10 w-3.5 h-3.5 text-[var(--stator-fg-muted)] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200 shrink-0 mt-1" />
                        </InteractiveCard>
                      </motion.div>
                    );
                  })}
                </div>
              </ScrollReveal>
            )}
            </div>
          ) : (
            /* RETURNING-USER FLOW */
            <div className="space-y-9">
              {/* Featured Jump Back In Hero Card */}
              {latestProject && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[17px] font-medium tracking-tight text-[var(--stator-fg)]">
                      Jump back in
                    </h3>
                    {projects.length > 1 && (
                      <button
                        type="button"
                        onClick={onOpenAllProjects}
                        className="text-xs font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
                      >
                        View all (<NumberRoll value={projects.length} />)
                      </button>
                    )}
                  </div>

                  <InteractiveCard className="group rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] hover:border-[var(--stator-border-control)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                    <div className="flex items-center gap-4 min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenProject(latestProject.id)}
                        className="w-28 sm:w-36 aspect-[16/10] rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] overflow-hidden flex items-center justify-center text-[var(--stator-fg-muted)] shrink-0 cursor-pointer"
                        aria-label={`Open ${latestProject.name}`}
                      >
                        {latestProject.thumbnailDataUrl ? (
                          <img
                            src={latestProject.thumbnailDataUrl}
                            alt={latestProject.name}
                            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300 ease-out"
                          />
                        ) : (
                          renderTypeBadgeIcon(latestProject.type, 'w-6 h-6')
                        )}
                      </button>

                      <div className="min-w-0 space-y-1">
                        <h4 className="text-base sm:text-lg font-semibold tracking-tight text-[var(--stator-fg)] truncate">
                          {latestProject.name}
                        </h4>
                        <p className="text-[13px] text-[var(--stator-fg-muted)] flex flex-wrap items-center gap-1.5">
                          <span>{PROJECT_TYPE_LABELS[latestProject.type]}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[12px]">
                            {latestProject.assets.length}{' '}
                            {latestProject.assets.length === 1 ? 'asset' : 'assets'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeTime(latestProject.lastOpenedAt)}</span>
                        </p>
                        {countMissingAssets(latestProject) > 0 && (
                          <p className="inline-flex items-center gap-1.5 text-xs text-[var(--stator-warning)]">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>{countMissingAssets(latestProject)} needs reconnect</span>
                          </p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        playUiSound('click');
                        onOpenProject(latestProject.id);
                      }}
                      className="relative z-10 stator-light-sweep h-9 px-4 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] stator-surface-elevated text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-all active:scale-[0.985]"
                    >
                      <span>Continue Editing</span>
                      <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </button>
                  </InteractiveCard>
                </section>
              )}

              {/* Media-First Project Gallery */}
              <section className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h3 className="text-[17px] font-medium tracking-tight text-[var(--stator-fg)]">
                    Your projects
                  </h3>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[var(--stator-fg-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        placeholder="Search projects…"
                        aria-label="Search projects"
                        className="h-8 w-44 pl-8 pr-2.5 rounded-lg bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] placeholder:text-[var(--stator-fg-muted)]"
                      />
                    </div>

                    <select
                      value={typeFilter}
                      onChange={(e) => setTypeFilter(e.target.value as any)}
                      aria-label="Filter by project type"
                      className="h-8 px-2.5 rounded-lg bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
                    >
                      <option value="all">All types</option>
                      <option value="video">Video</option>
                      <option value="image">Image</option>
                      <option value="audio">Audio</option>
                      <option value="gif">GIF</option>
                      <option value="batch">Batch</option>
                      <option value="blank">Blank</option>
                    </select>

                    <select
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as any)}
                      aria-label="Sort projects"
                      className="h-8 px-2.5 rounded-lg bg-[var(--stator-surface)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
                    >
                      <option value="recent">Recent first</option>
                      <option value="name">Name (A–Z)</option>
                    </select>

                    <SegmentedControl
                      layoutId="stator-home-view-mode"
                      ariaLabel="Project gallery layout"
                      size="xs"
                      value={viewMode}
                      onChange={setViewMode}
                      options={[
                        { value: 'grid', label: <LayoutGrid className="w-3.5 h-3.5" />, ariaLabel: 'Grid view', title: 'Grid view' },
                        { value: 'list', label: <ListIcon className="w-3.5 h-3.5" />, ariaLabel: 'List view', title: 'List view' },
                      ]}
                    />
                  </div>
                </div>

                {filteredProjects.length === 0 ? (
                  <div className="rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] stator-surface-elevated p-8 text-center text-sm text-[var(--stator-fg-muted)]">
                    No projects match “{search || typeFilter}”.
                  </div>
                ) : viewMode === 'grid' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                    {filteredProjects.map((proj, idx) => {
                      const missing = countMissingAssets(proj);
                      return (
                        <motion.div
                          key={proj.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            ...STATOR_TRANSITION.stage,
                            delay: getRowStaggerDelay(idx),
                          }}
                          className="group rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] hover:border-[var(--stator-border-control)] stator-card-interactive overflow-hidden flex flex-col"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenProject(proj.id)}
                            className="relative aspect-[16/9] w-full bg-[var(--stator-surface-2)] border-b border-[var(--stator-border)] overflow-hidden flex items-center justify-center text-[var(--stator-fg-muted)] cursor-pointer"
                          >
                            {proj.thumbnailDataUrl ? (
                              <img
                                src={proj.thumbnailDataUrl}
                                alt={proj.name}
                                className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                              />
                            ) : (
                              <div className="flex flex-col items-center gap-1.5">
                                {renderTypeBadgeIcon(proj.type, 'w-6 h-6')}
                                <span className="text-xs text-[var(--stator-fg-muted)]">
                                  {PROJECT_TYPE_LABELS[proj.type]}
                                </span>
                              </div>
                            )}
                            {proj.pinned && (
                              <span
                                title="Pinned project"
                                className="absolute top-2.5 left-2.5 w-6 h-6 rounded-md bg-[var(--stator-surface)]/95 border border-[var(--stator-border)] text-[var(--stator-fg)] flex items-center justify-center"
                              >
                                <Pin className="w-3 h-3" />
                              </span>
                            )}
                            {missing > 0 && (
                              <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-[var(--stator-surface)]/95 border border-[var(--stator-border)] text-[var(--stator-warning)] text-[11px] inline-flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3" />
                                <span>{missing} reconnect</span>
                              </span>
                            )}
                          </button>

                          <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                            <div>
                              {renamingId === proj.id ? (
                                <input
                                  type="text"
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  onBlur={() => commitRename(proj.id)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitRename(proj.id);
                                    if (e.key === 'Escape') setRenamingId(null);
                                  }}
                                  autoFocus
                                  className="w-full h-7 px-2 rounded bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-sm font-medium text-[var(--stator-fg)]"
                                />
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => onOpenProject(proj.id)}
                                  className="text-left text-[15px] font-medium text-[var(--stator-fg)] truncate block w-full cursor-pointer"
                                >
                                  {proj.name}
                                </button>
                              )}
                              <p className="text-xs text-[var(--stator-fg-muted)] mt-0.5">
                                {PROJECT_TYPE_LABELS[proj.type]} ·{' '}
                                <span className="font-mono tabular-nums">{proj.assets.length}</span>{' '}
                                {proj.assets.length === 1 ? 'file' : 'files'} ·{' '}
                                {formatRelativeTime(proj.updatedAt)}
                              </p>
                            </div>

                            <div className="flex items-center justify-between pt-2.5 border-t border-[var(--stator-border)]">
                              <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100 transition-opacity">
                                <button
                                  type="button"
                                  onClick={() => onTogglePinProject(proj.id)}
                                  title={proj.pinned ? 'Unpin' : 'Pin project'}
                                  aria-label={proj.pinned ? 'Unpin project' : 'Pin project'}
                                  className="p-1.5 rounded-md text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
                                >
                                  {proj.pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenameDraft(proj.name);
                                    setRenamingId(proj.id);
                                  }}
                                  title="Rename"
                                  aria-label={`Rename ${proj.name}`}
                                  className="p-1.5 rounded-md text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onDuplicateProject(proj.id)}
                                  title="Duplicate"
                                  aria-label={`Duplicate ${proj.name}`}
                                  className="p-1.5 rounded-md text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onExportProjectJson(proj.id)}
                                  title="Export .stator.json"
                                  aria-label={`Export ${proj.name}`}
                                  className="p-1.5 rounded-md text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                </button>
                              </div>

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
                                      className="px-2 py-1 rounded bg-[var(--stator-danger)] text-white text-[11px] font-medium cursor-pointer active:scale-[0.97]"
                                    >
                                      Delete
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-1.5 py-1 rounded text-[11px] text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] cursor-pointer"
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
                                    title="Delete project"
                                    aria-label={`Delete ${proj.name}`}
                                    className="p-1.5 rounded-md text-[var(--stator-fg-muted)] hover:text-[var(--stator-danger)] hover:bg-[var(--stator-surface-2)] cursor-pointer transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </motion.button>
                                )}
                              </AnimatePresence>
                            </div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] stator-surface-elevated divide-y divide-[var(--stator-border)] overflow-hidden">
                    {filteredProjects.map((proj, idx) => (
                      <motion.div
                        key={proj.id}
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          ...STATOR_TRANSITION.micro,
                          delay: getRowStaggerDelay(idx),
                        }}
                        className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--stator-surface-2)]/40 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenProject(proj.id)}
                          className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          <div className="w-10 h-10 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] flex items-center justify-center text-[var(--stator-fg-muted)] shrink-0 overflow-hidden">
                            {proj.thumbnailDataUrl ? (
                              <img src={proj.thumbnailDataUrl} alt="" className="w-full h-full object-cover" />
                            ) : (
                              renderTypeBadgeIcon(proj.type, 'w-4 h-4')
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[var(--stator-fg)] truncate">
                              {proj.name}
                            </p>
                            <p className="text-xs text-[var(--stator-fg-muted)]">
                              {PROJECT_TYPE_LABELS[proj.type]} · {proj.assets.length}{' '}
                              {proj.assets.length === 1 ? 'file' : 'files'} ·{' '}
                              {formatRelativeTime(proj.updatedAt)}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onOpenProject(proj.id)}
                            className="h-8 px-3 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] text-xs font-medium text-[var(--stator-fg)] cursor-pointer"
                          >
                            Open
                          </button>
                          {confirmDeleteId === proj.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteProject(proj.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="px-2 py-1 rounded bg-[var(--stator-danger)] text-white text-[11px] font-medium cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-1 rounded text-[11px] text-[var(--stator-fg-muted)] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(proj.id)}
                              aria-label={`Delete ${proj.name}`}
                              className="p-1.5 rounded-lg text-[var(--stator-fg-muted)] hover:text-[var(--stator-danger)] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}
              </section>

              {/* Subdued Compact Drop Strip */}
              <section
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!isDragActive) setIsDragActive(true);
                }}
                onDragLeave={(e) => {
                  const rel = e.relatedTarget as Node | null;
                  if (rel && e.currentTarget.contains(rel)) return;
                  setIsDragActive(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragActive(false);
                  void extractFilesFromDataTransfer(e.dataTransfer).then((dropped) => {
                    if (dropped.length > 0) onImportMediaFiles(dropped);
                  });
                }}
                onClick={() => mediaInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    mediaInputRef.current?.click();
                  }
                }}
                className={`rounded-xl border border-dashed transition-colors px-4 py-3.5 cursor-pointer flex items-center justify-between gap-3 ${
                  isDragActive
                    ? 'border-[var(--stator-cta-bg)] bg-[var(--stator-surface-2)]'
                    : 'border-[var(--stator-border-control)] bg-[var(--stator-surface)]/70 hover:bg-[var(--stator-surface)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FolderUp className="w-4 h-4 text-[var(--stator-fg-muted)] shrink-0" />
                  <p className="text-xs sm:text-[13px] text-[var(--stator-fg-muted)] truncate">
                    Drop files anywhere or paste with ⌘V to start a studio session
                  </p>
                </div>
                <span className="text-xs font-medium text-[var(--stator-fg)] shrink-0">
                  Browse
                </span>
              </section>
            </div>
          )}
        </div>

        {/* Streamlined Right Creation Rail */}
        <aside className="lg:col-span-4 xl:col-span-3 space-y-4">
          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] stator-surface-elevated p-4 space-y-4">
            <div className="space-y-2">
              <MagneticCta
                type="button"
                onClick={() => {
                  playUiSound('tick');
                  onOpenNewProjectModal();
                }}
                className="w-full h-10 px-4 rounded-lg bg-[var(--stator-cta-bg)] hover:bg-[var(--stator-cta-hover)] text-[var(--stator-cta-fg)] stator-surface-elevated text-[13px] font-medium inline-flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>New Project</span>
              </MagneticCta>

              <button
                type="button"
                onClick={() => {
                  playUiSound('tick');
                  mediaInputRef.current?.click();
                }}
                className="w-full h-9 px-3 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] stator-surface-elevated text-xs font-medium text-[var(--stator-fg)] inline-flex items-center justify-center gap-1.5 transition-all active:scale-[0.985] cursor-pointer"
              >
                <FolderUp className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" />
                <span>Import Media</span>
              </button>
            </div>

            <div className="pt-3 border-t border-[var(--stator-border)] space-y-1.5">
              <p className="px-1 text-xs font-medium text-[var(--stator-fg-muted)]">
                Quick templates
              </p>
              {quickTemplates.map((type) => {
                const meta = TEMPLATE_META[type];
                const Icon = meta.icon;
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      playUiSound('click');
                      onCreateProject(type);
                    }}
                    className="group w-full px-2.5 py-2 rounded-lg hover:bg-[var(--stator-surface-2)] text-left flex items-center justify-between gap-2 text-[13px] text-[var(--stator-fg)] transition-colors active:scale-[0.99] cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon className="w-4 h-4 text-[var(--stator-fg-muted)] group-hover:text-[var(--stator-fg)] transition-colors shrink-0" />
                      <span className="truncate">{meta.label}</span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--stator-fg-muted)] opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-180 shrink-0" />
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[var(--stator-border)] flex flex-col gap-1">
              <button
                type="button"
                onClick={() => jsonInputRef.current?.click()}
                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--stator-surface-2)] text-left text-xs text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] transition-colors cursor-pointer"
              >
                Import .stator.json Project
              </button>
              {isReturningUser && (
                <button
                  type="button"
                  onClick={onLoadSamples}
                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-[var(--stator-surface-2)] text-left text-xs text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] transition-colors cursor-pointer"
                >
                  Load Sample Media
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
