import React, { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  Lock,
  Menu,
  Moon,
  Sun,
  Upload,
  X,
} from 'lucide-react';
import { HeroSpatialStage } from './HeroSpatialStage.tsx';
import { LandingSections } from './LandingSections.tsx';
import { LandingLaunchTarget } from './landingData.ts';
import { LegalRoute, STATOR_REPO_URL, STATOR_VERSION } from '../../lib/links.ts';
import {
  REDUCED_FADE,
  STATOR_EASE,
  STATOR_SPRING,
  useStatorReducedMotion,
} from '../../lib/motion.ts';
import { Button, Kbd, MorphIcon } from '../ui/Primitives.tsx';
import {
  BackToTopButton,
  HeroWordReveal,
  ScrollReveal,
  SectionProgressBar,
  useScrollPast,
} from '../ui/MotionPrimitives.tsx';
import { playUiSound } from '../../lib/uiSound.ts';

export interface LandingPageProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onLaunchStudio: (target?: LandingLaunchTarget) => void;
  onLoadSamples: () => void;
  onDropFiles?: (files: File[]) => void;
  onOpenCommandPalette?: () => void;
  onNavigateLegal: (route: Exclude<LegalRoute, 'none'>) => void;
}

const NAV_LINKS = [
  { href: '#tools', label: 'Tools' },
  { href: '#workspaces', label: 'Workspaces' },
  { href: '#privacy', label: 'Privacy' },
  { href: '#formats', label: 'Formats' },
  { href: '#faq', label: 'FAQ' },
] as const;

