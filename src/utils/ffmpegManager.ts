import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import JSZip from 'jszip';
import { calculateReductionBadge } from './converter.ts';
import { PresetSettings, StreamMetadataSummary } from '../types/queue.ts';
import {
  buildFFmpegTranscodeArgs,
  buildGifOptimizeArgs,
  buildNormalizedConcatArgs,
  buildRepairMediaArgs,
  computeTelemetryStats,
  parseFFmpegStreamMetadata,
} from './ffmpegArgs.ts';
import { buildOutputFilename, verifyOutputBlob } from './formatCapabilities.ts';
import { sanitizeFfmpegExtension } from './mediaSecurity.ts';
import { serializeCuesToSrt } from './subtitles.ts';
import { hasActiveWatermark, renderWatermarkOverlayPng } from './watermarkRenderer.ts';
import {
  cullDuplicateAnimationFrames,
  DecodedAnimationFrame,
  extractFramesWithImageDecoder,
} from './spriteAndFrameTools.ts';
import {
  getDesktopDiagnostics,
  isDesktopRuntime,
  prepareNativeFfmpegArgs,
  transcodeWithNativeFfmpeg,
} from '../lib/runtimeAdapter.ts';

export type WasmStatus = 'loading' | 'active' | 'ready' | 'idle' | 'error';

export interface TranscodeTelemetry {
  speed?: string;
  eta?: string;
  workers?: number;
}

export type EngineLogSource = 'ffmpeg' | 'webcodecs' | 'codec' | 'system';
export type EngineLogLevel = 'info' | 'warn' | 'error';

export interface EngineLogEntry {
  id: number;
  ts: number;
  source: EngineLogSource;
  level: EngineLogLevel;
  message: string;
}

type WasmStatusListener = (status: WasmStatus) => void;
type WasmLoadProgressListener = (message: string | null) => void;
type EngineLogListener = (entries: EngineLogEntry[]) => void;

class FFmpegManager {
  private ffmpeg: FFmpeg | null = null;
  private status: WasmStatus = 'idle';
  private coreVariant: 'mt' | 'st' = 'st';
  private loadProgressText: string | null = null;
  private listeners: Set<WasmStatusListener> = new Set();
  private loadProgressListeners: Set<WasmLoadProgressListener> = new Set();
  private logListeners: Set<EngineLogListener> = new Set();
  private loadPromise: Promise<FFmpeg> | null = null;
  private cachedWasmBlobUrls: { mt?: string; st?: string } = {};
  private mutexChain: Promise<void> = Promise.resolve();
  private activeAbortReject: ((reason?: any) => void) | null = null;
  private logRingBuffer: string[] = [];
  private consoleLogs: EngineLogEntry[] = [];
  private logSeq = 1;
  private logFlushTimer: ReturnType<typeof setTimeout> | null = null;

  public subscribe(listener: WasmStatusListener): () => void {
    this.listeners.add(listener);
    listener(this.status);
    return () => this.listeners.delete(listener);
  }

  public subscribeLoadProgress(listener: WasmLoadProgressListener): () => void {
    this.loadProgressListeners.add(listener);
    listener(this.loadProgressText);
    return () => this.loadProgressListeners.delete(listener);
  }

  public subscribeLogs(listener: EngineLogListener): () => void {
    this.logListeners.add(listener);
    listener([...this.consoleLogs]);
    return () => this.logListeners.delete(listener);
  }

  private setStatus(status: WasmStatus) {
    this.status = status;
    this.listeners.forEach((listener) => listener(status));
  }

  private setLoadProgress(message: string | null) {
    if (this.loadProgressText === message) return;
    this.loadProgressText = message;
    this.loadProgressListeners.forEach((listener) => listener(message));
  }

  public getStatus(): WasmStatus {
    return this.status;
  }

  public getCoreVariant(): 'mt' | 'st' {
    return this.coreVariant;
  }

  public getAllocatedThreads(): number {
    if (this.coreVariant !== 'mt') return 1;
    if (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) {
      return Math.min(8, Math.max(2, navigator.hardwareConcurrency));
    }
    return 4;
  }

  public getLoadProgressText(): string | null {
    return this.loadProgressText;
  }

  public getRecentLogs(): string[] {
    return [...this.logRingBuffer];
  }

  public getLogEntries(): EngineLogEntry[] {
    return [...this.consoleLogs];
  }

  public clearLogs(): void {
    this.consoleLogs = [];
    this.logRingBuffer = [];
    if (this.logFlushTimer !== null) {
      clearTimeout(this.logFlushTimer);
      this.logFlushTimer = null;
    }
    this.logListeners.forEach((l) => l([]));
  }

  private scheduleLogEmit(): void {
    if (this.logListeners.size === 0 || this.logFlushTimer !== null) return;
    this.logFlushTimer = setTimeout(() => {
      this.logFlushTimer = null;
      if (this.logListeners.size === 0) return;
      const snapshot = [...this.consoleLogs];
      this.logListeners.forEach((l) => l(snapshot));
    }, 100);
  }

  public pushEngineLog(
    source: EngineLogSource,
    level: EngineLogLevel,
    message: string,
    throttled: boolean = false
  ): void {
    if (!message) return;
    const entry: EngineLogEntry = {
      id: this.logSeq++,
      ts: Date.now(),
      source,
      level,
      message,
    };
    this.consoleLogs.push(entry);
    if (this.consoleLogs.length > 400) {
      this.consoleLogs.shift();
    }
    if (this.logListeners.size === 0) return;
    if (throttled) {
      this.scheduleLogEmit();
    } else {
      const snapshot = [...this.consoleLogs];
      this.logListeners.forEach((l) => l(snapshot));
    }
  }

  private pushLog(message: string) {
    if (!message) return;
    this.logRingBuffer.push(message);
    if (this.logRingBuffer.length > 160) {
      this.logRingBuffer.shift();
    }
    const lower = message.toLowerCase();
    const level: EngineLogLevel =
      lower.includes('error') || lower.includes('failed') || lower.includes('invalid')
        ? 'error'
        : lower.includes('warn') || lower.includes('deprecated')
        ? 'warn'
        : 'info';
    this.pushEngineLog('ffmpeg', level, message, true);
  }

