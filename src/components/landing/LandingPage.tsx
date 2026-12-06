import React, { useState } from 'react';
import { ArrowRight, Menu, Moon, Sun, X } from 'lucide-react';
import { StudioShowcaseReel } from './StudioShowcaseReel.tsx';
import { LandingSections } from './LandingSections.tsx';
import { LandingLaunchTarget } from './landingData.ts';
import { LegalRoute, STATOR_REPO_URL } from '../../lib/links.ts';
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

          {/* Zone 3: 1 Primary CTA Action (+ mobile menu trigger on narrow viewports) */}
          <div className="flex items-center gap-2 shrink-0">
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

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-[var(--stator-border)] bg-[var(--stator-surface)] px-5 py-4 space-y-2">
          {NAV_LINKS.map((link) => (
            <button
              key={link.href}
              type="button"
              onClick={() => scrollToSection(link.href)}
              className="block w-full text-left py-2 text-sm font-medium text-[var(--stator-fg)] hover:text-[var(--stator-fg-muted)] cursor-pointer"
            >
              {link.label}
            </button>
          ))}
        </div>
      )}

      <SectionProgressBar className="top-16" />

      {/* =====================================================================
          MAIN EDITORIAL CONTENT
         ===================================================================== */}
      <main id="top" className="flex-1">
        {/* ACT I: HERO PROPOSITION + MOTION-WITH-CURSOR STUDIO SHOWCASE REEL */}
        <section className="relative overflow-hidden border-b border-[var(--stator-border)]">
          <div
            aria-hidden="true"
            className="absolute inset-0 stator-grid-backdrop pointer-events-none opacity-75"
          />

          <div className="relative max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-10 pt-10 sm:pt-14 lg:pt-16 pb-12 sm:pb-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch gap-8 lg:gap-10">
              {/* Left Column: Launch-to-Work Proposition */}
              <div className="lg:col-span-5 flex flex-col justify-between gap-8 py-1">
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--stator-fg-muted)]">
                    <span>Local Browser Workstation</span>
                    <span aria-hidden="true">·</span>
                    <span>Zero Uploads</span>
                    <span aria-hidden="true">·</span>
                    <span>MIT Open Source</span>
                  </div>

                  <HeroWordReveal
                    as="h1"
                    text="Launch the studio. Edit everything locally."
                    className="text-[clamp(2.35rem,3.8vw,3.55rem)] font-semibold tracking-tight text-[var(--stator-fg)] leading-[1.06] max-w-[15ch]"
                  />

                  <p className="text-[15px] sm:text-[16px] leading-relaxed text-[var(--stator-fg-muted)] max-w-[44ch]">
                    Stator unifies video transcoding, color grading, screenshot markup, 10-band audio mastering, and PDF signing inside one private workstation. Launch the Studio to import your files and start working—every byte stays on your machine.
                  </p>

                  {/* Single Decisive Primary CTA + Quiet Sample Action */}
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
                      Launch with sample media
                    </button>
                  </div>
                </div>

                {/* Calm 3-Step Studio Workflow Sequence */}
                <div className="pt-6 border-t border-[var(--stator-border)] grid grid-cols-3 gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="font-mono tabular-nums text-[var(--stator-fg-muted)]">01.</div>
                    <div className="font-medium text-[var(--stator-fg)]">Launch Studio</div>
                    <p className="text-[var(--stator-fg-muted)] leading-relaxed">
                      Enter the full workspace in one click.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="font-mono tabular-nums text-[var(--stator-fg-muted)]">02.</div>
                    <div className="font-medium text-[var(--stator-fg)]">Work Locally</div>
                    <p className="text-[var(--stator-fg-muted)] leading-relaxed">
                      Switch across all 6 labs seamlessly.
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="font-mono tabular-nums text-[var(--stator-fg-muted)]">03.</div>
                    <div className="font-medium text-[var(--stator-fg)]">Export Offline</div>
                    <p className="text-[var(--stator-fg-muted)] leading-relaxed">
                      Save clean files with zero uploads.
                    </p>
                  </div>
                </div>
              </div>

              {/* Right Column: Motion-with-Cursor Studio Showcase Reel */}
              <div className="lg:col-span-7 flex flex-col">
                <StudioShowcaseReel onLaunch={(target) => onLaunchStudio(target)} />
              </div>
            </div>

            {/* Full-Width Proof Metric Strip Below Hero Split */}
            <div className="mt-10 sm:mt-12 pt-8 border-t border-[var(--stator-border)] grid grid-cols-2 lg:grid-cols-4 gap-6">
              <div>
                <div className="text-2xl font-semibold font-mono tabular-nums text-[var(--stator-fg)]">
                  6
                </div>
                <div className="text-xs text-[var(--stator-fg-muted)] mt-1">
                  Unified workspaces sharing one live media tray
                </div>
              </div>
              <div>
                <div className="text-2xl font-semibold font-mono tabular-nums text-[var(--stator-fg)]">
                  28+
                </div>
                <div className="text-xs text-[var(--stator-fg-muted)] mt-1">
                  Built-in media, design, audio, PDF & QA tools
                </div>
              </div>
              <div>
                <div className="text-2xl font-semibold font-mono tabular-nums text-[var(--stator-fg)]">
                  0 B
                </div>
                <div className="text-xs text-[var(--stator-fg-muted)] mt-1">
                  Bytes transmitted to any external server
                </div>
              </div>
              <div>
                <div className="text-2xl font-semibold font-mono tabular-nums text-[var(--stator-fg)]">
                  100%
                </div>
                <div className="text-xs text-[var(--stator-fg-muted)] mt-1">
                  Local WebCodecs, WASM & offline-ready PWA
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ACTS II–IV: BENTO, PRIVACY PROOF, FORMATS MATRIX & FAQ */}
        <div className="max-w-[1360px] mx-auto px-5 sm:px-8 lg:px-10 py-20 sm:py-24">
          <LandingSections onLaunch={(target) => onLaunchStudio(target)} />

          {/* Final Calm Conversion Band */}
          <ScrollReveal className="mt-24 sm:mt-28">
            <div className="rounded-2xl border border-[var(--stator-border)] bg-[var(--stator-surface)] px-6 sm:px-10 py-10 sm:py-12 flex flex-col lg:flex-row lg:items-center justify-between gap-6 stator-surface-elevated">
              <div className="space-y-2 max-w-xl">
                <div className="text-xs font-mono text-[var(--stator-fg-muted)]">
                  Ready when you are · No sign-up · No watermarks
                </div>
                <h2
                  className="text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--stator-fg)]"
                  style={{ textWrap: 'balance' }}
                >
                  Launch Stator Studio to start working on your media.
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
                  Open Sample Session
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
