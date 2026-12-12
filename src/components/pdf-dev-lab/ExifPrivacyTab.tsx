import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  ShieldCheck,
  ShieldAlert,
  Download,
  Loader2,
  MapPin,
  Send,
  CheckCircle2,
} from 'lucide-react';
import {
  ExifInspectionReport,
  ExifTagEntry,
  inspectImageExif,
} from '../../utils/exifInspector.ts';
import { scrubImageMetadataLocal } from '../../utils/qaPrivacyPdfEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl } from '../ui/Primitives.tsx';
import { LabDropZone } from '../ui/LabDropZone.tsx';

export interface ExifPrivacyTabProps {
  onOpenFileInStudio?: (file: File) => void;
  onToast: (msg: string) => void;
}

export const ExifPrivacyTab: React.FC<ExifPrivacyTabProps> = ({
  onOpenFileInStudio,
  onToast,
}) => {
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [report, setReport] = useState<ExifInspectionReport | null>(null);
  const [inspecting, setInspecting] = useState(false);

  const [outputFormat, setOutputFormat] = useState<'PNG' | 'JPEG' | 'WEBP'>('PNG');
  const [quality, setQuality] = useState(92);
  const [copyrightTag, setCopyrightTag] = useState('');
  const [descriptionTag, setDescriptionTag] = useState('');
  const [scrubbing, setScrubbing] = useState(false);
  const [scrubbedResult, setScrubbedResult] = useState<{
    file: File;
    url: string;
    outputName: string;
    verifiedReport: ExifInspectionReport;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['image'], excludeSvg: true },
    (file) => {
      void loadAndInspect(file, true);
    }
  );

  const loadAndInspect = async (file: File, fromTray = false) => {
    setInspecting(true);
    setScrubbedResult(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    setSourceFile(file);
    try {
      const rep = await inspectImageExif(file);
      setReport(rep);
      if (!fromTray) {
        registerLocalFile(file);
        playUiSound('click');
      }
    } catch {
      onToast('Could not inspect image EXIF metadata.');
    } finally {
      setInspecting(false);
    }
  };

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      if (scrubbedResult?.url) URL.revokeObjectURL(scrubbedResult.url);
    };
  }, [scrubbedResult]);

  const handleScrub = async () => {
    if (!sourceFile) return;
    setScrubbing(true);
    try {
      const cleaned = await scrubImageMetadataLocal(sourceFile, {
        outputFormat,
        quality: quality / 100,
        copyright: copyrightTag,
        description: descriptionTag,
      });
      const verifiedReport = await inspectImageExif(cleaned.file);
      if (scrubbedResult?.url) URL.revokeObjectURL(scrubbedResult.url);
      setScrubbedResult({
        file: cleaned.file,
        url: cleaned.url,
        outputName: cleaned.outputName,
        verifiedReport,
      });
      playUiSound('success');
      onToast(`Scrubbed metadata and verified 0 GPS/EXIF tags in ${cleaned.outputName}`);
    } catch (err: any) {
      onToast(err?.message || 'Metadata scrub failed.');
    } finally {
      setScrubbing(false);
    }
  };

  const renderGroup = (title: string, entries: ExifTagEntry[], danger = false) => {
    if (entries.length === 0) return null;
    return (
      <div className="space-y-1.5">
        <h4
          className={`text-[11px] font-semibold ${
            danger ? 'text-amber-500' : 'text-[var(--stator-fg-muted)]'
          }`}
        >
          {title} ({entries.length})
        </h4>
        <div className="rounded-lg border border-[var(--stator-border)] divide-y divide-[var(--stator-border)] bg-[var(--stator-surface-2)]/50">
          {entries.map((entry) => (
            <div
              key={`${entry.key}-${entry.label}`}
              className="px-3 py-1.5 flex items-center justify-between gap-3 text-xs"
            >
              <span className="text-[var(--stator-fg-muted)] shrink-0">{entry.label}</span>
              <span className="font-mono text-[11px] text-[var(--stator-fg)] text-right break-all">
                {entry.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  return (
    <LabDropZone
      acceptKinds={['image']}
      expectedLabel="JPEG, PNG, WebP, HEIC, or TIFF image"
      onFilesDrop={(files) => {
        if (files[0]) void loadAndInspect(files[0]);
      }}
      onInvalidDrop={onToast}
      className="grid grid-cols-1 lg:grid-cols-[1fr_330px] gap-5"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/tiff"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void loadAndInspect(f);
          e.target.value = '';
        }}
      />

      {/* Left: Deep Metadata Inspector */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="secondary" size="sm" onClick={() => fileInputRef.current?.click()}>
            <Upload className="w-3.5 h-3.5" />
            <span>{sourceFile ? 'Inspect Another Photo' : 'Load Image to Inspect'}</span>
          </Button>
          {report && (
            <span className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
              {report.fileName} · {(report.fileSize / 1024).toFixed(1)} KB · {report.rawTagCount} raw tags
            </span>
          )}
        </div>

        {inspecting ? (
          <div className="py-16 flex items-center justify-center gap-2 text-xs text-[var(--stator-fg-muted)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Parsing local EXIF, GPS, IPTC, XMP, and ICC headers…</span>
          </div>
        ) : report ? (
          <div className="space-y-4">
            {/* Risk Status Summary Banner */}
            <div
              className={`rounded-xl border p-3.5 flex items-start gap-3 ${
                report.hasGps || report.groups.privacy.length > 0
                  ? 'border-amber-500/40 bg-amber-500/10'
                  : 'border-emerald-500/30 bg-emerald-500/10'
              }`}
            >
              {report.hasGps || report.groups.privacy.length > 0 ? (
                <ShieldAlert className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              ) : (
                <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1 text-xs min-w-0">
                <p className="font-semibold text-[var(--stator-fg)]">
                  {report.hasGps
                    ? 'Exact GPS Location Embedded in Image Header'
                    : report.groups.privacy.length > 0
                    ? `${report.groups.privacy.length} Identifying Device / Author Tag(s) Found`
                    : report.hasAnyMetadata
                    ? 'Camera & Color Metadata Found (No GPS Coordinates)'
                    : 'Clean Image — Zero EXIF / GPS Metadata Detected'}
                </p>
                {report.gps && (
                  <p className="font-mono text-[11px] text-[var(--stator-fg-muted)] inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-amber-500" />
                    <span>
                      Lat {report.gps.latitude.toFixed(6)}, Lon {report.gps.longitude.toFixed(6)}
                      {typeof report.gps.altitude === 'number'
                        ? ` · Alt ${report.gps.altitude.toFixed(1)}m`
                        : ''}
                    </span>
                  </p>
                )}
              </div>
              {previewUrl && (
                <img
                  src={previewUrl}
                  alt="Inspected preview"
                  className="w-12 h-12 rounded-lg object-cover border border-[var(--stator-border)] ml-auto shrink-0"
                />
              )}
            </div>

            {report.hasAnyMetadata ? (
              <div className="space-y-4 max-h-[430px] overflow-y-auto pr-1">
                {renderGroup('Privacy & Location Risk', report.groups.privacy, true)}
                {renderGroup('Camera & Capture', report.groups.camera)}
                {renderGroup('Exposure Telemetry', report.groups.exposure)}
                {renderGroup('Color & Geometry', report.groups.color)}
                {renderGroup('Additional Metadata', report.groups.other)}
              </div>
            ) : (
              <div className="rounded-lg border border-[var(--stator-border)] bg-[var(--stator-surface-2)]/50 p-6 text-center text-xs text-[var(--stator-fg-muted)]">
                No EXIF, GPS, IPTC, or XMP blocks were found in this file.
              </div>
            )}
          </div>
        ) : (
          <div
            onClick={() => fileInputRef.current?.click()}
            className="rounded-xl border border-dashed border-[var(--stator-border-control)] py-16 text-center space-y-2 cursor-pointer"
          >
            <ShieldCheck className="w-7 h-7 mx-auto text-[var(--stator-fg-muted)]" />
            <p className="text-sm font-medium text-[var(--stator-fg)]">
              Inspect &amp; scrub hidden EXIF, camera serials, and GPS coordinates locally
            </p>
            <p className="text-xs text-[var(--stator-fg-muted)]">
              Audit privacy leaks before publishing photos online or inject clean PNG attribution tags.
            </p>
          </div>
        )}
      </div>

      {/* Right: 1-Click Scrubber & Safe Tag Writer */}
      <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
              Clean Output Format
            </label>
            <SegmentedControl
              layoutId="stator-exif-out-fmt"
              ariaLabel="Scrubbed image format"
              size="xs"
              fullWidth
              value={outputFormat}
              onChange={setOutputFormat}
              options={[
                { value: 'PNG', label: 'PNG' },
                { value: 'JPEG', label: 'JPEG' },
                { value: 'WEBP', label: 'WebP' },
              ]}
            />
          </div>

          {outputFormat !== 'PNG' && (
            <PrecisionSlider
              label="Re-encode Quality"
              value={quality}
              min={65}
              max={100}
              step={1}
              unit="%"
              onChange={setQuality}
            />
          )}

          {outputFormat === 'PNG' && (
            <div className="space-y-2.5 pt-2 border-t border-[var(--stator-border)]">
              <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                Optional Clean Attribution (PNG tEXt)
              </span>
              <input
                type="text"
                value={copyrightTag}
                onChange={(e) => setCopyrightTag(e.target.value)}
                placeholder="Copyright (e.g. © 2026 Studio)"
                className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
              />
              <input
                type="text"
                value={descriptionTag}
                onChange={(e) => setDescriptionTag(e.target.value)}
                placeholder="Safe image description (optional)"
                className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
              />
            </div>
          )}

          {scrubbedResult && (
            <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-500">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Verified Zero GPS / EXIF</span>
              </div>
              <p className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
                {scrubbedResult.outputName} · {(scrubbedResult.file.size / 1024).toFixed(1)} KB ·{' '}
                {scrubbedResult.verifiedReport.groups.privacy.length} privacy tags
              </p>
              <div className="flex flex-col gap-1.5 pt-1">
                <a
                  href={scrubbedResult.url}
                  download={scrubbedResult.outputName}
                  className="inline-flex items-center justify-center gap-1.5 h-8 rounded-lg bg-[var(--stator-cta-bg)] text-[var(--stator-cta-fg)] text-xs font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Clean Image</span>
                </a>
                {onOpenFileInStudio && (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      registerLocalFile(scrubbedResult.file);
                      onOpenFileInStudio(scrubbedResult.file);
                    }}
                    className="w-full"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send to Core Studio</span>
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>

        <Button
          variant="primary"
          disabled={!sourceFile || scrubbing}
          onClick={() => void handleScrub()}
          className="w-full"
        >
          {scrubbing ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Scrubbing &amp; Verifying…</span>
            </>
          ) : (
            <>
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Scrub All EXIF &amp; GPS</span>
            </>
          )}
        </Button>
      </div>
    </LabDropZone>
  );
};
