import React, { useState, useMemo, useCallback, useRef } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'motion/react';
import {
  Home,
  FolderKanban,
  History,
  ArrowLeftRight,
  Minimize2,
  Video,
  Image as ImageIcon,
  Music,
  Film,
  Layers,
  FlaskConical,
  Workflow,
  SlidersHorizontal,
  Settings,
  HelpCircle,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutGrid,
  WifiOff,
  X,
  Bug,
  ExternalLink,
  Palette,
  Clapperboard,
  Mic,
  FileText,
  Bookmark,
} from 'lucide-react';
import { NavToolId } from '../../types/settings.ts';
import { REDUCED_FADE, STATOR_SPRING, STATOR_TRANSITION, useStatorReducedMotion } from '../../lib/motion.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { STATOR_ISSUES_URL, STATOR_VERSION } from '../../lib/links.ts';
import { navToolToUnifiedMode } from '../../lib/sharedMediaContext.tsx';
import { usePWAInstall } from '../../hooks/usePWAInstall.ts';
import { useDialogFocusTrap } from '../../hooks/useDialogFocusTrap.ts';

export interface NavItemConfig {
  id: NavToolId;
  label: string;
  group: 'Workspace' | 'Media Tools' | 'Advanced' | 'System';
  category?: 'Video & Motion' | 'Images' | 'Audio' | 'Workflows & Lab';
  description?: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords: string;
  badgeCount?: number;
}

/**
 * Full tool & destination catalog shared with TopBar breadcrumbs,
 * Command Palette (Cmd+K), and Tools Directory Modal.
 */
export const NAV_ITEMS: NavItemConfig[] = [
  { id: 'home', label: 'Home', group: 'Workspace', icon: Home, keywords: 'dashboard start welcome recent' },
  { id: 'projects', label: 'Projects', group: 'Workspace', icon: FolderKanban, keywords: 'workspace saved folders' },
  { id: 'history', label: 'History', group: 'Workspace', icon: History, keywords: 'cache indexeddb logs downloads' },

  {
    id: 'video',
    label: 'Video Editor',
    group: 'Media Tools',
    category: 'Video & Motion',
    description: 'Trim, split, resize, captions & MP4/WebM transcoding',
    icon: Video,
    keywords: 'trim split merge clip speed subtitles',
  },
  {
    id: 'gif-studio',
    label: 'GIF Studio',
    group: 'Media Tools',
    category: 'Video & Motion',
    description: 'Frame sequence timing, 2-pass palette GIF & Animated WebP',
    icon: Film,
    keywords: 'gif animated webp sequence frames',
  },
  {
    id: 'motion-lab',
    label: 'Motion Lab',
    group: 'Media Tools',
    category: 'Video & Motion',
    description: 'Timed captions, video storyboards, PiP/split-screen & waveform MP4',
    icon: Clapperboard,
    keywords: 'caption text overlay storyboard contact sheet pip split screen waveform audiogram',
  },
  {
    id: 'images',
    label: 'Images',
    group: 'Media Tools',
    category: 'Images',
    description: 'Crop, tone adjustments, watermarks, WebP/AVIF & icon packs',
    icon: ImageIcon,
    keywords: 'crop resize filter watermark icon sprite',
  },
  {
    id: 'design-lab',
    label: 'Design Lab',
    group: 'Media Tools',
    category: 'Images',
    description: 'Background remover, device mockups, collage stitcher, SVG & palettes',
    icon: Palette,
    keywords: 'background remover cutout transparent mockup screenshot collage stitch svg optimizer palette colors',
  },
  {
    id: 'audio',
    label: 'Audio',
    group: 'Media Tools',
    category: 'Audio',
    description: 'Waveform trim, -16 LUFS loudness, EQ & silence cleanup',
    icon: Music,
    keywords: 'waveform normalize lufs silence eq fade',
  },
  {
    id: 'audio-lab',
    label: 'Audio Workshop',
    group: 'Media Tools',
    category: 'Audio',
    description: 'Voiceover mic recorder, pitch/tempo shift, seamless loops & M4R',
    icon: Mic,
    keywords: 'voice recorder microphone pitch shift tempo nightcore loop crossfade ringtone m4r',
  },
  {
    id: 'converter',
    label: 'Converter',
    group: 'Media Tools',
    category: 'Workflows & Lab',
    description: 'Multi-format client conversion across video, audio & images',
    icon: ArrowLeftRight,
    keywords: 'format transcode convert',
  },
  {
    id: 'pdf-dev-lab',
    label: 'PDF & Dev Lab',
    group: 'Media Tools',
    category: 'Workflows & Lab',
    description: 'PDF merge/split/to-images, Base64/LQIP/srcset & stream LUFS probe',
    icon: FileText,
    keywords: 'pdf merge split rotate images base64 data uri lqip srcset probe analyzer lufs stream',
  },
  {
    id: 'compressor',
    label: 'Compressor',
    group: 'Media Tools',
    category: 'Workflows & Lab',
    description: 'Target-size optimization, CRF tuning & balanced presets',
    icon: Minimize2,
    keywords: 'shrink reduce bitrate size mb',
  },
  {
    id: 'batch',
    label: 'Batch Queue',
    group: 'Media Tools',
    category: 'Workflows & Lab',
    description: 'Bulk file processing ledger with shared presets & ZIP export',
    icon: Layers,
    keywords: 'queue bulk zip multiple',
  },
  {
    id: 'quality-lab',
    label: 'Quality Lab',
    group: 'Media Tools',
    category: 'Workflows & Lab',
    description: 'Parallel codec benchmarks with PSNR & visual split comparison',
    icon: FlaskConical,
    keywords: 'compare psnr split slider codecs',
  },
  {
    id: 'pipelines',
    label: 'Smart Pipelines',
    group: 'Advanced',
    category: 'Workflows & Lab',
    description: 'Single-pass chained resize, loudness & compression recipes',
    icon: Workflow,
    keywords: 'automation recipe multi step chain',
  },
  {
    id: 'presets',
    label: 'Saved Presets',
    group: 'Advanced',
    category: 'Workflows & Lab',
    description: 'Default image quality, video CRF & privacy hygiene presets',
    icon: SlidersHorizontal,
    keywords: 'defaults crf quality',
  },

  { id: 'settings', label: 'Settings', group: 'System', icon: Settings, keywords: 'preferences appearance workers storage' },
  { id: 'help', label: 'Help & Engine', group: 'System', icon: HelpCircle, keywords: 'guide faq wasm documentation' },
];

