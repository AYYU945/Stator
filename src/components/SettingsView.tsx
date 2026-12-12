import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Palette,
  Sliders,
  Cpu,
  HardDrive,
  Accessibility,
  RotateCcw,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Code2,
  ExternalLink,
  Volume2,
  Check,
} from 'lucide-react';
import { StatorSettings } from '../types/settings.ts';
import { ThemeMode } from '../lib/theme.ts';
import { probeBrowserCapabilities, BrowserCapabilitiesReport } from '../utils/capabilities.ts';
import { getProjectStorageFootprint } from '../utils/projectStorage.ts';
import { formatFileSize } from '../types/queue.ts';
import { getStoredGlobalPreset, saveGlobalPreset } from '../lib/presets.ts';
import {
  LegalRoute,
  STATOR_ISSUES_URL,
  STATOR_LICENSE_URL,
  STATOR_RELEASES_URL,
  STATOR_REPO_URL,
  STATOR_THIRD_PARTY_NOTICES_URL,
  STATOR_VERSION,
} from '../lib/links.ts';
import { STATOR_TRANSITION } from '../lib/motion.ts';
import { playUiSound } from '../lib/uiSound.ts';
import { PrecisionSlider, SegmentedControl, ToggleSwitch } from './ui/Primitives.tsx';

