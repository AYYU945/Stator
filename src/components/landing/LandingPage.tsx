import React, { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Layers,
  Lock,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { StudioShowcaseReel } from './StudioShowcaseReel.tsx';
import { LandingSections } from './LandingSections.tsx';
import { LandingLaunchTarget } from './landingData.ts';
import { LegalRoute, STATOR_REPO_URL } from '../../lib/links.ts';
import { STATOR_EASE } from '../../lib/motion.ts';
import { Button } from '../ui/Primitives.tsx';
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
  onNavigateLegal: (route: Exclude<LegalRoute, 'none'>) => void;
}

const NAV_LINKS = [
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
  onNavigateLegal,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isScrolled = useScrollPast(12);

  const scrollToSection = (href: string) => {
    setMobileMenuOpen(false);
    const id = href.replace(/^#/, '');
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[var(--stator-bg)] text-[var(--stator-fg)]">
      <a href="#top" className="stator-skip-link">
        Skip to main content
      </a>
      {/* =====================================================================
          STRICT 3-ZONE STICKY TOP BAR CONTRACT
          Zone 1: Single-element wordmark
          Zone 2: 4 concise single-line nav links
          Zone 3: 1 primary CTA button
         ===================================================================== */}
      <header
        className={`sticky top-0 z-30 h-16 border-b border-[var(--stator-border)] transition-[background-color,box-shadow,backdrop-filter] duration-200 ${
          isScrolled ? 'stator-navbar-scrolled' : 'bg-[var(--stator-surface)]/95'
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

          {/* Zone 2: 4 Clean Single-Line Navigation Links */}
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
            <button
              type="button"
              onClick={() => {
                playUiSound('tick');
                onToggleTheme();
              }}
              title={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
              aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
              className="w-9 h-9 rounded-lg inline-flex items-center justify-center border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[var(--stator-fg)] hover:bg-[var(--stator-surface-2)] transition-colors cursor-pointer shrink-0"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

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
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
              className="md:hidden w-9 h-9 rounded-lg inline-flex items-center justify-center border border-[var(--stator-border-control)] bg-[var(--stator-surface)] text-[var(--stator-fg)] cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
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
        {/* ACT I: HERO PROPOSITION + INTERACTIVE STUDIO PREVIEW */}
        <section className="relative overflow-hidden border-b border-[var(--stator-border)]">
          <div className="relative max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-10 pt-10 sm:pt-14 lg:pt-16 pb-12 sm:pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-8 lg:gap-10">
              {/* Left Column: Minimal Launch-to-Work Proposition */}
              <div className="lg:col-span-5 flex flex-col justify-between gap-8 py-1">
                <div className="space-y-5">
                  <div className="inline-flex items-center gap-2 text-xs font-mono text-[var(--stator-fg-muted)]">
                    <Lock className="w-3.5 h-3.5 text-[var(--stator-fg)]" />
                    <span>100% Local</span>
                    <span aria-hidden="true">·</span>
                    <span>Open Source</span>
                  </div>

                  <HeroWordReveal
                    as="h1"
                    oncePerSessionKey="stator-landing-hero"
                    text="Local media studio. Zero uploads."
                    className="text-[clamp(2.4rem,4vw,3.65rem)] font-semibold tracking-tight text-[var(--stator-fg)] leading-[1.04] max-w-[13ch]"
                  />

                  <p className="text-[15px] sm:text-[16px] leading-relaxed text-[var(--stator-fg-muted)] max-w-[40ch]">
                    Edit, convert, and master video, audio, images, and PDFs directly in your browser.
                  </p>

                  {/* Primary CTA + Quiet Secondary Sample Action */}
                  <div className="flex flex-wrap items-center gap-4 pt-2">
                    <Button
                      variant="primary"
                      onClick={() => {
                        playUiSound('click');
                        onLaunchStudio();
                      }}
                      className="min-h-[46px] px-6 text-sm"
                    >
                      <span>Launch Studio</span>
                      <ArrowRight className="w-4 h-4" />
                    </Button>

                    <button
                      type="button"
                      onClick={() => {
                        playUiSound('click');
                        onLoadSamples();
                      }}
                      className="text-[13px] font-medium text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] stator-link-underline whitespace-nowrap cursor-pointer py-2"
                    >
                      Try Sample Media
                    </button>
                  </div>
                </div>

                {/* Compact 4-Chip Proof Strip */}
                <div className="pt-6 border-t border-[var(--stator-border)] grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3">
                  <div className="flex items-center gap-2.5 rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] px-3 py-2.5">
                    <Layers className="w-4 h-4 text-[var(--stator-fg-muted)] shrink-0" />
                    <div className="min-w-0 leading-tight">
                      <div className="text-sm font-semibold font-mono tabular-nums text-[var(--stator-fg)]">
                        6
                      </div>
                      <div className="text-[11px] text-[var(--stator-fg-muted)] truncate">
                        Workspaces
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] px-3 py-2.5">
                    <Wrench className="w-4 h-4 text-[var(--stator-fg-muted)] shrink-0" />
                    <div className="min-w-0 leading-tight">
                      <div className="text-sm font-semibold font-mono tabular-nums text-[var(--stator-fg)]">
                        28+
                      </div>
                      <div className="text-[11px] text-[var(--stator-fg-muted)] truncate">
                        Local Tools
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] px-3 py-2.5">
                    <ShieldCheck className="w-4 h-4 text-[var(--stator-fg-muted)] shrink-0" />
                    <div className="min-w-0 leading-tight">
                      <div className="text-sm font-semibold font-mono tabular-nums text-[var(--stator-fg)]">
                        0 B
                      </div>
                      <div className="text-[11px] text-[var(--stator-fg-muted)] truncate">
                        Uploaded
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 rounded-xl border border-[var(--stator-border)] bg-[var(--stator-surface)] px-3 py-2.5">
                    <WifiOff className="w-4 h-4 text-[var(--stator-fg-muted)] shrink-0" />
                    <div className="min-w-0 leading-tight">
                      <div className="text-sm font-semibold font-mono tabular-nums text-[var(--stator-fg)]">
                        100%
                      </div>
                      <div className="text-[11px] text-[var(--stator-fg-muted)] truncate">
                        Offline PWA
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Motion-with-Cursor Studio Showcase Reel */}
              <div className="lg:col-span-7 flex flex-col">
                <StudioShowcaseReel onLaunch={(target) => onLaunchStudio(target)} />
              </div>
            </div>
          </div>
        </section>

        {/* ACTS II–IV: BENTO, PRIVACY PROOF, FORMATS MATRIX & FAQ */}
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-10 py-20 sm:py-24">
          <LandingSections onLaunch={(target) => onLaunchStudio(target)} />

          {/* Final Calm Conversion Band */}
          <ScrollReveal className="mt-20 sm:mt-24">
            <div className="rounded-2xl border border-[var(--stator-border)] bg-[var(--stator-surface)] px-6 sm:px-10 py-9 sm:py-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 stator-surface-elevated">
              <div className="space-y-1.5 max-w-xl">
                <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                  No accounts · Zero uploads · MIT
                </div>
                <h2
                  className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--stator-fg)]"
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
                  <ArrowRight className="w-4 h-4" />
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
      <footer className="border-t border-[var(--stator-border)] bg-[var(--stator-surface)]">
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
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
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
