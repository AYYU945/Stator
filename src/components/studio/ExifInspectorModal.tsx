import React, { useEffect, useState } from 'react';
import {
  X,
  ShieldAlert,
  ShieldCheck,
  Copy,
  Check,
  Camera,
  Aperture,
  Palette,
  Info,
  MapPin,
  Loader2,
} from 'lucide-react';
import { FileTypeCategory, formatFileSize, StreamMetadataSummary } from '../../types/queue.ts';
import {
  ExifInspectionReport,
  ExifTagEntry,
  inspectImageExif,
} from '../../utils/exifInspector.ts';

interface ExifInspectorModalProps {
  open: boolean;
  file: File | null;
  category: FileTypeCategory;
  dimensions?: string;
  duration?: string;
  streamMetadata?: StreamMetadataSummary;
  stripMetadataEnabled: boolean;
  onToggleStripMetadata: (next: boolean) => void;
  onClose: () => void;
}

export const ExifInspectorModal: React.FC<ExifInspectorModalProps> = ({
  open,
  file,
  category,
  dimensions,
  duration,
  streamMetadata,
  stripMetadataEnabled,
  onToggleStripMetadata,
  onClose,
}) => {
  const [report, setReport] = useState<ExifInspectionReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open || !file) return;
    let active = true;
    if (category === 'image') {
      setLoading(true);
      inspectImageExif(file)
        .then((res) => {
          if (active) setReport(res);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      setReport(null);
      setLoading(false);
    }
    return () => {
      active = false;
    };
  }, [open, file, category]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !file) return null;

  const handleCopyJson = async () => {
    const payload =
      category === 'image' && report
        ? report
        : {
            fileName: file.name,
            fileSize: file.size,
            mimeType: file.type,
            dimensions,
            duration,
            streamMetadata: streamMetadata || {},
          };
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const renderGroup = (
    title: string,
    icon: React.ReactNode,
    entries: ExifTagEntry[],
    highlightSensitive = false
  ) => {
    if (entries.length === 0) return null;
    return (
      <div className="border border-[#E6E5E1] dark:border-[#24262A] rounded-lg overflow-hidden">
        <div
          className={`px-3.5 py-2 flex items-center justify-between border-b border-[#E6E5E1] dark:border-[#24262A] ${
            highlightSensitive
              ? 'bg-[#FFF5F5] dark:bg-[#231518]'
              : 'bg-[#FAF9F7] dark:bg-[#141518]'
          }`}
        >
          <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-[#292A2D] dark:text-[#F4F3F0]">
            {icon}
            {title}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-[#6B6D72] dark:text-[#8E9196]">
            {entries.length} {entries.length === 1 ? 'tag' : 'tags'}
          </span>
        </div>
        <div className="divide-y divide-[#EFECE7] dark:divide-[#202226] bg-white dark:bg-[#18191B]">
          {entries.map((entry) => (
            <div
              key={`${entry.key}-${entry.label}`}
              className="px-3.5 py-2 flex items-start justify-between gap-4 text-[12px]"
            >
              <span className="text-[#6B6D72] dark:text-[#989A9F] shrink-0">{entry.label}</span>
              <span
                className={`font-mono text-right break-all tabular-nums ${
                  entry.sensitive
                    ? 'text-[#D92D4B] dark:text-[#FB7185] font-medium'
                    : 'text-[#292A2D] dark:text-[#F4F3F0]'
                }`}
              >
                {entry.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const privacyCount = report?.groups.privacy.length || 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="EXIF and Metadata Inspector"
    >
      <div
        className="w-full max-w-2xl max-h-[86vh] flex flex-col bg-white dark:bg-[#18191B] border border-[#E6E5E1] dark:border-[#2A2C30] rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E6E5E1] dark:border-[#24262A] flex items-center justify-between gap-4 bg-[#FAF9F7] dark:bg-[#141518]">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-[#292A2D] dark:text-[#F4F3F0] tracking-tight">
              Metadata &amp; EXIF Inspector
            </h2>
            <p className="text-[12px] text-[#6B6D72] dark:text-[#8E9196] truncate font-mono mt-0.5">
              {file.name} · {formatFileSize(file.size)}
              {dimensions ? ` · ${dimensions}` : ''}
              {duration ? ` · ${duration}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyJson}
              className="px-2.5 py-1.5 rounded-md border border-[#DCDAD5] dark:border-[#2E3036] text-[12px] font-medium text-[#292A2D] dark:text-[#F4F3F0] hover:bg-[#F3F2EE] dark:hover:bg-[#222428] flex items-center gap-1.5 transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied JSON' : 'Copy JSON'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close metadata inspector"
              className="p-1.5 rounded-md text-[#6B6D72] hover:text-[#292A2D] dark:hover:text-white hover:bg-[#F3F2EE] dark:hover:bg-[#222428] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center gap-2 text-[#6B6D72] dark:text-[#8E9196]">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="text-[13px]">Parsing binary headers locally…</span>
            </div>
          ) : category === 'image' && report ? (
            <>
              {/* Privacy status banner */}
              <div
                className={`p-3.5 rounded-lg border flex items-start justify-between gap-4 ${
                  report.hasGps || privacyCount > 0
                    ? 'bg-[#FFF5F5] dark:bg-[#231518] border-[#F6C8D0] dark:border-[#53232D]'
                    : 'bg-[#F5FBF8] dark:bg-[#13221C] border-[#CBEAD9] dark:border-[#214536]'
                }`}
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {report.hasGps || privacyCount > 0 ? (
                    <ShieldAlert className="w-4 h-4 text-[#D92D4B] dark:text-[#FB7185] shrink-0 mt-0.5" />
                  ) : (
                    <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  )}
                  <div className="text-[12px] leading-relaxed">
                    <div className="font-semibold text-[#292A2D] dark:text-[#F4F3F0]">
                      {report.hasGps
                        ? 'Embedded GPS coordinates detected in image header'
                        : privacyCount > 0
                        ? `${privacyCount} identifying metadata ${privacyCount === 1 ? 'tag' : 'tags'} present`
                        : 'No GPS or sensitive owner tags detected'}
                    </div>
                    <p className="text-[#6B6D72] dark:text-[#989A9F] mt-0.5">
                      {stripMetadataEnabled
                        ? 'Strip Metadata is enabled — exported image will contain clean pixel data only.'
                        : 'Canvas/WASM re-encoding strips EXIF headers automatically when Strip Metadata is active.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleStripMetadata(!stripMetadataEnabled)}
                  className={`shrink-0 px-3 py-1.5 rounded-md text-[12px] font-semibold transition-colors ${
                    stripMetadataEnabled
                      ? 'bg-[#292A2D] text-white dark:bg-[#F4F3F0] dark:text-[#101112]'
                      : 'bg-[#D92D4B] text-white hover:bg-[#BE233E]'
                  }`}
                >
                  {stripMetadataEnabled ? 'Strip Enabled' : 'Enable Strip'}
                </button>
              </div>

              {!report.hasAnyMetadata ? (
                <div className="py-8 text-center border border-dashed border-[#DCDAD5] dark:border-[#2E3036] rounded-lg">
                  <Info className="w-5 h-5 mx-auto text-[#6B6D72] dark:text-[#8E9196] mb-2" />
                  <p className="text-[13px] font-medium text-[#292A2D] dark:text-[#F4F3F0]">
                    No EXIF, GPS, XMP, or IPTC tags found
                  </p>
                  <p className="text-[12px] text-[#6B6D72] dark:text-[#8E9196] mt-1">
                    This file only contains standard container dimensions and pixel payload.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {renderGroup(
                    'Privacy, Location & Device Identity',
                    <MapPin className="w-3.5 h-3.5 text-[#D92D4B]" />,
                    report.groups.privacy,
                    true
                  )}
                  {renderGroup(
                    'Camera & Capture Time',
                    <Camera className="w-3.5 h-3.5 text-[#6B6D72]" />,
                    report.groups.camera
                  )}
                  {renderGroup(
                    'Exposure & Optics',
                    <Aperture className="w-3.5 h-3.5 text-[#6B6D72]" />,
                    report.groups.exposure
                  )}
                  {renderGroup(
                    'Color Profile & Geometry',
                    <Palette className="w-3.5 h-3.5 text-[#6B6D72]" />,
                    report.groups.color
                  )}
                  {renderGroup(
                    'Additional Header Tags',
                    <Info className="w-3.5 h-3.5 text-[#6B6D72]" />,
                    report.groups.other
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="p-3.5 rounded-lg border border-[#E6E5E1] dark:border-[#24262A] bg-[#FAF9F7] dark:bg-[#141518] flex items-center justify-between gap-4">
                <div className="text-[12px]">
                  <div className="font-semibold text-[#292A2D] dark:text-[#F4F3F0]">
                    Container Metadata Stripping (`-map_metadata -1`)
                  </div>
                  <p className="text-[#6B6D72] dark:text-[#8E9196] mt-0.5">
                    Removes creation timestamps, GPS location atoms, encoder software, and device tags during export.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onToggleStripMetadata(!stripMetadataEnabled)}
                  className={`shrink-0 px-3 py-1.5 rounded-md text-[12px] font-semibold transition-colors ${
                    stripMetadataEnabled
                      ? 'bg-[#292A2D] text-white dark:bg-[#F4F3F0] dark:text-[#101112]'
                      : 'border border-[#DCDAD5] dark:border-[#2E3036] text-[#292A2D] dark:text-[#F4F3F0]'
                  }`}
                >
                  {stripMetadataEnabled ? 'Strip Enabled' : 'Enable Strip'}
                </button>
              </div>

              {renderGroup('Container & Stream Inspection', <Info className="w-3.5 h-3.5 text-[#6B6D72]" />, [
                { key: 'name', label: 'Filename', value: file.name },
                { key: 'mime', label: 'MIME Type', value: file.type || 'Unknown' },
                { key: 'size', label: 'File Size', value: formatFileSize(file.size) },
                ...(dimensions ? [{ key: 'dims', label: 'Dimensions', value: dimensions }] : []),
                ...(duration ? [{ key: 'dur', label: 'Duration', value: duration }] : []),
                ...(streamMetadata?.videoCodec
                  ? [{ key: 'vcodec', label: 'Video Codec', value: streamMetadata.videoCodec }]
                  : []),
                ...(streamMetadata?.fps
                  ? [{ key: 'fps', label: 'Frame Rate', value: streamMetadata.fps }]
                  : []),
                ...(streamMetadata?.audioCodec
                  ? [{ key: 'acodec', label: 'Audio Codec', value: streamMetadata.audioCodec }]
                  : []),
                ...(streamMetadata?.sampleRate
                  ? [{ key: 'sr', label: 'Sample Rate', value: streamMetadata.sampleRate }]
                  : []),
                ...(streamMetadata?.bitrate
                  ? [{ key: 'br', label: 'Overall Bitrate', value: streamMetadata.bitrate }]
                  : []),
              ])}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
