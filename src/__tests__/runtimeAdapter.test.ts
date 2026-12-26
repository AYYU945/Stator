import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  NATIVE_INPUT_PLACEHOLDER,
  NATIVE_OUTPUT_PLACEHOLDER,
  buildOutputPathPreview,
  checkForDesktopUpdate,
  classifyMcpStatusLabel,
  exportFilesToDirectory,
  formatBytesCompact,
  formatFfmpegEta,
  formatProgressSummary,
  getDesktopDiagnostics,
  installDesktopUpdate,
  isDesktopPreviewMode,
  isDesktopRuntime,
  openAgentHandoffFile,
  pickExportDirectory,
  prepareNativeFfmpegArgs,
  shouldLoadDesktopWorkstation,
  syncServiceWorkerForRuntime,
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

  it('strictly restricts desktop preview mode to localhost', () => {
    vi.stubGlobal('window', {
      location: { hostname: 'localhost', search: '?statorDesktopPreview=1' },
    });
    expect(isDesktopPreviewMode()).toBe(true);
    expect(shouldLoadDesktopWorkstation()).toBe(true);

    vi.stubGlobal('window', {
      location: { hostname: '127.0.0.1', search: '?statorDesktopPreview=1' },
    });
    expect(isDesktopPreviewMode()).toBe(true);

    vi.stubGlobal('window', {
      location: { hostname: 'ayyu945.github.io', search: '?statorDesktopPreview=1' },
    });
    expect(isDesktopPreviewMode()).toBe(false);
    expect(shouldLoadDesktopWorkstation()).toBe(false);
  });

  it('formats FFmpeg progress, ETA, output templates, and MCP client statuses', () => {
    expect(formatBytesCompact(0)).toBe('0 B');
    expect(formatBytesCompact(1536)).toBe('1.5 KB');
    expect(formatBytesCompact(2_621_440)).toBe('2.5 MB');
    expect(formatFfmpegEta(50, 5000)).toBe('ETA 5s');
    expect(formatFfmpegEta(25, 30000)).toBe('ETA 1m 30s');
    expect(formatFfmpegEta(null, 5000)).toBe('ETA --');

    expect(
      formatProgressSummary(
        { jobId: 'j1', fps: 60.4, speed: '2.5x', outTimeMs: 4000, percent: 40 },
        4000
      )
    ).toBe('40.0% | 60.4 fps | 2.5x | ETA 6s');

    expect(classifyMcpStatusLabel('active_now')).toBe('Active Now');
    expect(classifyMcpStatusLabel('configured_idle')).toBe('Configured (Idle)');
    expect(classifyMcpStatusLabel('path_issue')).toBe('Path Issue');
    expect(classifyMcpStatusLabel('not_configured')).toBe('Not Configured');

    expect(
      buildOutputPathPreview('{dir}/out/{name}.{ext}', 'C:\\media\\clip.mov', 'mp4')
    ).toBe('C:/media/out/clip.mp4');
  });

  it('safely no-ops desktop updater helpers outside Tauri runtime', async () => {
    expect(await checkForDesktopUpdate()).toEqual({
      available: false,
      version: null,
      currentVersion: null,
      body: null,
      date: null,
    });
    expect(await installDesktopUpdate()).toBe(false);
  });

  it('disables and unregisters service workers on Tauri desktop without deleting user caches', async () => {
    const unregister = vi.fn().mockResolvedValue(true);
    const register = vi.fn().mockResolvedValue({});
    const deleteCache = vi.fn().mockResolvedValue(true);

    vi.stubGlobal('window', {
      isTauri: true,
      __TAURI_INTERNALS__: { invoke: vi.fn() },
    });
    vi.stubGlobal('navigator', {
      serviceWorker: {
        getRegistrations: vi.fn().mockResolvedValue([{ unregister }]),
        register,
      },
    });
    vi.stubGlobal('caches', {
      keys: vi.fn().mockResolvedValue([
        'workbox-precache-v2-http://tauri.localhost/',
        'stator-wasm-binaries-v1',
        'user-custom-cache',
      ]),
      delete: deleteCache,
    });

    const outcome = await syncServiceWorkerForRuntime(true, '/');
    expect(outcome).toBe('unregistered');
    expect(unregister).toHaveBeenCalledTimes(1);
    expect(register).not.toHaveBeenCalled();
    expect(deleteCache).toHaveBeenCalledWith('workbox-precache-v2-http://tauri.localhost/');
    expect(deleteCache).toHaveBeenCalledWith('stator-wasm-binaries-v1');
    expect(deleteCache).not.toHaveBeenCalledWith('user-custom-cache');
  });

  it('registers the service worker on Web Studio in production', async () => {
    const register = vi.fn().mockResolvedValue({});
    vi.stubGlobal('window', {
      addEventListener: vi.fn(),
    });
    vi.stubGlobal('document', { readyState: 'complete' });
    vi.stubGlobal('navigator', {
      serviceWorker: {
        getRegistrations: vi.fn().mockResolvedValue([]),
        register,
      },
    });

    const outcome = await syncServiceWorkerForRuntime(true, '/Stator/');
    expect(outcome).toBe('registered');
    expect(register).toHaveBeenCalledWith('/Stator/sw.js');
  });
});
