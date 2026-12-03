/**
 * Stator Micro-Acoustic Engine (Web Audio API)
 *
 * 100% local procedural sound synthesis — zero external audio assets, zero network calls.
 * Strictly muted by default (enabled only when the user opts in via Settings).
 */

export type UiSoundCue = 'tick' | 'click' | 'success' | 'subtleError';

let soundsEnabled = false;
let sharedCtx: AudioContext | null = null;
let lastTickMs = 0;

export function setUiSoundsEnabled(enabled: boolean): void {
  soundsEnabled = Boolean(enabled);
}

export function isUiSoundsEnabled(): boolean {
  return soundsEnabled;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === 'suspended') {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

/**
 * Play a subtle, studio-grade tactile acoustic cue.
 * Pass `force = true` only when previewing the sound directly inside Settings.
 */
export function playUiSound(cue: UiSoundCue, force = false): void {
  if (!force && !soundsEnabled) return;

  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  // Throttle rapid ticks (e.g. keyboard stepping or quick drags)
  if (cue === 'tick' && nowMs - lastTickMs < 42) return;
  if (cue === 'tick') lastTickMs = nowMs;

  const ctx = getAudioContext();
  if (!ctx) return;

  const t = ctx.currentTime;

  try {
    if (cue === 'tick') {
      // Soft damped mechanical detent (toggles, segmented controls, tabs)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, t);
      osc.frequency.exponentialRampToValueAtTime(360, t + 0.022);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.032, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.026);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.03);
      return;
    }

    if (cue === 'click') {
      // Crisp studio commit click (preset applied, snapshot saved, slider release)
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, t);
      osc.frequency.exponentialRampToValueAtTime(240, t + 0.036);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.045, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.042);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.048);
      return;
    }

    if (cue === 'success') {
      // Warm restrained two-note fifth interval on conversion / benchmark completion
      const notes = [523.25, 783.99]; // C5 -> G5
      notes.forEach((freq, i) => {
        const start = t + i * 0.055;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(i === 0 ? 0.036 : 0.042, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.21);
      });
      return;
    }

    if (cue === 'subtleError') {
      // Soft muted low thud for destructive confirmations or errors
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(210, t);
      osc.frequency.exponentialRampToValueAtTime(125, t + 0.085);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.045, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.095);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.11);
    }
  } catch {
    // Never interrupt UI interactions if audio hardware is unavailable
  }
}