export const LandingPage: React.FC<LandingPageProps> = ({
  isDark,
  onToggleTheme,
  onLaunchStudio,
  onLoadSamples,
  onDropFiles,
  onOpenCommandPalette,
  onNavigateLegal,
}) => {
  const reducedMotion = useStatorReducedMotion();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragDepthRef = useRef(0);
  const heroFileInputRef = useRef<HTMLInputElement>(null);
  const isScrolled = useScrollPast(12);

  const scrollToSection = (href: string) => {
    setMobileMenuOpen(false);
    const id = href.replace(/^#/, '');
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const hasDraggedFiles = (e: React.DragEvent) =>
    Array.from(e.dataTransfer?.types ?? []).includes('Files');

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!hasDraggedFiles(e)) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFiles(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);
    const dropped = Array.from(e.dataTransfer?.files ?? []);
    if (dropped.length > 0) {
      playUiSound('success');
      if (onDropFiles) {
        onDropFiles(dropped);
      } else {
        onLaunchStudio({ kind: 'mode', mode: 'core' });
      }
    }
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative min-h-screen flex flex-col bg-[var(--stator-bg)] text-[var(--stator-fg)]"
    >
      <a href="#top" className="stator-skip-link">
        Skip to main content
      </a>

      {/* Hidden file picker for click-to-drop from hero shortcut strip */}
      <input
        ref={heroFileInputRef}
        type="file"
        multiple
        aria-label="Choose local media files to launch directly into Core Studio"
        className="hidden"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          if (picked.length > 0) {
            playUiSound('success');
            if (onDropFiles) {
              onDropFiles(picked);
            } else {
              onLaunchStudio({ kind: 'mode', mode: 'core' });
            }
          }
          e.target.value = '';
        }}
      />

      {/* Crisp Monochrome Drag-Over Drop Frame Overlay */}
      <AnimatePresence>
        {isDraggingFiles && (
          <motion.div
            key="hero-drop-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={reducedMotion ? REDUCED_FADE : { duration: 0.14, ease: STATOR_EASE }}
            aria-live="assertive"
            className="fixed inset-0 z-50 pointer-events-none p-5 sm:p-8 flex items-center justify-center bg-[var(--stator-canvas)]/88 backdrop-blur-sm"
          >
            <motion.div
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98 }}
              transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.snappy}
              className="w-full max-w-2xl rounded-xl border border-dashed border-[var(--stator-fg)]/60 bg-[var(--stator-shell)] px-8 py-12 text-center space-y-3 specular-card stator-border-flow-active"
            >
              <div className="mx-auto w-11 h-11 rounded-lg border border-[var(--stator-border-strong)] bg-[var(--stator-surface)] flex items-center justify-center text-[var(--stator-fg)]">
                <Upload className="w-5 h-5" strokeWidth={1.5} />
              </div>
              <div className="text-lg font-semibold tracking-tight text-[var(--stator-fg)]">
                Drop files to open directly in Core Studio
              </div>
              <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                Loads into Shared Media Tray · 0 B Uploaded · Local RAM Only
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* =====================================================================
          STRICT 3-ZONE STICKY TOP BAR CONTRACT
          Zone 1: Single-element wordmark
          Zone 2: 5 concise single-line nav links
          Zone 3: Theme toggle + 1 primary CTA button
         ===================================================================== */}
      <header
        className={`sticky top-0 z-30 h-16 border-b border-[var(--stator-border)] transition-[background-color,box-shadow] duration-200 ${
          isScrolled ? 'stator-navbar-scrolled' : 'bg-[var(--stator-shell)]'
        }`}
      >
        <div className="max-w-[1360px] h-full mx-auto px-5 sm:px-8 lg:px-10 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            className="text-[19px] font-semibold tracking-tight text-[var(--stator-fg)] whitespace-nowrap shrink-0"
          >
            Stator
          </a>

          {/* Zone 2: 5 Clean Single-Line Navigation Links */}
          <nav
            aria-label="Landing page sections"
            className="hidden md:flex items-center gap-7 text-[13px] font-medium text-[var(--stator-fg-muted)]"
          >
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection(link.href);
                }}
                className="hover:text-[var(--stator-fg)] transition-colors stator-link-underline whitespace-nowrap shrink-0"
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Zone 3: Theme Toggle + Primary CTA Action (+ mobile menu trigger) */}
          <div className="flex items-center gap-2 shrink-0">
            <motion.button
              type="button"
              whileTap={reducedMotion ? undefined : { scale: 0.94 }}
              transition={STATOR_SPRING.tap}
              onClick={() => {
                playUiSound('tick');
                onToggleTheme();
              }}
              title={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
              aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
              className="w-9 h-9 rounded-lg inline-flex items-center justify-center border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer shrink-0"
            >
              <MorphIcon iconKey={isDark ? 'sun' : 'moon'}>
                {isDark ? <Sun className="w-4 h-4" strokeWidth={1.5} /> : <Moon className="w-4 h-4" strokeWidth={1.5} />}
              </MorphIcon>
            </motion.button>

            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                playUiSound('click');
                onLaunchStudio();
              }}
              className="px-4 min-h-[38px]"
            >
              <span>Launch Studio</span>
              <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.6} />
            </Button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden w-9 h-9 rounded-lg inline-flex items-center justify-center border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[var(--stator-fg)] cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" strokeWidth={1.5} /> : <Menu className="w-4 h-4" strokeWidth={1.5} />}
            </button>
          </div>
        </div>
      </header>

      {/* Animated Mobile Navigation Drawer */}
      <AnimatePresence initial={false}>
        {mobileMenuOpen && (
          <motion.div
            key="landing-mobile-nav"
            initial={{ opacity: 0, height: 0, y: -6 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -6 }}
            transition={{ duration: 0.2, ease: STATOR_EASE }}
            className="md:hidden overflow-hidden border-b border-[var(--stator-border)] bg-[var(--stator-surface)]"
          >
            <div className="px-5 py-4 space-y-1">
              {NAV_LINKS.map((link) => (
                <button
                  key={link.href}
                  type="button"
                  onClick={() => scrollToSection(link.href)}
                  className="block w-full text-left py-2.5 px-2 rounded-lg text-sm font-medium text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer"
                >
                  {link.label}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <SectionProgressBar className="top-16" />

      {/* =====================================================================
          MAIN EDITORIAL CONTENT
         ===================================================================== */}
      <main id="top" tabIndex={-1} className="flex-1 focus:outline-none">
        {/* ACT I: MONOCHROME DARKROOM HERO + RIM-LIT 3D SPATIAL STAGE */}
        <section className="relative overflow-x-clip border-b border-[var(--stator-border)] bg-[var(--stator-canvas)]">
          {/* Subtle Masked Architectural Grid + Anodized Micro-Grain Overlay */}
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 stator-masked-grid" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 stator-micro-grain" />

          <div className="relative z-10 max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-10 pt-10 sm:pt-14 lg:pt-18 pb-14 sm:pb-18 lg:pb-22">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-8 lg:gap-10">
              {/* Left Column: Tight Declarative Raycast Cadence */}
              <div className="lg:col-span-5 flex flex-col justify-center gap-6 py-2">
                {/* Rectangular Hairline Version & Open-Source Tag (non-pill) */}
                <div>
                  <span className="inline-flex items-center gap-2 rounded-md border border-[var(--stator-border-strong)] bg-[var(--stator-surface)] px-2.5 py-1 text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)] stator-surface-elevated">
                    <Lock className="w-3 h-3 text-[var(--stator-fg)] shrink-0" strokeWidth={1.6} />
                    <span className="text-[var(--stator-fg)] font-medium">v{STATOR_VERSION}</span>
                    <span aria-hidden="true">·</span>
                    <span>MIT Open Source</span>
                    <span aria-hidden="true">·</span>
                    <span>Local Only</span>
                  </span>
                </div>

                {/* Tight Architectural Display Headline */}
                <HeroWordReveal
                  as="h1"
                  oncePerSessionKey="stator-landing-hero"
                  text="Local media studio. Zero uploads."
                  className="stator-display-ink text-[clamp(2.65rem,5.2vw,4.35rem)] font-semibold tracking-[-0.04em] leading-[1.03] max-w-[12ch]"
                />

                {/* Single Concise Proposition Line */}
                <p className="text-[15px] sm:text-[16px] leading-relaxed text-[var(--stator-fg-muted)] max-w-[44ch]">
                  Six browser-native workspaces for video, audio, images, GIFs, PDFs, and design assets running strictly in local memory.
                </p>

                {/* Machined Rectangular Primary / Secondary CTAs + GitHub Link */}
                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <Button
                    variant="primary"
                    onClick={() => {
                      playUiSound('click');
                      onLaunchStudio();
                    }}
                    className="min-h-[44px] px-5 text-sm"
                  >
                    <span>Launch Studio</span>
                    <ArrowRight className="w-4 h-4" strokeWidth={1.6} />
                  </Button>

                  <Button
                    variant="secondary"
                    onClick={() => {
                      playUiSound('click');
                      onLoadSamples();
                    }}
                    className="min-h-[44px] px-4 text-sm"
                  >
                    <span>Try Sample Media</span>
                  </Button>

                  <a
                    href={STATOR_REPO_URL}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2 py-2 text-[13px] font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] stator-link-underline whitespace-nowrap shrink-0"
                  >
                    <span>GitHub</span>
                    <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={1.6} />
                  </a>
                </div>

                {/* Inline Keyboard & Direct Drop Intake Hint Row */}
                <div className="pt-4 border-t border-[var(--stator-border)] flex flex-wrap items-center gap-x-3.5 gap-y-2 text-[12px] text-[var(--stator-fg-muted)]">
                  <button
                    type="button"
                    onClick={() => {
                      playUiSound('tick');
                      heroFileInputRef.current?.click();
                    }}
                    className="inline-flex items-center gap-1.5 font-medium text-[var(--stator-fg)] hover:text-[var(--stator-fg-muted)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Upload className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" strokeWidth={1.5} />
                    <span>Drop any file here</span>
                  </button>

                  <span aria-hidden="true" className="hidden sm:inline text-[var(--stator-border-control)]">
                    ·
                  </span>

                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <Kbd size="xs">Ctrl/Cmd</Kbd>
                    <Kbd size="xs">V</Kbd>
                    <span>to paste</span>
                  </span>

                  <span aria-hidden="true" className="hidden sm:inline text-[var(--stator-border-control)]">
                    ·
                  </span>

                  <button
                    type="button"
                    onClick={() => {
                      playUiSound('tick');
                      if (onOpenCommandPalette) {
                        onOpenCommandPalette();
                      } else {
                        onLaunchStudio();
                      }
                    }}
                    className="inline-flex items-center gap-1.5 hover:text-[var(--stator-fg)] transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Kbd size="xs">⌘K</Kbd>
                    <span>Commands</span>
                  </button>
                </div>
              </div>

              {/* Right Column: Rim-Lit 3D Architectural Hero Stage */}
              <div className="lg:col-span-7 flex flex-col">
                <HeroSpatialStage onLaunch={(target) => onLaunchStudio(target)} />
              </div>
            </div>
          </div>
        </section>

        {/* ACTS II–V: INTERACTIVE BENTO, WORKSPACE STACK, PRIVACY PROOF, FORMATS & FAQ */}
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-10 py-20 lg:py-28">
          <LandingSections
            onLaunch={(target) => onLaunchStudio(target)}
            onOpenCommandPalette={onOpenCommandPalette}
          />

          {/* Final Calm Conversion Band */}
          <ScrollReveal className="mt-20 lg:mt-28">
            <div className="rounded-xl bg-[var(--stator-surface)] px-6 sm:px-10 py-9 sm:py-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 specular-card">
              <div className="space-y-1.5 max-w-xl">
                <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                  No accounts · Zero uploads · MIT
                </div>
                <h2
                  className="text-2xl sm:text-3xl font-semibold tracking-[-0.035em] text-[var(--stator-fg)]"
                  style={{ textWrap: 'balance' }}
                >
                  Ready to edit locally?
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <Button
                  variant="primary"
                  onClick={() => {
                    playUiSound('click');
                    onLaunchStudio();
                  }}
                  className="min-h-[44px] px-5 text-sm"
                >
                  <span>Launch Studio</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={1.6} />
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => {
                    playUiSound('click');
                    onLoadSamples();
                  }}
                  className="min-h-[44px] px-4 text-sm"
                >
                  Try Sample Media
                </Button>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </main>

      {/* =====================================================================
          QUIET EDITORIAL FOOTER
         ===================================================================== */}
      <footer className="border-t border-[var(--stator-border)] bg-[var(--stator-shell)]">
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-10 py-8 flex flex-col md:flex-row md:items-center justify-between gap-5 text-xs text-[var(--stator-fg-muted)]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="text-sm font-semibold text-[var(--stator-fg)]">Stator</span>
            <span aria-hidden="true">·</span>
            <span>MIT Open Source</span>
            <span aria-hidden="true">·</span>
            <span>100% client-side media processing</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <button
              type="button"
              onClick={() => {
                playUiSound('tick');
                onToggleTheme();
              }}
              aria-label={`Switch to ${isDark ? 'light' : 'dark'} theme`}
              className="inline-flex items-center gap-1.5 font-medium text-[var(--stator-fg)] hover:text-[var(--stator-fg-muted)] transition-colors cursor-pointer whitespace-nowrap"
            >
              <MorphIcon iconKey={isDark ? 'footer-sun' : 'footer-moon'}>
                {isDark ? <Sun className="w-3.5 h-3.5" strokeWidth={1.5} /> : <Moon className="w-3.5 h-3.5" strokeWidth={1.5} />}
              </MorphIcon>
              <span>{isDark ? 'Light theme' : 'Dark theme'}</span>
            </button>

            <a
              href={STATOR_REPO_URL}
              target="_blank"
              rel="noreferrer"
              className="hover:text-[var(--stator-fg)] stator-link-underline whitespace-nowrap"
            >
              GitHub
            </a>
            <button
              type="button"
              onClick={() => onNavigateLegal('privacy')}
              className="hover:text-[var(--stator-fg)] stator-link-underline cursor-pointer whitespace-nowrap"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => onNavigateLegal('terms')}
              className="hover:text-[var(--stator-fg)] stator-link-underline cursor-pointer whitespace-nowrap"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => onNavigateLegal('dmca')}
              className="hover:text-[var(--stator-fg)] stator-link-underline cursor-pointer whitespace-nowrap"
            >
              DMCA
            </button>
          </div>
        </div>
      </footer>

      <BackToTopButton />
    </div>
  );
};