  private runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.mutexChain.then(fn, fn);
    this.mutexChain = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private async fetchWasmAsBlobURLWithProgress(
    url: string,
    variant: 'mt' | 'st'
  ): Promise<string> {
    const cached = this.cachedWasmBlobUrls[variant];
    if (cached) return cached;

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} fetching local ${url}`);
    }

    if (!response.body) {
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(new Blob([blob], { type: 'application/wasm' }));
      this.cachedWasmBlobUrls[variant] = blobUrl;
      return blobUrl;
    }

    const total = Number(response.headers.get('content-length') || 0);
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    let lastEmitAt = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (now - lastEmitAt >= 120 || (total > 0 && loaded >= total)) {
          lastEmitAt = now;
          const loadedMb = (loaded / (1024 * 1024)).toFixed(1);
          if (total > 0) {
            const totalMb = (total / (1024 * 1024)).toFixed(1);
            this.setLoadProgress(`Loading local WASM core (${loadedMb} / ${totalMb} MB)`);
          } else {
            this.setLoadProgress(`Loading local WASM core (${loadedMb} MB)`);
          }
        }
      }
    }

    const blob = new Blob(chunks as BlobPart[], { type: 'application/wasm' });
    const blobUrl = URL.createObjectURL(blob);
    this.cachedWasmBlobUrls[variant] = blobUrl;
    return blobUrl;
  }

  private async loadVariant(variant: 'mt' | 'st'): Promise<FFmpeg> {
    const ffmpeg = new FFmpeg();
    ffmpeg.on('log', ({ message }) => {
      this.pushLog(message);
    });

    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const rawBase =
      typeof import.meta !== 'undefined' && (import.meta as any).env?.BASE_URL
        ? String((import.meta as any).env.BASE_URL)
        : '/';
    const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;
    const basePath = `${origin}${normalizedBase}wasm/${variant === 'mt' ? 'core-mt' : 'core-st'}`;
    const coreURL = `${basePath}/ffmpeg-core.js`;
    const wasmURL = await this.fetchWasmAsBlobURLWithProgress(`${basePath}/ffmpeg-core.wasm`, variant);

    if (variant === 'mt') {
      await ffmpeg.load({
        coreURL,
        wasmURL,
        workerURL: `${basePath}/ffmpeg-core.worker.js`,
      });
    } else {
      await ffmpeg.load({
        coreURL,
        wasmURL,
      });
    }

    return ffmpeg;
  }

  public async load(): Promise<FFmpeg> {
    if (this.ffmpeg && this.status === 'active') {
      return this.ffmpeg;
    }

    if (this.loadPromise) {
      return this.loadPromise;
    }

    this.setStatus('loading');
    this.setLoadProgress('Initializing local WASM core...');

    this.loadPromise = (async () => {
      try {
        const supportsMT =
          typeof self !== 'undefined' &&
          Boolean((self as any).crossOriginIsolated) &&
          typeof SharedArrayBuffer !== 'undefined';

        let instance: FFmpeg;
        if (supportsMT) {
          try {
            instance = await this.loadVariant('mt');
            this.coreVariant = 'mt';
          } catch (mtErr) {
            console.warn('Multi-threaded WASM core failed, falling back to single-threaded core:', mtErr);
            instance = await this.loadVariant('st');
            this.coreVariant = 'st';
          }
        } else {
          instance = await this.loadVariant('st');
          this.coreVariant = 'st';
        }

        this.ffmpeg = instance;
        this.setLoadProgress(null);
        this.setStatus('active');
        return instance;
      } catch (err: any) {
        console.error('Failed to load local FFmpeg WASM core:', err);
        this.setLoadProgress(null);
        this.setStatus('error');
        this.loadPromise = null;
        throw new Error(`Failed to initialize local FFmpeg WASM engine: ${err?.message || err}`);
      }
    })();

    return this.loadPromise;
  }

  public cancelActiveJob(): void {
    const rejectFn = this.activeAbortReject;
    this.activeAbortReject = null;

    if (this.ffmpeg) {
      try {
        this.ffmpeg.terminate();
      } catch {}
      this.ffmpeg = null;
      this.loadPromise = null;
      this.setStatus('idle');
    }

    if (rejectFn) {
      rejectFn(new DOMException('Transcoding cancelled by user', 'AbortError'));
    }
  }

  public getMimeType(ext: string): string {
    switch (ext.toLowerCase()) {
      case 'gif':
        return 'image/gif';
      case 'apng':
        return 'image/apng';
      case 'webp':
        return 'image/webp';
      case 'avif':
        return 'image/avif';
      case 'png':
        return 'image/png';
      case 'jpg':
      case 'jpeg':
        return 'image/jpeg';
      case 'mp3':
        return 'audio/mpeg';
      case 'mp4':
        return 'video/mp4';
      case 'webm':
        return 'video/webm';
      case 'wav':
        return 'audio/wav';
      case 'aac':
        return 'audio/aac';
      case 'ogg':
        return 'audio/ogg';
      case 'flac':
        return 'audio/flac';
      case 'mkv':
        return 'video/x-matroska';
      case 'mov':
        return 'video/quicktime';
      case 'avi':
        return 'video/x-msvideo';
      default:
        return 'application/octet-stream';
    }
  }

  public async extractVideoFramePng(
    file: File,
    timestampSeconds: number = 0
  ): Promise<{ blob: Blob; file: File }> {
    return this.runExclusive(async () => {
      const ffmpeg = await this.load();
      const inputExt = sanitizeFfmpegExtension(file.name.split('.').pop(), 'mp4');
      const ts = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const inputName = `frame_in_${ts}.${inputExt}`;
      const outputName = `frame_out_${ts}.png`;

      try {
        await ffmpeg.writeFile(inputName, await fetchFile(file));
        const seek = Math.max(0, timestampSeconds).toFixed(2);
        const exitCode = await ffmpeg.exec([
          '-ss',
          seek,
          '-i',
          inputName,
          '-frames:v',
          '1',
          '-f',
          'image2',
          outputName,
        ]);
        if (exitCode !== 0) {
          throw new Error(`Frame capture failed with FFmpeg exit code ${exitCode}`);
        }
        const data = await ffmpeg.readFile(outputName);
        const rawBytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
        const blob = new Blob([rawBytes.buffer as ArrayBuffer], { type: 'image/png' });
        const check = await verifyOutputBlob(blob, 'PNG');
        if (!check.ok) throw new Error(check.error || 'Frame PNG verification failed');

        const stem = file.name.replace(/\.[^/.]+$/, '');
        const frameFile = new File([blob], `${stem}_frame_${Math.round(timestampSeconds)}s.png`, {
          type: 'image/png',
        });
        return { blob, file: frameFile };
      } finally {
        try {
          await ffmpeg.deleteFile(inputName);
        } catch {}
        try {
          await ffmpeg.deleteFile(outputName);
        } catch {}
      }
    });
  }

  public async transcodeMedia(
    file: File,
    targetFormat: string,
    onProgress: (progress: number, telemetry?: TranscodeTelemetry) => void,
    preset?: PresetSettings,
    signal?: AbortSignal,
    durationSeconds?: number
  ): Promise<{
    blob: Blob;
    url: string;
    sizeBytes: number;
    outputName: string;
    reductionBadge: string;
    duration: string;
    streamMetadata?: StreamMetadataSummary;
  }> {
    if (signal?.aborted) {
      throw new DOMException('Transcoding cancelled by user', 'AbortError');
    }

    return this.runExclusive(async () => {
      if (signal?.aborted) {
        throw new DOMException('Transcoding cancelled by user', 'AbortError');
      }

      const startTime = performance.now();
      const cleanTarget = targetFormat.toUpperCase().split(' ')[0].replace(/[^A-Z0-9]/g, '');
      const ext = cleanTarget.toLowerCase();
      const outputFilename = buildOutputFilename(file.name, cleanTarget);
      const nativeInputExt = sanitizeFfmpegExtension(file.name.split('.').pop(), 'bin');

      // Prefer native multi-core FFmpeg inside Tauri Desktop Studio when no WASM-only sidecars are needed
      if (isDesktopRuntime()) {
        const diag = await getDesktopDiagnostics();
        const hasSidecar =
          Boolean(preset?.subtitleCues && preset.subtitleCues.length > 0) ||
          hasActiveWatermark(preset?.watermark);
        if (diag?.nativeFfmpegAvailable && !hasSidecar) {
          try {
            const tempIn = `input_native.${nativeInputExt}`;
            const tempOut = `output_native.${ext}`;
            const { transcodeArgs } = buildFFmpegTranscodeArgs({
              inputName: tempIn,
              outputName: tempOut,
              inputExt: nativeInputExt,
              targetFormat: cleanTarget,
              preset,
              threads: Math.max(1, diag.cpuCores),
              durationSeconds,
            });
            const nativeArgs = prepareNativeFfmpegArgs(transcodeArgs, tempIn, tempOut);
            if (nativeArgs) {
              this.pushEngineLog('ffmpeg', 'info', `Using native multi-core FFmpeg (${diag.cpuCores} cores) for ${file.name}`);
              onProgress(20, { workers: diag.cpuCores });
              const inputBytes = new Uint8Array(await file.arrayBuffer());
              const nativeRes = await transcodeWithNativeFfmpeg({
                inputBytes,
                inputExt: nativeInputExt,
                outputExt: ext,
                args: nativeArgs,
              });
              const mimeMap: Record<string, string> = {
                mp4: 'video/mp4',
                webm: 'video/webm',
                mov: 'video/quicktime',
                mkv: 'video/x-matroska',
                avi: 'video/x-msvideo',
                mp3: 'audio/mpeg',
                wav: 'audio/wav',
                aac: 'audio/aac',
                ogg: 'audio/ogg',
                flac: 'audio/flac',
                m4a: 'audio/mp4',
                opus: 'audio/opus',
                gif: 'image/gif',
              };
              const blob = new Blob([nativeRes.outputBytes.buffer as ArrayBuffer], {
                type: mimeMap[ext] || 'application/octet-stream',
              });
              const verified = await verifyOutputBlob(blob, cleanTarget);
              if (verified.ok) {
                const elapsedSec = Math.max(0.1, nativeRes.elapsedMs / 1000);
                const streamMetadata = parseFFmpegStreamMetadata(nativeRes.stderrTail.split(/\r?\n/));
                onProgress(100, { speed: 'native', workers: diag.cpuCores });
                return {
                  blob,
                  url: URL.createObjectURL(blob),
                  sizeBytes: blob.size,
                  outputName: outputFilename,
                  reductionBadge: calculateReductionBadge(file.size, blob.size).badge,
                  duration: `${elapsedSec.toFixed(1)}s`,
                  streamMetadata,
                };
              }
            }
          } catch (nativeErr: any) {
            this.pushEngineLog(
              'ffmpeg',
              'warn',
              `Native FFmpeg fallback to WASM: ${nativeErr?.message || String(nativeErr)}`
            );
          }
        }
      }

      // Race WASM initialization against AbortSignal so cancelling during initial 31 MB fetch rejects immediately
      const loadWithAbort = async (): Promise<FFmpeg> => {
        if (!signal) return this.load();
        if (signal.aborted) {
          throw new DOMException('Transcoding cancelled by user', 'AbortError');
        }
        return new Promise<FFmpeg>((resolve, reject) => {
          const onAbort = () => reject(new DOMException('Transcoding cancelled by user', 'AbortError'));
          signal.addEventListener('abort', onAbort, { once: true });
          this.load().then(
            (instance) => {
              signal.removeEventListener('abort', onAbort);
              resolve(instance);
            },
            (err) => {
              signal.removeEventListener('abort', onAbort);
              reject(err);
            }
          );
        });
      };

      const ffmpeg = await loadWithAbort();
      if (signal?.aborted) {
        throw new DOMException('Transcoding cancelled by user', 'AbortError');
      }

      const inputExt = sanitizeFfmpegExtension(file.name.split('.').pop(), 'bin');
      const nonce = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const inputName = `input_${nonce}.${inputExt}`;
      const outputName = `output_${nonce}.${ext}`;
      const subName = `sub_${nonce}.srt`;
      const wmName = `wm_${nonce}.png`;
      const threads = this.getAllocatedThreads();
      let wroteSubFile = false;
      let wroteWmFile = false;

      this.logRingBuffer = [];

      const progressHandler = ({ progress }: { progress: number }) => {
        if (progress > 0 && progress <= 1) {
          const pct = Math.min(99, Math.round(progress * 100));
          const stats = computeTelemetryStats(file.size, progress, performance.now() - startTime);
          onProgress(pct, {
            speed: stats.speed,
            eta: stats.eta,
            workers: threads,
          });
        }
      };

      ffmpeg.on('progress', progressHandler);

      let abortPromiseReject: ((reason?: any) => void) | null = null;
      const abortPromise = new Promise<never>((_resolve, reject) => {
        abortPromiseReject = reject;
        this.activeAbortReject = reject;
      });

      const onSignalAbort = () => {
        this.cancelActiveJob();
      };
      signal?.addEventListener('abort', onSignalAbort, { once: true });

      const execOrAbort = async (args: string[]): Promise<number> => {
        return Promise.race([ffmpeg.exec(args), abortPromise]);
      };

      try {
        const fileData = await fetchFile(file);
        if (signal?.aborted) {
          throw new DOMException('Transcoding cancelled by user', 'AbortError');
        }
        await ffmpeg.writeFile(inputName, fileData);

        const { remuxArgs, transcodeArgs, isAudioOnly } = buildFFmpegTranscodeArgs({
          inputName,
          outputName,
          inputExt,
          targetFormat: cleanTarget,
          preset,
          threads,
          durationSeconds,
        });

        const hasSubtitles =
          !isAudioOnly &&
          cleanTarget !== 'GIF' &&
          (cleanTarget === 'MP4' || cleanTarget === 'MKV' || cleanTarget === 'MOV') &&
          Boolean(preset?.subtitleCues && preset.subtitleCues.length > 0);

        const wantsWatermarkOverlay =
          !isAudioOnly &&
          cleanTarget !== 'GIF' &&
          hasActiveWatermark(preset?.watermark);

        let finalTranscodeArgs = [...transcodeArgs];

        // Composite video watermark via transparent PNG overlay + scale2ref (zero fontconfig dependency)
        if (wantsWatermarkOverlay && preset?.watermark) {
          const wmBytes = await renderWatermarkOverlayPng(1280, 720, preset.watermark);
          if (wmBytes && wmBytes.byteLength > 0) {
            await ffmpeg.writeFile(wmName, wmBytes);
            wroteWmFile = true;
            this.pushEngineLog('ffmpeg', 'info', `Compositing ${preset.watermark.mode || 'text'} watermark overlay onto video stream`);

            const vfIdx = finalTranscodeArgs.indexOf('-vf');
            let existingVf = '';
            if (vfIdx !== -1 && vfIdx + 1 < finalTranscodeArgs.length) {
              existingVf = finalTranscodeArgs[vfIdx + 1];
              finalTranscodeArgs.splice(vfIdx, 2);
            }

            const firstInputIdx = finalTranscodeArgs.indexOf(inputName);
            if (firstInputIdx !== -1) {
              const filterGraph = existingVf
                ? `[0:v]${existingVf}[vbase];[1:v][vbase]scale2ref[wm_s][vref];[vref][wm_s]overlay=0:0:format=auto[vout]`
                : `[1:v][0:v]scale2ref[wm_s][vref];[vref][wm_s]overlay=0:0:format=auto[vout]`;

              const head = finalTranscodeArgs.slice(0, firstInputIdx + 1);
              const tail = finalTranscodeArgs.slice(firstInputIdx + 1);
              finalTranscodeArgs = [
                ...head,
                '-i',
                wmName,
                '-filter_complex',
                filterGraph,
                '-map',
                '[vout]',
                '-map',
                '0:a?',
                ...tail,
              ];
            }
          }
        }

        if (hasSubtitles && preset?.subtitleCues) {
          const srtText = serializeCuesToSrt(preset.subtitleCues);
          await ffmpeg.writeFile(subName, new TextEncoder().encode(srtText));
          wroteSubFile = true;
          const subCodec = cleanTarget === 'MKV' ? 'srt' : 'mov_text';
          const outIdx = finalTranscodeArgs.lastIndexOf(outputName);
          const beforeOut = finalTranscodeArgs.slice(0, outIdx);
          const insertAfter = wroteWmFile ? wmName : inputName;
          const anchorIdx = beforeOut.indexOf(insertAfter);
          if (anchorIdx !== -1) {
            const subInputIdx = wroteWmFile ? '2:0' : '1:0';
            const head = beforeOut.slice(0, anchorIdx + 1);
            const tail = beforeOut.slice(anchorIdx + 1);
            const alreadyMapped = tail.includes('-map');
            finalTranscodeArgs = alreadyMapped
              ? [
                  ...head,
                  '-i',
                  subName,
                  ...tail,
                  '-map',
                  subInputIdx,
                  '-c:s',
                  subCodec,
                  outputName,
                ]
              : [
                  ...head,
                  '-i',
                  subName,
                  '-map',
                  '0:v:0',
                  '-map',
                  '0:a?',
                  '-map',
                  subInputIdx,
                  ...tail,
                  '-c:s',
                  subCodec,
                  outputName,
                ];
          }
        }

        let data: Uint8Array | null = null;

        if (remuxArgs && !wroteSubFile && !wroteWmFile) {
          onProgress(35, { speed: 'Stream copy...', eta: 'Calculating...', workers: threads });
          const remuxCode = await execOrAbort(remuxArgs);
          if (remuxCode === 0) {
            try {
              const raw = await ffmpeg.readFile(outputName);
              if (raw instanceof Uint8Array && raw.length > 0) {
                data = raw;
              }
            } catch {}
          }
        }

        if (!data || data.length === 0) {
          const exitCode = await execOrAbort(finalTranscodeArgs);
          if (exitCode !== 0) {
            const tail = this.logRingBuffer.slice(-6).join(' | ');
            throw new Error(
              `FFmpeg exited with code ${exitCode}${tail ? ` (${tail})` : ''}`
            );
          }

          const rawOut = await ffmpeg.readFile(outputName);
          if (!(rawOut instanceof Uint8Array) || rawOut.length === 0) {
            throw new Error('FFmpeg finished without writing a valid output stream.');
          }
          data = rawOut;
        }

        const mimeType = this.getMimeType(ext);
        const safeCopy = new Uint8Array(data);
        const blob = new Blob([safeCopy.buffer as ArrayBuffer], { type: mimeType });

        const check = await verifyOutputBlob(blob, cleanTarget);
        if (!check.ok) {
          throw new Error(check.error || `Failed container verification for ${cleanTarget}`);
        }

        const url = URL.createObjectURL(blob);
        const elapsedMs = performance.now() - startTime;
        const elapsedSec = (elapsedMs / 1000).toFixed(1);
        const { badge } = calculateReductionBadge(file.size, blob.size);
        const finalStats = computeTelemetryStats(file.size, 1, elapsedMs);
        const streamMetadata = parseFFmpegStreamMetadata(this.logRingBuffer);

        onProgress(100, {
          speed: finalStats.speed,
          eta: 'Done',
          workers: threads,
        });

        return {
          blob,
          url,
          sizeBytes: blob.size,
          outputName: outputFilename,
          reductionBadge: badge,
          duration: `${elapsedSec}s`,
          streamMetadata,
        };
      } finally {
        signal?.removeEventListener('abort', onSignalAbort);
        if (this.activeAbortReject === abortPromiseReject) {
          this.activeAbortReject = null;
        }
        try {
          ffmpeg.off('progress', progressHandler);
        } catch {}
        if (this.ffmpeg === ffmpeg) {
          try {
            await ffmpeg.deleteFile(inputName);
          } catch {}
          try {
            await ffmpeg.deleteFile(outputName);
          } catch {}
          if (wroteSubFile) {
            try {
              await ffmpeg.deleteFile(subName);
            } catch {}
          }
          if (wroteWmFile) {
            try {
              await ffmpeg.deleteFile(wmName);
            } catch {}
          }
        }
      }
    });
  }

  /**
   * Merges multiple compatible video or audio files sequentially using FFmpeg concat demuxer/filter.
   */
  public async mergeMediaClips(
    files: File[],
    mode: 'video' | 'audio',
    targetFormat: string,
    onProgress?: (pct: number) => void
  ): Promise<{ blob: Blob; url: string; outputName: string; sizeBytes: number }> {
    if (files.length < 2) {
      throw new Error('Select at least 2 clips to merge.');
    }

    return this.runExclusive(async () => {
      onProgress?.(10);
      const ffmpeg = await this.load();
      const nonce = `${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const cleanTarget = targetFormat.toUpperCase().split(' ')[0];
      const ext = cleanTarget.toLowerCase();
      const outputName = `merged_${nonce}.${ext}`;
      const listName = `concat_${nonce}.txt`;
      const written: string[] = [];

      try {
        const listLines: string[] = [];
        for (let i = 0; i < files.length; i++) {
          const f = files[i];
          const inExt = sanitizeFfmpegExtension(f.name.split('.').pop(), mode === 'audio' ? 'wav' : 'mp4');
          const safeName = `clip_${nonce}_${i}.${inExt}`;
          await ffmpeg.writeFile(safeName, await fetchFile(f));
          written.push(safeName);
          listLines.push(`file '${safeName}'`);
          onProgress?.(15 + Math.round(((i + 1) / files.length) * 35));
        }

        await ffmpeg.writeFile(listName, new TextEncoder().encode(listLines.join('\n')));
        written.push(listName);

        const args =
          mode === 'audio'
            ? [
                '-f',
                'concat',
                '-safe',
                '0',
                '-i',
                listName,
                '-c:a',
                ext === 'wav' ? 'pcm_s16le' : ext === 'flac' ? 'flac' : 'libmp3lame',
                outputName,
              ]
            : [
                '-f',
                'concat',
                '-safe',
                '0',
                '-i',
                listName,
                '-c:v',
                'libx264',
                '-preset',
                'fast',
                '-pix_fmt',
                'yuv420p',
                '-c:a',
                'aac',
                outputName,
              ];

        const clipInputNames = written.filter((w) => w !== listName);
        let exitCode = await ffmpeg.exec(args);

        // Automatic normalized filter_complex fallback when clips have mismatched resolutions, codecs, or sample rates
        if (exitCode !== 0) {
          this.pushEngineLog(
            'ffmpeg',
            'warn',
            `Fast concat demuxer returned ${exitCode}; retrying with normalized filter_complex concat across ${clipInputNames.length} clips.`
          );
          onProgress?.(60);
          try {
            await ffmpeg.deleteFile(outputName);
          } catch {}

          const normArgs = buildNormalizedConcatArgs(clipInputNames, mode, ext, outputName, true);
          exitCode = await ffmpeg.exec(normArgs);

          if (exitCode !== 0 && mode === 'video') {
            this.pushEngineLog(
              'ffmpeg',
              'warn',
              `Normalized video+audio concat returned ${exitCode}; retrying video-only concat (some clips may have no audio track).`
            );
            try {
              await ffmpeg.deleteFile(outputName);
            } catch {}
            const videoOnlyArgs = buildNormalizedConcatArgs(clipInputNames, 'video', ext, outputName, false);
            exitCode = await ffmpeg.exec(videoOnlyArgs);
          }
        }

        if (exitCode !== 0) {
          throw new Error(
            'Merge failed even after stream normalization. Verify all selected clips are valid media files.'
          );
        }

        onProgress?.(92);
        const raw = await ffmpeg.readFile(outputName);
        const bytes = raw instanceof Uint8Array ? new Uint8Array(raw) : new TextEncoder().encode(String(raw));
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: this.getMimeType(ext) });
        onProgress?.(100);
        return {
          blob,
          url: URL.createObjectURL(blob),
          outputName: `stator_merged_${files.length}clips.${ext}`,
          sizeBytes: blob.size,
        };
      } finally {
        for (const f of written) {
          try {
            await ffmpeg.deleteFile(f);
          } catch {}
        }
        try {
          await ffmpeg.deleteFile(outputName);
        } catch {}
      }
    });
  }

  /**
   * Replaces a video's audio track with a new local audio file.
   */
  public async replaceVideoAudio(
    videoFile: File,
    audioFile: File,
    targetFormat: string = 'MP4',
    onProgress?: (pct: number) => void
  ): Promise<{ blob: Blob; url: string; outputName: string; sizeBytes: number }> {
    return this.runExclusive(async () => {
      onProgress?.(15);
      const ffmpeg = await this.load();
      const nonce = `${Date.now()}`;
      const vExt = sanitizeFfmpegExtension(videoFile.name.split('.').pop(), 'mp4');
      const aExt = sanitizeFfmpegExtension(audioFile.name.split('.').pop(), 'mp3');
      const outExt = targetFormat.toLowerCase();
      const vName = `v_${nonce}.${vExt}`;
      const aName = `a_${nonce}.${aExt}`;
      const outName = `replaced_${nonce}.${outExt}`;

      try {
        await ffmpeg.writeFile(vName, await fetchFile(videoFile));
        await ffmpeg.writeFile(aName, await fetchFile(audioFile));
        onProgress?.(45);
        const exitCode = await ffmpeg.exec([
          '-i',
          vName,
          '-i',
          aName,
          '-map',
          '0:v:0',
          '-map',
          '1:a:0',
          '-c:v',
          'copy',
          '-c:a',
          'aac',
          '-shortest',
          outName,
        ]);
        if (exitCode !== 0) {
          throw new Error(`Audio replacement exited with code ${exitCode}`);
        }
        const raw = await ffmpeg.readFile(outName);
        const bytes = raw instanceof Uint8Array ? new Uint8Array(raw) : new TextEncoder().encode(String(raw));
        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: this.getMimeType(outExt) });
        onProgress?.(100);
        return {
          blob,
          url: URL.createObjectURL(blob),
          outputName: buildOutputFilename(videoFile.name, targetFormat),
          sizeBytes: blob.size,
        };
      } finally {
        try {
          await ffmpeg.deleteFile(vName);
        } catch {}
        try {
          await ffmpeg.deleteFile(aName);
        } catch {}
        try {
          await ffmpeg.deleteFile(outName);
        } catch {}
      }
    });
  }

  /**
   * Exports a video into multiple target resolutions (e.g. 1080p, 720p, 480p) packaged in a single ZIP.
   */
  public async exportMultiResolutionZip(
    file: File,
    resolutions: Array<'4K' | '1080p' | '720p' | '480p'>,
    basePreset: PresetSettings,
    onProgress?: (label: string, pct: number) => void
  ): Promise<{ blob: Blob; url: string; filename: string; sizeBytes: number }> {
    const zip = new JSZip();
    const stem = file.name.replace(/\.[^/.]+$/, '') || 'video';
    for (let i = 0; i < resolutions.length; i++) {
      const res = resolutions[i];
      onProgress?.(`Encoding ${res} (${i + 1}/${resolutions.length})`, Math.round((i / resolutions.length) * 90));
      const result = await this.transcodeMedia(
        file,
        'MP4',
        (pct) => {
          const overall = Math.round(((i + pct / 100) / resolutions.length) * 90);
          onProgress?.(`Encoding ${res} (${pct}%)`, overall);
        },
        { ...basePreset, videoResolution: res }
      );
      URL.revokeObjectURL(result.url);
      zip.file(`${stem}_${res}.mp4`, await result.blob.arrayBuffer());
    }
    onProgress?.('Packaging multi-resolution ZIP', 95);
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    onProgress?.('Done', 100);
    return {
      blob: zipBlob,
      url: URL.createObjectURL(zipBlob),
      filename: `${stem}_multi_res.zip`,
      sizeBytes: zipBlob.size,
    };
  }

  /**
   * Builds an animated GIF, Animated WebP, APNG, Animated AVIF, MP4, or WebM from ordered image files
   * with full Ezgif controls: per-frame duration, 2-256 colors, custom loop count, crossfade frames,
   * fit/alignment mode, background matte, reverse, and boomerang.
   */
  public async createGifFromImages(
    files: Array<{ file: File; durationMs?: number } | File>,
    options: {
      fps: number;
      maxWidth: number;
      dither: 'sierra2_4a' | 'floyd_steinberg' | 'bayer' | 'none';
      loopMode: 'loop' | 'boomerang' | 'reverse';
      outputFormat?: 'GIF' | 'WEBP' | 'APNG' | 'AVIF' | 'MP4' | 'WEBM';
      maxColors?: number;
      loopCount?: number;
      crossfadeFrames?: number;
      fitMode?: 'contain' | 'cover' | 'stretch';
      bgColor?: string; // 'transparent' | hex
      quality?: number; // 10..100
      transparencyOpt?: boolean;
    },
    onProgress?: (progress: number) => void
  ): Promise<{
    blob: Blob;
    url: string;
    sizeBytes: number;
    outputName: string;
    dimensions: string;
  }> {
    if (!files || files.length < 2) {
      throw new Error('Select at least 2 images to compile an animation.');
    }

    const normalized = files.map((entry) =>
      entry instanceof File ? { file: entry, durationMs: undefined } : entry
    );

    return this.runExclusive(async () => {
      onProgress?.(8);
      const ffmpeg = await this.load();
      onProgress?.(20);

      const bitmaps = await Promise.all(normalized.map((item) => createImageBitmap(item.file)));
      const first = bitmaps[0];
      const targetW = Math.max(64, Math.min(options.maxWidth, first.width));
      const evenW = Math.floor(targetW / 2) * 2;
      const rawH = Math.round((first.height / first.width) * evenW);
      const evenH = Math.max(64, Math.floor(rawH / 2) * 2);

      const canvas = document.createElement('canvas');
      canvas.width = evenW;
      canvas.height = evenH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmaps.forEach((b) => b.close());
        throw new Error('Canvas 2D context unavailable.');
      }

      const fmt = options.outputFormat || 'GIF';
      const ext = fmt === 'APNG' ? 'apng' : fmt.toLowerCase();
      const writtenNames: string[] = [];
      const prefix = `seq_${Date.now()}`;
      const outputName = `${prefix}_out.${ext}`;

      const fitMode = options.fitMode || 'contain';
      const bgColor = options.bgColor || 'transparent';
      const needsOpaqueBg = fmt === 'MP4' || fmt === 'WEBM' || fmt === 'AVIF';
      const crossfadeSteps = Math.max(0, Math.min(8, Math.round(options.crossfadeFrames || 0)));
      const maxColors = Math.max(2, Math.min(256, Math.round(options.maxColors ?? 256)));
      const loopCount = Math.max(0, Math.min(99, Math.round(options.loopCount ?? 0)));
      const quality = Math.max(10, Math.min(100, Math.round(options.quality ?? 82)));

      const drawBitmapAligned = (bmp: ImageBitmap, alpha: number = 1) => {
        ctx.save();
        ctx.globalAlpha = alpha;
        if (fitMode === 'stretch') {
          ctx.drawImage(bmp, 0, 0, evenW, evenH);
        } else {
          const scale =
            fitMode === 'cover'
              ? Math.max(evenW / bmp.width, evenH / bmp.height)
              : Math.min(evenW / bmp.width, evenH / bmp.height);
          const dw = Math.round(bmp.width * scale);
          const dh = Math.round(bmp.height * scale);
          const dx = Math.round((evenW - dw) / 2);
          const dy = Math.round((evenH - dh) / 2);
          ctx.drawImage(bmp, dx, dy, dw, dh);
        }
        ctx.restore();
      };

      const clearFrame = () => {
        ctx.clearRect(0, 0, evenW, evenH);
        if (bgColor && bgColor !== 'transparent') {
          ctx.fillStyle = bgColor;
          ctx.fillRect(0, 0, evenW, evenH);
        } else if (needsOpaqueBg) {
          ctx.fillStyle = '#101112';
          ctx.fillRect(0, 0, evenW, evenH);
        }
      };

      try {
        // Build ordered keyframe list honoring loopMode
        let orderedIndices = normalized.map((_, i) => i);
        if (options.loopMode === 'reverse') {
          orderedIndices = [...orderedIndices].reverse();
        } else if (options.loopMode === 'boomerang' && orderedIndices.length > 2) {
          orderedIndices = [...orderedIndices, ...orderedIndices.slice(1, -1).reverse()];
        }

        const frameUnitMs = 1000 / Math.max(1, options.fps);
        const renderOps: Array<{ fromIdx: number; toIdx?: number; blend?: number }> = [];

        for (let k = 0; k < orderedIndices.length; k++) {
          const srcIdx = orderedIndices[k];
          const dur = normalized[srcIdx]?.durationMs;
          const repeat = dur ? Math.max(1, Math.min(20, Math.round(dur / frameUnitMs))) : 1;
          for (let r = 0; r < repeat; r++) {
            renderOps.push({ fromIdx: srcIdx });
          }

          // Optional smooth crossfade transition frames to the next keyframe
          if (crossfadeSteps > 0 && k < orderedIndices.length - 1) {
            const nextIdx = orderedIndices[k + 1];
            for (let step = 1; step <= crossfadeSteps; step++) {
              renderOps.push({
                fromIdx: srcIdx,
                toIdx: nextIdx,
                blend: step / (crossfadeSteps + 1),
              });
            }
          }
        }

        for (let idx = 0; idx < renderOps.length; idx++) {
          const op = renderOps[idx];
          clearFrame();
          if (op.toIdx !== undefined && typeof op.blend === 'number') {
            drawBitmapAligned(bitmaps[op.fromIdx], 1 - op.blend);
            drawBitmapAligned(bitmaps[op.toIdx], op.blend);
          } else {
            drawBitmapAligned(bitmaps[op.fromIdx], 1);
          }

          const pngBlob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, 'image/png')
          );
          if (!pngBlob) throw new Error(`Failed encoding frame ${idx + 1}`);
          const buf = new Uint8Array(await pngBlob.arrayBuffer());
          const frameName = `${prefix}_${String(idx).padStart(4, '0')}.png`;
          await ffmpeg.writeFile(frameName, buf);
          writtenNames.push(frameName);
          onProgress?.(20 + Math.round(((idx + 1) / renderOps.length) * 40));
        }

        const ditherOpt =
          options.dither === 'none'
            ? 'dither=none'
            : options.dither === 'bayer'
            ? 'dither=bayer:bayer_scale=3'
            : options.dither === 'floyd_steinberg'
            ? 'dither=floyd_steinberg'
            : 'dither=sierra2_4a';
        const diffOpt = options.transparencyOpt !== false ? ':diff_mode=rectangle' : '';
        const statsMode = options.transparencyOpt !== false ? 'stats_mode=diff' : 'stats_mode=full';

        let args: string[];
        if (fmt === 'WEBP') {
          args = [
            '-framerate',
            String(options.fps),
            '-i',
            `${prefix}_%04d.png`,
            '-c:v',
            'libwebp',
            '-lossless',
            '0',
            '-q:v',
            String(quality),
            '-loop',
            String(loopCount),
            outputName,
          ];
        } else if (fmt === 'APNG') {
          args = [
            '-framerate',
            String(options.fps),
            '-i',
            `${prefix}_%04d.png`,
            '-f',
            'apng',
            '-plays',
            String(loopCount),
            outputName,
          ];
        } else if (fmt === 'AVIF') {
          const crf = Math.max(18, Math.min(50, Math.round(63 - (quality / 100) * 40)));
          args = [
            '-framerate',
            String(options.fps),
            '-i',
            `${prefix}_%04d.png`,
            '-c:v',
            'libaom-av1',
            '-crf',
            String(crf),
            '-cpu-used',
            '6',
            '-still-picture',
            '0',
            '-pix_fmt',
            'yuv420p',
            outputName,
          ];
        } else if (fmt === 'MP4') {
          args = [
            '-framerate',
            String(options.fps),
            '-i',
            `${prefix}_%04d.png`,
            '-c:v',
            'libx264',
            '-preset',
            'fast',
            '-crf',
            '18',
            '-pix_fmt',
            'yuv420p',
            '-movflags',
            '+faststart',
            outputName,
          ];
        } else if (fmt === 'WEBM') {
          args = [
            '-framerate',
            String(options.fps),
            '-i',
            `${prefix}_%04d.png`,
            '-c:v',
            'libvpx-vp9',
            '-crf',
            '28',
            '-b:v',
            '0',
            '-pix_fmt',
            'yuv420p',
            outputName,
          ];
        } else {
          args = [
            '-framerate',
            String(options.fps),
            '-i',
            `${prefix}_%04d.png`,
            '-vf',
            `split[s0][s1];[s0]palettegen=max_colors=${maxColors}:reserve_transparent=1:${statsMode}[p];[s1][p]paletteuse=${ditherOpt}${diffOpt}`,
            '-loop',
            String(loopCount),
            outputName,
          ];
        }

        const exitCode = await ffmpeg.exec(args);

        if (exitCode !== 0) {
          throw new Error(
            fmt === 'AVIF'
              ? `Animated AVIF encoder is unavailable or ran out of memory in this WASM build (code ${exitCode}). Switch to Animated WebP or APNG.`
              : `FFmpeg sequence ${fmt} build failed with code ${exitCode}`
          );
        }

        onProgress?.(92);
        const data = await ffmpeg.readFile(outputName);
        const rawBytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
        const safeCopy = new Uint8Array(rawBytes);
        const blob = new Blob([safeCopy.buffer as ArrayBuffer], {
          type: this.getMimeType(ext),
        });
        const url = URL.createObjectURL(blob);
        onProgress?.(100);

        return {
          blob,
          url,
          sizeBytes: blob.size,
          outputName: `stator_sequence_${options.fps}fps.${ext}`,
          dimensions: `${evenW} × ${evenH}`,
        };
      } finally {
        bitmaps.forEach((b) => b.close());
        for (const name of writtenNames) {
          try {
            await ffmpeg.deleteFile(name);
          } catch {}
        }
        try {
          await ffmpeg.deleteFile(outputName);
        } catch {}
      }
    });
  }

  /**
   * Splits an animated GIF, APNG, Animated WebP, Animated AVIF, or Video into individual frames.
   * Uses native WebCodecs ImageDecoder when available for instant delay-accurate extraction,
   * falling back seamlessly to FFmpeg WASM frame decoding.
   */
  public async extractFramesFromMedia(
    file: File,
    outputFormat: 'PNG' | 'JPEG' | 'WEBP' = 'PNG',
    maxFrames: number = 120,
    onProgress?: (pct: number) => void
  ): Promise<DecodedAnimationFrame[]> {
    const outMime: 'image/png' | 'image/jpeg' | 'image/webp' =
      outputFormat === 'JPEG' ? 'image/jpeg' : outputFormat === 'WEBP' ? 'image/webp' : 'image/png';

    // Fast native path for animated image containers
    const isVideo = file.type.startsWith('video/') || /\.(mp4|webm|mov|mkv|avi|m4v|ogv)$/i.test(file.name);
    if (!isVideo) {
      const nativeFrames = await extractFramesWithImageDecoder(file, outMime, maxFrames, onProgress);
      if (nativeFrames && nativeFrames.length > 0) {
        return nativeFrames;
      }
    }

    // Universal FFmpeg WASM fallback (handles videos, Firefox/Safari APNG/WebP, and malformed streams)
    return this.runExclusive(async () => {
      onProgress?.(10);
      const ffmpeg = await this.load();
      const nonce = `split_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const inExt = sanitizeFfmpegExtension(file.name.split('.').pop(), 'gif');
      const inName = `${nonce}_in.${inExt}`;
      const outExt = outputFormat === 'JPEG' ? 'jpg' : outputFormat === 'WEBP' ? 'webp' : 'png';
      const pattern = `${nonce}_f_%04d.${outExt}`;
      const written: string[] = [inName];

      try {
        await ffmpeg.writeFile(inName, await fetchFile(file));
        onProgress?.(25);
        const args = isVideo
          ? ['-i', inName, '-vf', 'fps=10', '-frames:v', String(maxFrames), pattern]
          : ['-i', inName, '-vsync', '0', '-frames:v', String(maxFrames), pattern];

        const exitCode = await ffmpeg.exec(args);
        if (exitCode !== 0) {
          throw new Error(`Frame extraction failed (FFmpeg exit code ${exitCode})`);
        }

        const dirEntries = await ffmpeg.listDir('.');
        const frameFiles = dirEntries
          .map((e: any) => e.name as string)
          .filter((n) => n.startsWith(`${nonce}_f_`) && n.endsWith(`.${outExt}`))
          .sort();

        if (frameFiles.length === 0) {
          throw new Error('No frames could be extracted from this file.');
        }

        const stem = file.name.replace(/\.[^/.]+$/, '') || 'media';
        const results: DecodedAnimationFrame[] = [];

        for (let i = 0; i < frameFiles.length; i++) {
          const fname = frameFiles[i];
          written.push(fname);
          const raw = await ffmpeg.readFile(fname);
          const bytes = raw instanceof Uint8Array ? new Uint8Array(raw) : new TextEncoder().encode(String(raw));
          const blob = new Blob([bytes.buffer as ArrayBuffer], { type: outMime });
          const fObj = new File([blob], `${stem}_frame_${String(i + 1).padStart(4, '0')}.${outExt}`, {
            type: outMime,
          });
          let w = 0;
          let h = 0;
          try {
            const bmp = await createImageBitmap(blob);
            w = bmp.width;
            h = bmp.height;
            bmp.close();
          } catch {}
          results.push({
            file: fObj,
            previewUrl: URL.createObjectURL(blob),
            durationMs: isVideo ? 100 : 80,
            width: w,
            height: h,
          });
          onProgress?.(50 + Math.round(((i + 1) / frameFiles.length) * 50));
        }

        return results;
      } finally {
        for (const f of written) {
          try {
            await ffmpeg.deleteFile(f);
          } catch {}
        }
      }
    });
  }

  /**
   * Full Ezgif Animation Optimizer:
   * Color quantization (2-256), lossy compression (0-200), dither, frame dropping (every Nth or perceptual duplicate removal),
   * transparency rectangle diffing, optional resize, and optional target max file size (KB) iterative solver.
   */
  public async optimizeAnimation(
    file: File,
    options: {
      outputFormat: 'GIF' | 'WEBP' | 'APNG';
      maxColors: number; // 2..256
      lossyLevel: number; // 0..200
      dither: 'sierra2_4a' | 'floyd_steinberg' | 'bayer' | 'none';
      frameDrop: 'none' | 'every2' | 'every3' | 'every4' | 'duplicates';
      duplicateThreshold?: number;
      transparencyOpt: boolean;
      maxWidth?: number;
      loopCount?: number;
      targetMaxSizeKb?: number;
    },
    onProgress?: (pct: number, status?: string) => void
  ): Promise<{
    blob: Blob;
    url: string;
    sizeBytes: number;
    outputName: string;
    droppedFrames?: number;
    reductionBadge: string;
  }> {
    // Perceptual duplicate frame removal path: extract -> cull duplicates -> compile
    if (options.frameDrop === 'duplicates') {
      onProgress?.(10, 'Decoding frames for duplicate analysis…');
      const extracted = await this.extractFramesFromMedia(file, 'PNG', 180, (p) =>
        onProgress?.(10 + Math.round(p * 0.3), 'Extracting animation frames…')
      );
      try {
        const candidates: Array<{
          file: File;
          durationMs: number;
          rgba: Uint8ClampedArray;
          width: number;
        }> = [];
        const probeCanvas = document.createElement('canvas');
        probeCanvas.width = 64;
        probeCanvas.height = 64;
        const probeCtx = probeCanvas.getContext('2d');
        for (const fr of extracted) {
          const bmp = await createImageBitmap(fr.file);
          let rgba = new Uint8ClampedArray(0);
          if (probeCtx) {
            probeCtx.clearRect(0, 0, 64, 64);
            probeCtx.drawImage(bmp, 0, 0, 64, 64);
            rgba = probeCtx.getImageData(0, 0, 64, 64).data;
          }
          candidates.push({ file: fr.file, durationMs: fr.durationMs, rgba, width: bmp.width });
          bmp.close();
        }
        const { retained, droppedCount } = cullDuplicateAnimationFrames(
          candidates,
          options.duplicateThreshold ?? 5
        );
        onProgress?.(50, `Removed ${droppedCount} near-duplicate frame${droppedCount === 1 ? '' : 's'}…`);
        const avgMs =
          retained.reduce((acc, f) => acc + f.durationMs, 0) / Math.max(1, retained.length);
        const estFps = Math.max(5, Math.min(30, Math.round(1000 / Math.max(33, avgMs))));
        const compiled = await this.createGifFromImages(
          retained.map((f) => ({ file: f.file, durationMs: f.durationMs })),
          {
            fps: estFps,
            maxWidth: options.maxWidth || retained[0]?.width || 720,
            dither: options.dither,
            loopMode: 'loop',
            outputFormat: options.outputFormat,
            maxColors: options.maxColors,
            loopCount: options.loopCount ?? 0,
            quality: Math.max(15, Math.min(95, Math.round(92 - (options.lossyLevel / 200) * 65))),
            transparencyOpt: options.transparencyOpt,
          },
          (p) => onProgress?.(50 + Math.round(p * 0.5), 'Re-encoding optimized stream…')
        );
        const { badge } = calculateReductionBadge(file.size, compiled.sizeBytes);
        return {
          blob: compiled.blob,
          url: compiled.url,
          sizeBytes: compiled.sizeBytes,
          outputName: buildOutputFilename(file.name, options.outputFormat),
          droppedFrames: droppedCount,
          reductionBadge: badge,
        };
      } finally {
        extracted.forEach((f) => URL.revokeObjectURL(f.previewUrl));
      }
    }

    return this.runExclusive(async () => {
      onProgress?.(10, 'Initializing FFmpeg optimizer…');
      const ffmpeg = await this.load();
      const nonce = `opt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const inExt = sanitizeFfmpegExtension(file.name.split('.').pop(), 'gif');
      const outExt = options.outputFormat === 'APNG' ? 'apng' : options.outputFormat.toLowerCase();
      const inName = `${nonce}_in.${inExt}`;
      const outName = `${nonce}_out.${outExt}`;

      try {
        await ffmpeg.writeFile(inName, await fetchFile(file));

        const runOnce = async (
          colors: number,
          lossy: number,
          maxW: number | undefined,
          drop: 'none' | 'every2' | 'every3' | 'every4'
        ): Promise<Uint8Array> => {
          try {
            await ffmpeg.deleteFile(outName);
          } catch {}
          const args = buildGifOptimizeArgs({
            inputName: inName,
            outputName: outName,
            outputFormat: options.outputFormat,
            maxColors: colors,
            lossyLevel: lossy,
            dither: options.dither,
            frameDrop: drop,
            transparencyOpt: options.transparencyOpt,
            maxWidth: maxW,
            loopCount: options.loopCount ?? 0,
          });
          const code = await ffmpeg.exec(args);
          if (code !== 0) {
            throw new Error(`Optimization failed with FFmpeg exit code ${code}`);
          }
          const raw = await ffmpeg.readFile(outName);
          return raw instanceof Uint8Array ? new Uint8Array(raw) : new TextEncoder().encode(String(raw));
        };

        onProgress?.(35, 'Running optimization pass 1…');
        const effectiveDrop: 'none' | 'every2' | 'every3' | 'every4' =
          options.frameDrop === 'duplicates' ? 'none' : options.frameDrop;
        let bestBytes = await runOnce(
          options.maxColors,
          options.lossyLevel,
          options.maxWidth,
          effectiveDrop
        );

        // Optional Target Max File Size solver (up to 3 adaptive tightening passes)
        if (options.targetMaxSizeKb && options.targetMaxSizeKb > 0) {
          const targetBytes = options.targetMaxSizeKb * 1024;
          let curColors = options.maxColors;
          let curLossy = options.lossyLevel;
          let curMaxW = options.maxWidth;
          let curDrop: 'none' | 'every2' | 'every3' | 'every4' = effectiveDrop;

          for (let pass = 1; pass <= 3 && bestBytes.byteLength > targetBytes; pass++) {
            onProgress?.(
              45 + pass * 15,
              `Target-size solver pass ${pass + 1}/4 (${Math.round(bestBytes.byteLength / 1024)} KB → ≤${options.targetMaxSizeKb} KB)…`
            );
            curColors = Math.max(16, Math.round(curColors * 0.6));
            curLossy = Math.min(200, curLossy + 55);
            if (pass >= 2 && curDrop === 'none') curDrop = 'every2';
            if (pass >= 3) curMaxW = curMaxW ? Math.max(240, Math.round(curMaxW * 0.75)) : 480;
            const cand = await runOnce(curColors, curLossy, curMaxW, curDrop);
            if (cand.byteLength < bestBytes.byteLength) {
              bestBytes = cand;
            }
          }
        }

        const blob = new Blob([bestBytes.buffer as ArrayBuffer], {
          type: this.getMimeType(outExt),
        });
        const { badge } = calculateReductionBadge(file.size, blob.size);
        onProgress?.(100, 'Optimization complete');

        return {
          blob,
          url: URL.createObjectURL(blob),
          sizeBytes: blob.size,
          outputName: buildOutputFilename(file.name, options.outputFormat),
          reductionBadge: badge,
        };
      } finally {
        try {
          await ffmpeg.deleteFile(inName);
        } catch {}
        try {
          await ffmpeg.deleteFile(outName);
        } catch {}
      }
    });
  }

  /**
   * Salvages and repairs malformed, truncated, or corrupted GIF, WebP, APNG, or video files
   * using tolerant FFmpeg decoding & clean container/palette reconstruction.
   */
  public async repairMediaFile(
    file: File,
    targetFormat: 'GIF' | 'WEBP' | 'APNG' | 'MP4',
    onProgress?: (pct: number) => void
  ): Promise<{
    blob: Blob;
    url: string;
    sizeBytes: number;
    outputName: string;
    diagnostics: string;
    streamMetadata?: StreamMetadataSummary;
  }> {
    return this.runExclusive(async () => {
      onProgress?.(12);
      const ffmpeg = await this.load();
      const nonce = `repair_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
      const inExt = sanitizeFfmpegExtension(file.name.split('.').pop(), 'bin');
      const outExt = targetFormat === 'APNG' ? 'apng' : targetFormat.toLowerCase();
      const inName = `${nonce}_in.${inExt}`;
      const outName = `${nonce}_repaired.${outExt}`;
      this.logRingBuffer = [];

      try {
        await ffmpeg.writeFile(inName, await fetchFile(file));
        onProgress?.(35);
        const args = buildRepairMediaArgs(inName, outName, targetFormat);
        const exitCode = await ffmpeg.exec(args);
        if (exitCode !== 0) {
          const tail = this.logRingBuffer.slice(-4).join(' | ');
          throw new Error(
            `Could not recover valid frames from this file (exit ${exitCode})${tail ? `: ${tail}` : ''}`
          );
        }
        onProgress?.(85);
        const raw = await ffmpeg.readFile(outName);
        const bytes = raw instanceof Uint8Array ? new Uint8Array(raw) : new TextEncoder().encode(String(raw));
        if (bytes.byteLength === 0) {
          throw new Error('Repair produced an empty file; source stream may be completely unrecoverable.');
        }

        const blob = new Blob([bytes.buffer as ArrayBuffer], { type: this.getMimeType(outExt) });
        const meta = parseFFmpegStreamMetadata(this.logRingBuffer);
        const frameMatch = this.logRingBuffer.join('\n').match(/frame=\s*(\d+)/g);
        const lastFrameCount = frameMatch ? frameMatch[frameMatch.length - 1].replace(/\D+/g, '') : null;
        const diagParts = [
          lastFrameCount ? `Recovered ${lastFrameCount} frames` : 'Stream rebuilt cleanly',
          meta.resolution ? meta.resolution : null,
          `Re-muxed to ${targetFormat}`,
        ].filter(Boolean);

        onProgress?.(100);
        const stem = file.name.replace(/\.[^/.]+$/, '') || 'repaired';
        return {
          blob,
          url: URL.createObjectURL(blob),
          sizeBytes: blob.size,
          outputName: `${stem}_repaired.${outExt}`,
          diagnostics: diagParts.join(' · '),
          streamMetadata: meta,
        };
      } finally {
        try {
          await ffmpeg.deleteFile(inName);
        } catch {}
        try {
          await ffmpeg.deleteFile(outName);
        } catch {}
      }
    });
  }

  /**
   * Executes a custom serialized FFmpeg WASM workflow inside Stator's exclusive mutex.
   */
  public async runCustomJob<T>(
    task: (ffmpeg: FFmpeg, helpers: { getLogs: () => string[]; clearRing: () => void; threads: number }) => Promise<T>
  ): Promise<T> {
    return this.runExclusive(async () => {
      const ffmpeg = await this.load();
      this.logRingBuffer = [];
      return task(ffmpeg, {
        getLogs: () => [...this.logRingBuffer],
        clearRing: () => {
          this.logRingBuffer = [];
        },
        threads: this.getAllocatedThreads(),
      });
    });
  }
}

export const ffmpegManager = new FFmpegManager();
