import React, { useRef, useState } from 'react';
import { Upload, Activity, Copy, Download, Loader2 } from 'lucide-react';
import {
  analyzeDeepMediaFile,
  DeepMediaAnalysisReport,
} from '../../utils/devToolsEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useSharedMedia } from '../../lib/sharedMediaContext.tsx';
import { Button, ToggleSwitch } from '../ui/Primitives.tsx';
import { LabDropZone } from '../ui/LabDropZone.tsx';

export interface StreamAnalyzerTabProps {
  onToast: (msg: string) => void;
}

export const StreamAnalyzerTab: React.FC<StreamAnalyzerTabProps> = ({ onToast }) => {
  const [measureLoudness, setMeasureLoudness] = useState(true);
  const [analyzing, setAnalyzing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [report, setReport] = useState<DeepMediaAnalysisReport | null>(null);
  const [showRawLogs, setShowRawLogs] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const sharedMedia = useSharedMedia();
  const activeTrayMedia = sharedMedia?.findCompatibleAsset({
    categories: ['video', 'audio', 'image'],
  });

  const handleAnalyze = async (file: File, fromTray = false) => {
    if (!fromTray) sharedMedia?.registerFiles([file], true);
    setAnalyzing(true);
    setProgress(5);
    try {
      const res = await analyzeDeepMediaFile(file, measureLoudness, setProgress);
      setReport(res);
      playUiSound('success');
      onToast(`Analyzed ${file.name}`);
    } catch (err: any) {
      onToast(err?.message || 'Media inspection failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const copyJson = async () => {
    if (!report) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      playUiSound('tick');
      onToast('Copied JSON analysis report');
    } catch {
      onToast('Clipboard unavailable.');
    }
  };

  const downloadJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.fileName.replace(/\.[^/.]+$/, '')}_probe.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    playUiSound('success');
  };

  return (
    <LabDropZone
      acceptKinds={['video', 'audio', 'image']}
      expectedLabel="video, audio, or image file"
      onFilesDrop={(files) => {
        if (files[0]) void handleAnalyze(files[0]);
      }}
      onInvalidDrop={onToast}
      className="space-y-4"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,audio/*,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleAnalyze(f);
          e.target.value = '';
        }}
      />

      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button
            variant="primary"
            size="sm"
            disabled={analyzing}
            onClick={() => fileInputRef.current?.click()}
          >
            {analyzing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Inspecting ({progress}%)…</span>
              </>
            ) : (
              <>
                <Upload className="w-3.5 h-3.5" />
                <span>{report ? 'Inspect Another File' : 'Inspect Media File'}</span>
              </>
            )}
          </Button>
          {activeTrayMedia && !analyzing && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleAnalyze(activeTrayMedia.file, true)}
            >
              <Activity className="w-3.5 h-3.5" />
              <span className="truncate max-w-[180px]">Analyze {activeTrayMedia.name}</span>
            </Button>
          )}
          <div className="flex items-center gap-2 text-xs text-[var(--stator-fg-muted)]">
            <span>Measure EBU R128 LUFS</span>
            <ToggleSwitch
              ariaLabel="Measure integrated LUFS loudness"
              checked={measureLoudness}
              onChange={setMeasureLoudness}
            />
          </div>
        </div>

        {report && (
          <div className="flex items-center gap-1.5">
            <Button variant="secondary" size="sm" onClick={() => void copyJson()}>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy JSON</span>
            </Button>
            <Button variant="secondary" size="sm" onClick={downloadJson}>
              <Download className="w-3.5 h-3.5" />
              <span>JSON</span>
            </Button>
          </div>
        )}
      </div>

      {!report ? (
        <div className="rounded-xl bg-[var(--stator-surface)] border border-dashed border-[var(--stator-border-control)] py-14 px-6 text-center space-y-2">
          <Activity className="w-7 h-7 mx-auto text-[var(--stator-fg-muted)]" />
          <p className="text-sm font-semibold text-[var(--stator-fg)]">
            Deep Stream &amp; Broadcast Loudness Analyzer
          </p>
          <p className="text-xs text-[var(--stator-fg-muted)] max-w-md mx-auto">
            Probe container codecs, pixel format, color space, bitrate, FPS, plus EBU R128 Integrated LUFS, Loudness Range (LRA), True Peak dBTP, RMS, and Crest Factor.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Stream Technical Specs */}
            <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-2.5">
              <h3 className="text-xs font-semibold text-[var(--stator-fg)]">
                Container &amp; Stream Probe
              </h3>
              <dl className="divide-y divide-[var(--stator-border)] text-xs">
                {[
                  ['File Name', report.fileName],
                  ['Container / Size', `${report.container} · ${(report.fileSizeBytes / 1024).toFixed(1)} KB`],
                  [
                    'Duration',
                    report.durationSec !== undefined ? `${report.durationSec.toFixed(2)} sec` : '—',
                  ],
                  ['Video Codec', report.codecProfile || report.streamMetadata.videoCodec || '—'],
                  [
                    'Resolution / FPS',
                    report.streamMetadata.resolution
                      ? `${report.streamMetadata.resolution}${report.streamMetadata.fps ? ` @ ${report.streamMetadata.fps} fps` : ''}`
                      : '—',
                  ],
                  ['Pixel Format', report.pixelFormat || '—'],
                  ['Color Space', report.colorSpace || '—'],
                  ['Overall Bitrate', report.streamMetadata.bitrate || '—'],
                  [
                    'Audio Stream',
                    report.streamMetadata.audioCodec
                      ? `${report.streamMetadata.audioCodec}${report.streamMetadata.sampleRate ? ` · ${report.streamMetadata.sampleRate}` : ''}${report.loudness?.channels ? ` · ${report.loudness.channels}ch` : ''}`
                      : 'None detected',
                  ],
                ].map(([label, val]) => (
                  <div key={label} className="py-1.5 flex items-center justify-between gap-4">
                    <dt className="text-[var(--stator-fg-muted)]">{label}</dt>
                    <dd className="font-mono tabular-nums text-[var(--stator-fg)] text-right truncate max-w-[240px]">
                      {val}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Audio Loudness Telemetry */}
            <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-2.5">
              <h3 className="text-xs font-semibold text-[var(--stator-fg)]">
                Broadcast Loudness &amp; Dynamics
              </h3>
              {report.loudness ? (
                <dl className="divide-y divide-[var(--stator-border)] text-xs">
                  {[
                    [
                      'Integrated Loudness (EBU R128)',
                      report.loudness.integratedLufs !== undefined
                        ? `${report.loudness.integratedLufs} LUFS`
                        : '—',
                    ],
                    [
                      'Loudness Range (LRA)',
                      report.loudness.loudnessRangeLu !== undefined
                        ? `${report.loudness.loudnessRangeLu} LU`
                        : '—',
                    ],
                    [
                      'True Peak',
                      report.loudness.truePeakDbtp !== undefined
                        ? `${report.loudness.truePeakDbtp} dBTP`
                        : '—',
                    ],
                    [
                      'PCM RMS Level',
                      report.loudness.rmsDbfs !== undefined ? `${report.loudness.rmsDbfs} dBFS` : '—',
                    ],
                    [
                      'Sample Peak',
                      report.loudness.peakDbfs !== undefined
                        ? `${report.loudness.peakDbfs} dBFS`
                        : '—',
                    ],
                    [
                      'Crest Factor',
                      report.loudness.crestFactorDb !== undefined
                        ? `${report.loudness.crestFactorDb} dB`
                        : '—',
                    ],
                    [
                      'PCM Sample Rate / Channels',
                      report.loudness.sampleRateHz
                        ? `${report.loudness.sampleRateHz} Hz · ${report.loudness.channels || 1}ch`
                        : '—',
                    ],
                  ].map(([label, val]) => (
                    <div key={label} className="py-1.5 flex items-center justify-between gap-4">
                      <dt className="text-[var(--stator-fg-muted)]">{label}</dt>
                      <dd className="font-mono tabular-nums text-[var(--stator-fg)] text-right">
                        {val}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <p className="text-xs text-[var(--stator-fg-muted)] py-6">
                  No audio loudness metrics available for this file type (still image or loudness scan disabled).
                </p>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-2">
            <button
              type="button"
              onClick={() => setShowRawLogs((v) => !v)}
              className="text-xs font-medium text-[var(--stator-fg)] hover:underline cursor-pointer"
            >
              {showRawLogs ? 'Hide Raw FFmpeg Probe Tail' : 'Show Raw FFmpeg Probe Tail'}
            </button>
            {showRawLogs && (
              <pre className="p-3 rounded-lg bg-[#101112] text-[#C8CBD3] font-mono text-[10px] overflow-x-auto max-h-56">
                {report.rawLogTail.join('\n') || '(No probe log lines captured)'}
              </pre>
            )}
          </div>
        </div>
      )}
    </LabDropZone>
  );
};