interface RailEntry {
  key: string;
  label: string;
  hint: string;
  icon: React.ComponentType<{ className?: string }>;
  isActive: boolean;
  badgeCount?: number;
  onClick?: () => void;
  href?: string;
}

interface FloatingTooltipState {
  label: string;
  hint: string;
  badgeCount?: number;
  top: number;
}

export interface SidebarProps {
  activeNav: NavToolId;
  onSelectNav: (id: NavToolId) => void;
  onOpenToolsDirectory: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  width: number;
  onChangeWidth: (next: number) => void;
  pinnedTools: NavToolId[];
  recentTools: NavToolId[];
  onTogglePinTool: (id: NavToolId) => void;
  projectCount: number;
  historyCount: number;
  queuedCount: number;
  ephemeralMode: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenLandingPage?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeNav,
  onSelectNav,
  onOpenToolsDirectory,
  collapsed,
  onToggleCollapse,
  width,
  onChangeWidth,
  projectCount,
  historyCount,
  queuedCount,
  mobileOpen,
  onCloseMobile,
  onOpenLandingPage,
}) => {
  const { isOnline } = usePWAInstall();
  const reducedMotion = useStatorReducedMotion();
  const [tooltip, setTooltip] = useState<FloatingTooltipState | null>(null);
  const mobileDrawerRef = useRef<HTMLElement>(null);

  useDialogFocusTrap({
    isOpen: mobileOpen,
    containerRef: mobileDrawerRef,
    onClose: onCloseMobile,
  });

  const isCoreStudioActive = navToolToUnifiedMode(activeNav) === 'core';

  const navigate = useCallback(
    (id: NavToolId) => {
      if (activeNav !== id) playUiSound('tick');
      setTooltip(null);
      onSelectNav(id);
      onCloseMobile();
    },
    [activeNav, onSelectNav, onCloseMobile]
  );

  const workspaceEntries = useMemo<RailEntry[]>(
    () => [
      {
        key: 'home',
        label: 'Home',
        hint: 'Dashboard & workspace launcher',
        icon: Home,
        isActive: activeNav === 'home',
        onClick: () => navigate('home'),
      },
      {
        key: 'studio',
        label: 'Core Studio',
        hint: 'Convert, crop, trim, effects & compress',
        icon: SlidersHorizontal,
        isActive: isCoreStudioActive && activeNav !== 'batch',
        badgeCount: queuedCount > 0 ? queuedCount : undefined,
        onClick: () => {
          if (!isCoreStudioActive || activeNav === 'batch') {
            navigate('converter');
          } else {
            onCloseMobile();
          }
        },
      },
      {
        key: 'projects',
        label: 'Projects',
        hint: 'Saved projects & workspaces',
        icon: FolderKanban,
        isActive: activeNav === 'projects',
        badgeCount: projectCount > 0 ? projectCount : undefined,
        onClick: () => navigate('projects'),
      },
      {
        key: 'history',
        label: 'History',
        hint: 'Local export & cache ledger',
        icon: History,
        isActive: activeNav === 'history',
        badgeCount: historyCount > 0 ? historyCount : undefined,
        onClick: () => navigate('history'),
      },
    ],
    [activeNav, isCoreStudioActive, queuedCount, projectCount, historyCount, navigate, onCloseMobile]
  );

  const labEntries = useMemo<RailEntry[]>(
    () => [
      {
        key: 'gif-studio',
        label: 'GIF Studio',
        hint: 'GIF maker, optimizer, splitter & screen capture',
        icon: Film,
        isActive: activeNav === 'gif-studio',
        onClick: () => navigate('gif-studio'),
      },
      {
        key: 'design-lab',
        label: 'Design Lab',
        hint: 'BG remover, color grade, markup, SVG & palettes',
        icon: Palette,
        isActive: activeNav === 'design-lab',
        onClick: () => navigate('design-lab'),
      },
      {
        key: 'motion-lab',
        label: 'Motion Lab',
        hint: 'SRT captions, clip merger, PiP & storyboards',
        icon: Clapperboard,
        isActive: activeNav === 'motion-lab',
        onClick: () => navigate('motion-lab'),
      },
      {
        key: 'audio-lab',
        label: 'Audio Workshop',
        hint: '10-band EQ, voice recorder, pitch & loop maker',
        icon: Mic,
        isActive: activeNav === 'audio-lab',
        onClick: () => navigate('audio-lab'),
      },
      {
        key: 'pdf-dev-lab',
        label: 'PDF & Dev Lab',
        hint: 'PDF tools, EXIF scrubber, diff & media probe',
        icon: FileText,
        isActive: activeNav === 'pdf-dev-lab',
        onClick: () => navigate('pdf-dev-lab'),
      },
    ],
    [activeNav, navigate]
  );

  const workflowEntries = useMemo<RailEntry[]>(
    () => [
      {
        key: 'batch',
        label: 'Batch Queue',
        hint: 'Bulk file processing & ZIP export',
        icon: Layers,
        isActive: activeNav === 'batch',
        badgeCount: queuedCount > 0 ? queuedCount : undefined,
        onClick: () => navigate('batch'),
      },
      {
        key: 'quality-lab',
        label: 'Quality Lab',
        hint: 'Codec benchmarks & PSNR comparison',
        icon: FlaskConical,
        isActive: activeNav === 'quality-lab',
        onClick: () => navigate('quality-lab'),
      },
      {
        key: 'pipelines',
        label: 'Pipelines',
        hint: 'Chained single-pass automation',
        icon: Workflow,
        isActive: activeNav === 'pipelines',
        onClick: () => navigate('pipelines'),
      },
      {
        key: 'presets',
        label: 'Presets',
        hint: 'Default quality, CRF & privacy profiles',
        icon: Bookmark,
        isActive: activeNav === 'presets',
        onClick: () => navigate('presets'),
      },
      {
        key: 'all-tools',
        label: 'All Tools',
        hint: 'Browse full tools & labs directory',
        icon: LayoutGrid,
        isActive: false,
        onClick: () => {
          playUiSound('tick');
          setTooltip(null);
          onCloseMobile();
          onOpenToolsDirectory();
        },
      },
    ],
    [activeNav, queuedCount, navigate, onCloseMobile, onOpenToolsDirectory]
  );

  const systemEntries = useMemo<RailEntry[]>(
    () => [
      {
        key: 'settings',
        label: 'Settings',
        hint: 'Appearance, workers & local storage',
        icon: Settings,
        isActive: activeNav === 'settings',
        onClick: () => navigate('settings'),
      },
      {
        key: 'help',
        label: 'Help & Engine',
        hint: 'Shortcuts, codecs & WASM guide',
        icon: HelpCircle,
        isActive: activeNav === 'help',
        onClick: () => navigate('help'),
      },
      {
        key: 'report-bug',
        label: 'Report a Bug',
        hint: 'Open GitHub issue tracker',
        icon: Bug,
        isActive: false,
        href: STATOR_ISSUES_URL,
      },
    ],
    [activeNav, navigate]
  );

  const handleDragResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if (collapsed) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = width;
    const onMove = (ev: PointerEvent) => {
      onChangeWidth(Math.min(300, Math.max(200, startWidth + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const showRailTooltip = (entry: RailEntry, el: HTMLElement | null) => {
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setTooltip({
      label: entry.label,
      hint: entry.hint,
      badgeCount: entry.badgeCount,
      top: rect.top + rect.height / 2,
    });
  };

  const renderEntry = (entry: RailEntry, compact: boolean, prefix: string) => {
    const Icon = entry.icon;
    const sharedClasses = `group/row relative w-full flex items-center rounded-lg text-[13px] transition-colors duration-150 cursor-pointer active:scale-[0.98] ${
      compact ? 'justify-center h-9 px-0' : 'gap-2.5 h-8 px-2.5'
    } ${
      entry.isActive
        ? 'text-[var(--stator-fg)] font-semibold'
        : 'text-[var(--stator-fg-muted)] font-medium hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)]/75'
    }`;

    const content = (
      <>
        {entry.isActive && (
          <motion.span
            layoutId={`stator-rail-active-${prefix}`}
            transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.snappy}
            aria-hidden="true"
            className="absolute inset-0 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-strong)] stator-surface-elevated"
          />
        )}
        {entry.isActive && (
          <motion.span
            layoutId={`stator-rail-indicator-${prefix}`}
            transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.snappy}
            aria-hidden="true"
            className={`absolute left-0 top-1/2 -translate-y-1/2 z-10 w-[2px] rounded-r-sm bg-[var(--stator-cta-bg)] ${
              compact ? 'h-4 -left-[8px]' : 'h-3.5 left-[2px]'
            }`}
          />
        )}
        <Icon
          className="relative z-10 w-[16px] h-[16px] stroke-[1.5] shrink-0 transition-transform duration-180 group-hover/row:scale-[1.06]"
        />
        {compact && typeof entry.badgeCount === 'number' && (
          <span
            aria-hidden="true"
            className="absolute top-1 right-1 z-20 min-w-[16px] h-[16px] px-1 rounded-md bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] font-mono tabular-nums text-[10px] font-semibold leading-[16px] text-center"
          >
            {entry.badgeCount > 99 ? '99+' : entry.badgeCount}
          </span>
        )}
        {!compact && (
          <>
            <span className="relative z-10 truncate flex-1 text-left transition-transform duration-180 group-hover/row:translate-x-[1px]">
              {entry.label}
            </span>
            {entry.href && <ExternalLink className="relative z-10 w-3 h-3 shrink-0 opacity-65" strokeWidth={1.5} />}
            {typeof entry.badgeCount === 'number' && (
              <span className="relative z-10 font-mono tabular-nums text-[11px] text-[var(--stator-fg-muted)]">
                {entry.badgeCount}
              </span>
            )}
          </>
        )}
      </>
    );

    if (entry.href) {
      return (
        <a
          key={`${prefix}-${entry.key}`}
          href={entry.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={entry.label}
          onMouseEnter={(e) => compact && showRailTooltip(entry, e.currentTarget)}
          onMouseLeave={() => compact && setTooltip(null)}
          onFocus={(e) => compact && showRailTooltip(entry, e.currentTarget)}
          onBlur={() => compact && setTooltip(null)}
          className={sharedClasses}
        >
          {content}
        </a>
      );
    }

    return (
      <motion.button
        key={`${prefix}-${entry.key}`}
        type="button"
        whileTap={reducedMotion ? undefined : { scale: 0.97 }}
        transition={STATOR_SPRING.tap}
        onClick={entry.onClick}
        aria-label={entry.label}
        aria-current={entry.isActive ? 'page' : undefined}
        onMouseEnter={(e) => compact && showRailTooltip(entry, e.currentTarget)}
        onMouseLeave={() => compact && setTooltip(null)}
        onFocus={(e) => compact && showRailTooltip(entry, e.currentTarget)}
        onBlur={() => compact && setTooltip(null)}
        className={sharedClasses}
      >
        {content}
      </motion.button>
    );
  };

  const renderSidebarBody = (isMobileDrawer: boolean) => {
    const compact = !isMobileDrawer && collapsed;
    const prefix = isMobileDrawer ? 'mobile' : compact ? 'rail' : 'expanded';

    return (
      <LayoutGroup id={`stator-sidebar-${prefix}`}>
      <div className="h-full flex flex-col bg-[var(--stator-shell)] border-r border-[var(--stator-border)] select-none">
        {/* Brand Row */}
        <div
          className={`h-14 flex items-center border-b border-[var(--stator-border)] shrink-0 ${
            compact ? 'justify-center px-2' : 'justify-between px-3.5'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (onOpenLandingPage) {
                playUiSound('tick');
                setTooltip(null);
                onCloseMobile();
                onOpenLandingPage();
              } else {
                navigate('home');
              }
            }}
            onMouseEnter={(e) =>
              compact &&
              showRailTooltip(
                {
                  key: 'brand',
                  label: `Stator ${STATOR_VERSION}`,
                  hint: onOpenLandingPage ? 'Return to Landing Overview' : 'Return to Home dashboard',
                  icon: Home,
                  isActive: false,
                },
                e.currentTarget
              )
            }
            onMouseLeave={() => compact && setTooltip(null)}
            className="flex items-center gap-2.5 cursor-pointer group focus-visible:rounded-md"
            aria-label={onOpenLandingPage ? 'Stator Overview' : 'Stator Home'}
          >
            <svg
              viewBox="0 0 28 28"
              fill="none"
              className="w-6 h-6 shrink-0 text-[var(--stator-fg)] transition-transform duration-200 group-hover:rotate-45"
              aria-hidden="true"
            >
              <rect
                x="1.5"
                y="1.5"
                width="25"
                height="25"
                rx="6.5"
                className="fill-[var(--stator-surface-2)] stroke-[var(--stator-border-control)]"
                strokeWidth="1.25"
              />
              <circle
                cx="14"
                cy="14"
                r="7"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeDasharray="5.5 3"
                strokeLinecap="round"
              />
              <circle cx="14" cy="14" r="2.5" className="fill-[var(--stator-fg)]" />
            </svg>
            {!compact && (
              <div className="flex items-baseline gap-1.5">
                <span className="font-semibold tracking-tight text-[var(--stator-fg)] text-[16px] leading-none">
                  Stator
                </span>
                <span
                  data-testid="sidebar-version-badge"
                  className="font-mono text-[11px] tabular-nums text-[var(--stator-fg-muted)]"
                >
                  {STATOR_VERSION}
                </span>
              </div>
            )}
          </button>

          {isMobileDrawer ? (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation drawer"
              className="w-8 h-8 rounded-lg flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            !compact && (
              <button
                type="button"
                onClick={() => {
                  playUiSound('tick');
                  onToggleCollapse();
                }}
                aria-label="Collapse sidebar to icon rail"
                title="Collapse to icon rail"
                className="w-7 h-7 rounded-md flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] cursor-pointer"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            )
          )}
        </div>

        {/* Scrollable Top-Level Navigation */}
        <nav
          aria-label="Primary studio navigation"
          className={`flex-1 overflow-y-auto py-3 ${compact ? 'px-2 space-y-3' : 'px-2.5 space-y-5'}`}
        >
          {/* Workspace Group */}
          <div className="space-y-1">
            {!compact && (
              <div className="px-2.5 pb-0.5 text-[11px] font-medium text-[var(--stator-fg-subtle)]">
                Workspace
              </div>
            )}
            {workspaceEntries.map((entry) => renderEntry(entry, compact, prefix))}
          </div>

          <div className="border-t border-[var(--stator-border)] mx-1" aria-hidden="true" />

          {/* Specialized Labs Group */}
          <div className="space-y-1">
            {!compact && (
              <div className="px-2.5 pb-0.5 text-[11px] font-medium text-[var(--stator-fg-subtle)]">
                Creative Labs
              </div>
            )}
            {labEntries.map((entry) => renderEntry(entry, compact, prefix))}
          </div>

          <div className="border-t border-[var(--stator-border)] mx-1" aria-hidden="true" />

          {/* Workflows & Automation Group */}
          <div className="space-y-1">
            {!compact && (
              <div className="px-2.5 pb-0.5 text-[11px] font-medium text-[var(--stator-fg-subtle)]">
                Workflows
              </div>
            )}
            {workflowEntries.map((entry) => renderEntry(entry, compact, prefix))}
          </div>
        </nav>

        {/* Bottom System Navigation + Rail Expand Toggle */}
        <div className={`border-t border-[var(--stator-border)] shrink-0 space-y-1 ${compact ? 'p-2' : 'p-2.5'}`}>
          {!isOnline && (
            <div
              title="Offline ready"
              className={`rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] flex items-center text-[11px] text-[var(--stator-fg)] ${
                compact ? 'justify-center h-8' : 'px-2.5 py-1.5 gap-2 mb-1'
              }`}
            >
              <WifiOff className="w-3.5 h-3.5 text-[var(--stator-warning)] shrink-0" />
              {!compact && <span>Offline ready</span>}
            </div>
          )}

          {systemEntries.map((entry) => renderEntry(entry, compact, prefix))}

          {!isMobileDrawer && compact && (
            <div className="pt-1 mt-1 border-t border-[var(--stator-border)]">
              <button
                type="button"
                onClick={() => {
                  playUiSound('tick');
                  setTooltip(null);
                  onToggleCollapse();
                }}
                onMouseEnter={(e) =>
                  showRailTooltip(
                    {
                      key: 'expand',
                      label: 'Expand Sidebar',
                      hint: 'Show section labels',
                      icon: PanelLeftOpen,
                      isActive: false,
                    },
                    e.currentTarget
                  )
                }
                onMouseLeave={() => setTooltip(null)}
                onFocus={(e) =>
                  showRailTooltip(
                    {
                      key: 'expand',
                      label: 'Expand Sidebar',
                      hint: 'Show section labels',
                      icon: PanelLeftOpen,
                      isActive: false,
                    },
                    e.currentTarget
                  )
                }
                onBlur={() => setTooltip(null)}
                aria-label="Expand sidebar"
                className="w-full h-9 rounded-lg flex items-center justify-center text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer"
              >
                <PanelLeftOpen className="w-[17px] h-[17px]" />
              </button>
            </div>
          )}
        </div>
      </div>
      </LayoutGroup>
    );
  };

  return (
    <>
      {/* Desktop Slim Pro Icon Rail / Expandable Sidebar with interruptible spring physics */}
      <motion.aside
        animate={{ width: collapsed ? 60 : width }}
        initial={false}
        transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.panel}
        className="hidden lg:block relative shrink-0 h-screen sticky top-0 z-30 overflow-hidden"
      >
        {renderSidebarBody(false)}
        {!collapsed && (
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize navigation sidebar"
            onPointerDown={handleDragResize}
            className="absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-[var(--stator-border-control)] transition-colors"
          />
        )}
      </motion.aside>

      {/* Fixed-Position Editorial Tooltip for Slim Icon Rail (never clipped by scroll) */}
      <AnimatePresence>
        {collapsed && tooltip && (
          <motion.div
            key={tooltip.label}
            initial={{ opacity: 0, x: -4 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -4 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            style={{ top: tooltip.top, left: 68 }}
            role="tooltip"
            className="hidden lg:flex fixed -translate-y-1/2 z-50 pointer-events-none flex-col gap-0.5 px-2.5 py-1.5 rounded-lg bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] shadow-[0_8px_24px_rgba(0,0,0,0.22)] border border-white/10 whitespace-nowrap"
          >
            <div className="flex items-center gap-2 text-xs font-semibold leading-tight">
              <span>{tooltip.label}</span>
              {typeof tooltip.badgeCount === 'number' && (
                <span className="font-mono tabular-nums text-[11px] opacity-85">
                  {tooltip.badgeCount}
                </span>
              )}
            </div>
            <span className="text-[11px] opacity-80 leading-tight">{tooltip.hint}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile / Tablet Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Primary navigation"
            className="lg:hidden fixed inset-0 z-50 flex"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={STATOR_TRANSITION.overlay}
              onClick={onCloseMobile}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
              aria-hidden="true"
            />
            <motion.aside
              ref={mobileDrawerRef}
              tabIndex={-1}
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={STATOR_SPRING.sheet}
              className="relative z-10 w-[264px] max-w-[82vw] h-full stator-modal-sheet"
            >
              {renderSidebarBody(true)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
