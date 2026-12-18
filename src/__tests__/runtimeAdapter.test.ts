import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  NATIVE_INPUT_PLACEHOLDER,
  NATIVE_OUTPUT_PLACEHOLDER,
  exportFilesToDirectory,
  getDesktopDiagnostics,
  isDesktopRuntime,
  openAgentHandoffFile,
  pickExportDirectory,
  prepareNativeFfmpegArgs,
} from '../lib/runtimeAdapter.ts';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('runtimeAdapter', () => {
  it('safely falls back outside Tauri desktop runtime', async () => {
    expect(isDesktopRuntime()).toBe(false);
    expect(await getDesktopDiagnostics(true)).toBeNull();
    expect(await pickExportDirectory()).toBeNull();
    expect(await openAgentHandoffFile()).toBeNull();
    await expect(
      exportFilesToDirectory('/tmp', [{ filename: 'a.png', bytes: new Uint8Array([1]) }])
    ).rejects.toThrow(/unavailable in web browser runtime/i);
  });

  it('detects Tauri runtime and routes IPC invoke calls cleanly', async () => {
    const mockInvoke = vi.fn().mockResolvedValue({
      platform: 'windows',
      arch: 'x86_64',
      cpuCores: 12,
      appVersion: '2.0.0',
      nativeFfmpegAvailable: true,
      nativeFfmpegPath: 'ffmpeg',
      nativeFfmpegVersion: 'ffmpeg version 7.0',
    });

    vi.stubGlobal('window', {
      isTauri: true,
      __TAURI_INTERNALS__: { invoke: mockInvoke },
    });

    expect(isDesktopRuntime()).toBe(true);
    const diag = await getDesktopDiagnostics(true);
    expect(diag?.nativeFfmpegAvailable).toBe(true);
    expect(diag?.appVersion).toBe('2.0.0');
    expect(mockInvoke).toHaveBeenCalledWith('get_desktop_diagnostics', {}, undefined);
  });

  it('rewrites single-file FFmpeg args and rejects sidecar inputs', () => {
    const ok = prepareNativeFfmpegArgs(
      ['-i', 'input_1.mov', '-c:v', 'libx264', 'output_1.mp4'],
      'input_1.mov',
      'output_1.mp4'
    );
    expect(ok).toEqual([
      '-i',
      NATIVE_INPUT_PLACEHOLDER,
      '-c:v',
      'libx264',
      NATIVE_OUTPUT_PLACEHOLDER,
    ]);

    const sidecar = prepareNativeFfmpegArgs(
      ['-i', 'input_1.mp4', '-i', 'wm_1.png', '-filter_complex', 'overlay', 'output_1.mp4'],
      'input_1.mp4',
      'output_1.mp4'
    );
    expect(sidecar).toBeNull();
  });
});