export interface SettingsViewProps {
  settings: StatorSettings;
  onUpdateSettings: (patch: Partial<StatorSettings>) => void;
  onResetSettings: () => void;
  theme: ThemeMode;
  onThemeChange: (mode: ThemeMode) => void;
  ephemeralMode: boolean;
  onToggleEphemeralMode: (enabled: boolean) => void;
  onWipeAllData: () => void;
  onToast: (msg: string) => void;
  onNavigateLegal?: (route: Exclude<LegalRoute, 'none'>) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onResetSettings,
  theme,
  onThemeChange,
  ephemeralMode,
  onToggleEphemeralMode,
  onWipeAllData,
  onToast,
  onNavigateLegal,
}) => {
  const [caps, setCaps] = useState<BrowserCapabilitiesReport | null>(null);
  const [footprint, setFootprint] = useState<{
    projectCount: number;
    cachedAssetBytes: number;
    cachedAssetCount: number;
  } | null>(null);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const saveTimerRef = React.useRef<number | null>(null);

  useEffect(() => {
    probeBrowserCapabilities().then(setCaps);
    getProjectStorageFootprint().then(setFootprint);
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const updateSettingsWithFeedback = (patch: Partial<StatorSettings>) => {
    onUpdateSettings(patch);
    setJustSaved(true);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => setJustSaved(false), 2000);
  };

  const requestPersistentStorage = async () => {
    if (!navigator.storage?.persist) {
      onToast('Persistent storage API is not exposed in this browser.');
      return;
    }
    const granted = await navigator.storage.persist();
    onToast(
      granted
        ? 'Browser granted persistent local storage protection'
        : 'Browser kept best-effort storage policy'
    );
    probeBrowserCapabilities().then(setCaps);
  };

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[var(--stator-border)]">
        <div>
          <p className="text-xs font-medium text-[var(--stator-fg-muted)] mb-1">
            Local workspace preferences
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--stator-fg)]">Settings</h1>
          <p className="text-xs sm:text-sm text-[var(--stator-fg-muted)] mt-1">
            Configure themes, studio layout defaults, naming templates, worker concurrency, and local IndexedDB privacy.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <AnimatePresence>
            {justSaved && (
              <motion.span
                initial={{ opacity: 0, y: 2 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -2 }}
                transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--stator-success-soft)] text-[var(--stator-success)] text-xs font-medium"
              >
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>Saved locally</span>
              </motion.span>
            )}
          </AnimatePresence>
          <button
            type="button"
            onClick={() => {
              onResetSettings();
              onThemeChange('system');
              onToast('Restored default Stator settings');
            }}
            className="h-9 px-3.5 rounded-lg bg-[var(--stator-surface)] hover:bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition-all active:scale-[0.98]"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
        </div>
      </div>

      {/* 1. Appearance */}
      <section className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-5 space-y-4 stator-surface-elevated">
        <h3 className="text-sm font-medium text-[var(--stator-fg)] flex items-center gap-2">
          <Palette className="w-4 h-4 text-[var(--stator-fg-muted)]" />
          <span>Appearance &amp; Interface</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <span className="block text-xs font-medium text-[var(--stator-fg)] mb-1.5">
              Color Theme
            </span>
            <SegmentedControl<ThemeMode>
              layoutId="settings-theme-mode"
              size="md"
              fullWidth
              ariaLabel="Color Theme"
              value={theme}
              onChange={(next) => {
                onThemeChange(next);
                updateSettingsWithFeedback({ theme: next });
              }}
              options={[
                { value: 'system', label: 'System' },
                { value: 'light', label: 'Ivory' },
                { value: 'dark', label: 'Graphite' },
              ]}
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-[var(--stator-fg)] mb-1.5">
              Interface Density
            </span>
            <SegmentedControl<'comfortable' | 'compact'>
              layoutId="settings-density-mode"
              size="md"
              fullWidth
              ariaLabel="Interface Density"
              value={settings.density}
              onChange={(next) => updateSettingsWithFeedback({ density: next })}
              options={[
                { value: 'comfortable', label: 'Comfortable' },
                { value: 'compact', label: 'Compact' },
              ]}
            />
          </div>

          <div>
            <label htmlFor="stator-fontscale-select" className="block text-xs font-medium text-[var(--stator-fg)] mb-1.5">
              UI Font Scale
            </label>
            <select
              id="stator-fontscale-select"
              value={settings.fontScale}
              onChange={(e) => updateSettingsWithFeedback({ fontScale: Number(e.target.value) as any })}
              className="w-full h-10 px-2.5 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)] cursor-pointer"
            >
              <option value={95}>95%</option>
              <option value={100}>100% (Default)</option>
              <option value={105}>105%</option>
              <option value={110}>110% (Large)</option>
            </select>
          </div>
        </div>
      </section>

      {/* 2. Studio & Conversion Defaults */}
      <section className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-5 space-y-4 stator-surface-elevated">
        <h3 className="text-sm font-medium text-[var(--stator-fg)] flex items-center gap-2">
          <Sliders className="w-4 h-4 text-[var(--stator-fg-muted)]" />
          <span>Studio &amp; Conversion Defaults</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label htmlFor="stator-filename-template" className="block text-xs font-medium text-[var(--stator-fg)] mb-1.5">
              Default Output Filename Template
            </label>
            <input
              id="stator-filename-template"
              type="text"
              value={settings.filenameTemplate}
              onChange={(e) => updateSettingsWithFeedback({ filenameTemplate: e.target.value })}
              placeholder="{name}"
              className="w-full h-9 px-3 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs font-mono text-[var(--stator-fg)]"
            />
            <p className="text-[11px] text-[var(--stator-fg-subtle)] mt-1">
              Tokens: <code>{'{name}'}</code>, <code>{'{format}'}</code>, <code>{'{res}'}</code>
            </p>
          </div>

          <div>
            <label htmlFor="stator-compression-goal" className="block text-xs font-medium text-[var(--stator-fg)] mb-1.5">
              Default Compression Goal
            </label>
            <select
              id="stator-compression-goal"
              value={settings.defaultCompressionGoal}
              onChange={(e) => updateSettingsWithFeedback({ defaultCompressionGoal: e.target.value as any })}
              className="w-full h-9 px-2.5 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
            >
              <option value="smaller">Smaller File</option>
              <option value="balanced">Balanced (Recommended)</option>
              <option value="highest">Highest Quality</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[var(--stator-border)]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--stator-fg)]">Autosave Local Projects</p>
              <p className="text-[11px] text-[var(--stator-fg-subtle)]">
                Persist project edits &amp; presets to IndexedDB automatically
              </p>
            </div>
            <ToggleSwitch
              checked={settings.autosaveProjects}
              onChange={(v) => updateSettingsWithFeedback({ autosaveProjects: v })}
              ariaLabel="Autosave local projects"
            />
          </div>

          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--stator-fg)]">Checkerboard Transparency Grid</p>
              <p className="text-[11px] text-[var(--stator-fg-subtle)]">
                Show alpha grid behind transparent PNG/WebP previews
              </p>
            </div>
            <ToggleSwitch
              checked={settings.showCheckerboardDefault}
              onChange={(v) => updateSettingsWithFeedback({ showCheckerboardDefault: v })}
              ariaLabel="Show alpha checkerboard grid"
            />
          </div>

          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--stator-fg)]">Strip EXIF &amp; Container Metadata</p>
              <p className="text-[11px] text-[var(--stator-fg-subtle)]">
                Default privacy hygiene on newly added images and video
              </p>
            </div>
            <ToggleSwitch
              checked={settings.defaultStripMetadata}
              onChange={(v) => {
                updateSettingsWithFeedback({ defaultStripMetadata: v });
                saveGlobalPreset({ ...getStoredGlobalPreset(), stripExif: v });
              }}
              ariaLabel="Strip EXIF and container metadata by default"
            />
          </div>

          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--stator-fg)]">Normalize Audio (-16 LUFS)</p>
              <p className="text-[11px] text-[var(--stator-fg-subtle)]">
                Apply EBU R128 loudness normalization by default on A/V files
              </p>
            </div>
            <ToggleSwitch
              checked={settings.defaultNormalizeAudio}
              onChange={(v) => updateSettingsWithFeedback({ defaultNormalizeAudio: v })}
              ariaLabel="Normalize audio to -16 LUFS by default"
            />
          </div>
        </div>
      </section>

      {/* 4. Performance & Hardware Probes */}
      <section className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-5 space-y-4 stator-surface-elevated">
        <h3 className="text-sm font-medium text-[var(--stator-fg)] flex items-center gap-2">
          <Cpu className="w-4 h-4 text-[var(--stator-fg-muted)]" />
          <span>Local Workers &amp; Browser Capabilities</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label htmlFor="stator-video-engine" className="block text-xs font-medium text-[var(--stator-fg)] mb-1.5">
              Video Processing Engine
            </label>
            <select
              id="stator-video-engine"
              value={settings.preferredVideoEngine || 'auto'}
              onChange={(e) =>
                updateSettingsWithFeedback({
                  preferredVideoEngine: e.target.value as 'auto' | 'webcodecs' | 'ffmpeg',
                })
              }
              className="w-full h-9 px-2.5 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)] cursor-pointer"
            >
              <option value="auto">Auto (WebCodecs + FFmpeg fallback)</option>
              <option value="webcodecs">Prefer WebCodecs</option>
              <option value="ffmpeg">FFmpeg WASM Only</option>
            </select>
          </div>
          <div>
            <label htmlFor="stator-max-workers" className="block text-xs font-medium text-[var(--stator-fg)] mb-1.5">
              Max Parallel Image Workers (<span className="font-mono tabular-nums">{settings.maxImageWorkers}</span>)
            </label>
            <PrecisionSlider
              id="stator-max-workers"
              min={1}
              max={4}
              value={settings.maxImageWorkers}
              defaultValueForReset={3}
              onChange={(nextVal) => updateSettingsWithFeedback({ maxImageWorkers: nextVal })}
              className="w-full"
            />
          </div>
          <div>
            <label htmlFor="stator-cache-threshold" className="block text-xs font-medium text-[var(--stator-fg)] mb-1.5">
              Per-Asset Local Cache Threshold (<span className="font-mono tabular-nums">{settings.cacheSmallMediaThresholdMb} MB</span>)
            </label>
            <PrecisionSlider
              id="stator-cache-threshold"
              min={5}
              max={60}
              step={5}
              value={settings.cacheSmallMediaThresholdMb}
              defaultValueForReset={20}
              onChange={(nextVal) => updateSettingsWithFeedback({ cacheSmallMediaThresholdMb: nextVal })}
              className="w-full"
            />
          </div>
        </div>

        {caps ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16 }}
            className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-[var(--stator-border)] text-[11px] font-mono"
          >
            {[
              { label: 'COOP/COEP MT', ok: caps.crossOriginIsolated && caps.sharedArrayBuffer },
              { label: 'OffscreenCanvas', ok: caps.offscreenCanvas },
              { label: 'WebP Encode', ok: caps.webpEncode },
              { label: 'AVIF Encode', ok: caps.avifEncode },
              { label: 'WebCodecs Video', ok: caps.webCodecsVideo },
              { label: 'Folder Picker', ok: caps.fileSystemAccess },
              { label: `${caps.hardwareConcurrency} CPU Threads`, ok: true },
              { label: caps.storagePersisted ? 'Storage Persisted' : 'Best-Effort Quota', ok: Boolean(caps.storagePersisted) },
            ].map((diag) => (
              <div
                key={diag.label}
                className="px-2.5 py-2 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] flex items-center gap-1.5"
              >
                {diag.ok ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--stator-success)] shrink-0" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-[var(--stator-fg-subtle)] shrink-0" />
                )}
                <span className="truncate text-[var(--stator-fg)]">{diag.label}</span>
              </div>
            ))}
          </motion.div>
        ) : (
          <div
            aria-label="Probing browser capabilities"
            className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-3 border-t border-[var(--stator-border)]"
          >
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="h-8 rounded-lg stator-skeleton border border-[var(--stator-border)]"
              />
            ))}
          </div>
        )}
      </section>

      {/* 5. Storage & Privacy */}
      <section className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-5 space-y-4 stator-surface-elevated">
        <h3 className="text-sm font-medium text-[var(--stator-fg)] flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-[var(--stator-fg-muted)]" />
          <span>Storage &amp; Privacy</span>
        </h3>

        <div className="flex items-center justify-between gap-4">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[var(--stator-success)] mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-semibold text-[var(--stator-fg)]">Ephemeral Privacy Mode</p>
              <p className="text-[11px] text-[var(--stator-fg-muted)]">
                Keep everything strictly in volatile RAM; never write conversion history or project caches to IndexedDB.
              </p>
            </div>
          </div>
          <ToggleSwitch
            checked={ephemeralMode}
            onChange={onToggleEphemeralMode}
            ariaLabel="Ephemeral Privacy Mode"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--stator-border)]">
          <div className="text-xs font-mono tabular-nums text-[var(--stator-fg-muted)]">
            {footprint ? (
              `${footprint.projectCount} saved projects · ${footprint.cachedAssetCount} cached blobs (${formatFileSize(
                footprint.cachedAssetBytes
              )})`
            ) : (
              <span
                aria-label="Calculating IndexedDB footprint"
                className="inline-block h-4 w-56 rounded stator-skeleton align-middle"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                playUiSound('click');
                void requestPersistentStorage();
              }}
              className="h-8 px-3 rounded-lg bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-xs font-medium text-[var(--stator-fg)] cursor-pointer transition-all duration-150 active:scale-[0.985]"
            >
              Request Persistent Storage
            </button>

            <AnimatePresence mode="wait" initial={false}>
              {confirmWipe ? (
                <motion.div
                  key="wipe-confirm"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={STATOR_TRANSITION.micro}
                  className="flex items-center gap-1.5"
                >
                  <button
                    type="button"
                    onClick={() => {
                      playUiSound('subtleError');
                      onWipeAllData();
                      setConfirmWipe(false);
                      getProjectStorageFootprint().then(setFootprint);
                    }}
                    className="h-8 px-3 rounded-lg bg-[#9B2C3E] hover:bg-[#822333] text-white text-xs font-medium cursor-pointer transition-colors"
                  >
                    Confirm Full Wipe
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      playUiSound('tick');
                      setConfirmWipe(false);
                    }}
                    className="h-8 px-2.5 rounded-lg bg-[var(--stator-surface-2)] text-xs text-[var(--stator-fg)] cursor-pointer"
                  >
                    Cancel
                  </button>
                </motion.div>
              ) : (
                <motion.button
                  key="wipe-trigger"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={STATOR_TRANSITION.micro}
                  type="button"
                  onClick={() => {
                    playUiSound('tick');
                    setConfirmWipe(true);
                  }}
                  className="h-8 px-3 rounded-lg bg-[var(--stator-danger-soft)] border border-[var(--stator-danger)]/35 text-xs font-medium text-[var(--stator-danger)] cursor-pointer"
                >
                  Wipe All Local Data
                </motion.button>
              )}
            </AnimatePresence>
          </div>
        </div>
      </section>

      {/* 6. Motion, Sound & Accessibility */}
      <section className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-5 space-y-4 stator-surface-elevated">
        <h3 className="text-sm font-medium text-[var(--stator-fg)] flex items-center gap-2">
          <Accessibility className="w-4 h-4 text-[var(--stator-fg-muted)]" />
          <span>Motion, Sound &amp; Accessibility</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
          <div>
            <span className="block text-xs font-medium text-[var(--stator-fg)] mb-1.5">
              Motion Preference
            </span>
            <SegmentedControl<'system' | 'full' | 'reduced'>
              layoutId="settings-motion-pref"
              size="md"
              fullWidth
              ariaLabel="Motion Preference"
              value={settings.motionPreference}
              onChange={(next) => updateSettingsWithFeedback({ motionPreference: next })}
              options={[
                { value: 'system', label: 'System' },
                { value: 'full', label: 'Full Motion' },
                { value: 'reduced', label: 'Reduced' },
              ]}
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 md:pt-5">
            <div>
              <p className="text-xs font-medium text-[var(--stator-fg)]">High-Contrast Keyboard Focus</p>
              <p className="text-[11px] text-[var(--stator-fg-subtle)]">
                Enhance focus outlines across all controls (Ctrl/Cmd+K palette always active)
              </p>
            </div>
            <ToggleSwitch
              checked={settings.highContrastFocus}
              onChange={(v) => updateSettingsWithFeedback({ highContrastFocus: v })}
              ariaLabel="High-contrast keyboard focus outlines"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-[var(--stator-border)]">
          <div className="flex items-start gap-2.5">
            <Volume2 className="w-4 h-4 text-[var(--stator-fg-muted)] mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-medium text-[var(--stator-fg)]">
                Subtle UI Sounds <span className="font-mono text-[10px] text-[var(--stator-fg-subtle)] ml-1">(Muted by default)</span>
              </p>
              <p className="text-[11px] text-[var(--stator-fg-subtle)]">
                Synthesize soft local Web Audio clicks on toggles, detents, and completed conversions — zero external audio files.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {settings.uiSoundsEnabled && (
              <button
                type="button"
                onClick={() => playUiSound('success', true)}
                className="h-7 px-2.5 rounded-md bg-[var(--stator-surface-2)] hover:bg-[var(--stator-border)] border border-[var(--stator-border-control)] text-[11px] font-medium text-[var(--stator-fg)] cursor-pointer transition-colors"
              >
                Preview Chime
              </button>
            )}
            <ToggleSwitch
              checked={settings.uiSoundsEnabled}
              silent
              onChange={(next) => {
                updateSettingsWithFeedback({ uiSoundsEnabled: next });
                if (next) {
                  playUiSound('click', true);
                }
              }}
              ariaLabel="Subtle UI sounds"
            />
          </div>
        </div>
      </section>

      {/* 7. Open Source, License & Legal */}
      <section className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-5 space-y-3 stator-surface-elevated">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium text-[var(--stator-fg)] flex items-center gap-2">
            <Code2 className="w-4 h-4 text-[var(--stator-fg-muted)]" />
            <span>Open Source, License &amp; Legal</span>
          </h3>
          <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
            Stator v{STATOR_VERSION} · MIT License
          </span>
        </div>

        <p className="text-xs text-[var(--stator-fg-muted)]">
          Free, open-source software running locally in your browser. Inspect source code, review
          codec attributions, or report issues on GitHub.
        </p>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs">
          <a
            href={STATOR_REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-[var(--stator-fg)] hover:opacity-80 underline underline-offset-4"
          >
            <span>AYYU945/Stator</span>
            <ExternalLink className="w-3 h-3" />
          </a>
          <a
            href={STATOR_RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] underline underline-offset-4"
          >
            Releases
          </a>
          <a
            href={STATOR_ISSUES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] underline underline-offset-4"
          >
            Report a Bug
          </a>
          <a
            href={STATOR_LICENSE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] underline underline-offset-4"
          >
            MIT License
          </a>
          <a
            href={STATOR_THIRD_PARTY_NOTICES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] underline underline-offset-4"
          >
            Third-Party Notices
          </a>
          {onNavigateLegal && (
            <>
              <button
                type="button"
                onClick={() => onNavigateLegal('privacy')}
                className="text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] underline underline-offset-4 cursor-pointer"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => onNavigateLegal('terms')}
                className="text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] underline underline-offset-4 cursor-pointer"
              >
                Software Terms &amp; License
              </button>
              <button
                type="button"
                onClick={() => onNavigateLegal('dmca')}
                className="text-[var(--stator-fg-muted)] hover:text-[var(--stator-fg)] underline underline-offset-4 cursor-pointer"
              >
                Copyright &amp; DMCA Notice
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  );
};
