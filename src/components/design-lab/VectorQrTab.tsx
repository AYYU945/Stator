import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  Download,
  Copy,
  Check,
  QrCode,
  Shapes,
  ImagePlus,
  X,
} from 'lucide-react';
import {
  buildQrPayloadText,
  generateStyledQrSvg,
  QrErrorCorrectionLevel,
  QrModuleStyle,
  QrPayloadMode,
  traceBitmapToSvg,
  VectorTraceResult,
} from '../../utils/vectorQrEngine.ts';
import { playUiSound } from '../../lib/uiSound.ts';
import { useAutoSyncSharedFile } from '../../lib/sharedMediaContext.tsx';
import { Button, PrecisionSlider, SegmentedControl, ToggleSwitch } from '../ui/Primitives.tsx';
import { LabDropZone } from '../ui/LabDropZone.tsx';

export interface VectorQrTabProps {
  onToast: (msg: string) => void;
}

export const VectorQrTab: React.FC<VectorQrTabProps> = ({ onToast }) => {
  const [subMode, setSubMode] = useState<'trace' | 'qr'>('trace');

  // --- Bitmap-to-SVG Tracer state ---
  const [traceFile, setTraceFile] = useState<File | null>(null);
  const [tracePreviewUrl, setTracePreviewUrl] = useState<string | null>(null);
  const [maxColors, setMaxColors] = useState(5);
  const [smoothing, setSmoothing] = useState(1);
  const [simplifyTolerance, setSimplifyTolerance] = useState(1.2);
  const [removeBackground, setRemoveBackground] = useState(true);
  const [traceResult, setTraceResult] = useState<VectorTraceResult | null>(null);
  const [copiedSvg, setCopiedSvg] = useState(false);

  const traceBufferRef = useRef<{ rgba: Uint8ClampedArray; w: number; h: number } | null>(null);
  const traceInputRef = useRef<HTMLInputElement>(null);

  // --- QR Code Studio state ---
  const [qrMode, setQrMode] = useState<QrPayloadMode>('text');
  const [qrText, setQrText] = useState('https://github.com/AYYU945/Stator');
  const [wifiSsid, setWifiSsid] = useState('StudioGuest');
  const [wifiPassword, setWifiPassword] = useState('');
  const [wifiEnc, setWifiEnc] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  const [vcardName, setVcardName] = useState('Alex Mercer');
  const [vcardOrg, setVcardOrg] = useState('Stator Studio');
  const [vcardEmail, setVcardEmail] = useState('hello@stator.local');
  const [vcardPhone, setVcardPhone] = useState('');
  const [vcardUrl, setVcardUrl] = useState('https://stator.local');

  const [ecLevel, setEcLevel] = useState<QrErrorCorrectionLevel>('M');
  const [moduleStyle, setModuleStyle] = useState<QrModuleStyle>('rounded');
  const [fgColor, setFgColor] = useState('#191A1D');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [quietZone, setQuietZone] = useState(3);
  const [qrSizePx, setQrSizePx] = useState(1024);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [logoScalePct, setLogoScalePct] = useState(22);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const { registerLocalFile } = useAutoSyncSharedFile(
    { categories: ['image'], excludeSvg: true },
    (file) => {
      void loadTraceImage(file, true);
    }
  );

  const loadTraceImage = async (file: File, fromTray = false) => {
    try {
      const bmp = await createImageBitmap(file);
      const maxEdge = 260;
      const scale = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
      const w = Math.max(24, Math.round(bmp.width * scale));
      const h = Math.max(24, Math.round(bmp.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(bmp, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        traceBufferRef.current = { rgba: new Uint8ClampedArray(data), w, h };
      }
      bmp.close();

      if (tracePreviewUrl) URL.revokeObjectURL(tracePreviewUrl);
      setTracePreviewUrl(URL.createObjectURL(file));
      setTraceFile(file);
      if (!fromTray) {
        registerLocalFile(file);
        playUiSound('click');
      }
    } catch {
      onToast('Could not decode image for vector tracing.');
    }
  };

  useEffect(() => {
    return () => {
      if (tracePreviewUrl) URL.revokeObjectURL(tracePreviewUrl);
    };
  }, [tracePreviewUrl]);

  // Run local vector tracing reactively whenever parameters or image change
  useEffect(() => {
    const buf = traceBufferRef.current;
    if (!buf || !traceFile) {
      setTraceResult(null);
      return;
    }
    const timer = window.setTimeout(() => {
      const res = traceBitmapToSvg(buf.rgba, buf.w, buf.h, {
        maxColors,
        smoothing,
        simplifyTolerance,
        removeBackground,
      });
      setTraceResult(res);
    }, 60);
    return () => window.clearTimeout(timer);
  }, [traceFile, maxColors, smoothing, simplifyTolerance, removeBackground]);

  const tracedSvgDataUrl = useMemo(() => {
    if (!traceResult) return null;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(traceResult.svg)}`;
  }, [traceResult]);

  const handleCopySvg = async (svg: string) => {
    try {
      await navigator.clipboard.writeText(svg);
      setCopiedSvg(true);
      setTimeout(() => setCopiedSvg(false), 1800);
      playUiSound('success');
      onToast('Copied inline SVG markup');
    } catch {
      onToast('Clipboard permission unavailable.');
    }
  };

  const handleDownloadSvg = (svg: string, filename: string) => {
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    playUiSound('success');
    onToast(`Downloaded ${filename}`);
  };

  // --- QR generation ---
  const qrPayload = useMemo(
    () =>
      buildQrPayloadText(qrMode, {
        text: qrText,
        wifiSsid,
        wifiPassword,
        wifiEncryption: wifiEnc,
        vcardName,
        vcardOrg,
        vcardEmail,
        vcardPhone,
        vcardUrl,
      }),
    [qrMode, qrText, wifiSsid, wifiPassword, wifiEnc, vcardName, vcardOrg, vcardEmail, vcardPhone, vcardUrl]
  );

  const qrOutput = useMemo(() => {
    try {
      return generateStyledQrSvg(qrPayload, {
        ecLevel,
        moduleStyle,
        fgColor,
        bgColor,
        quietZone,
        sizePx: qrSizePx,
        logoDataUrl,
        logoScalePct,
      });
    } catch {
      return null;
    }
  }, [qrPayload, ecLevel, moduleStyle, fgColor, bgColor, quietZone, qrSizePx, logoDataUrl, logoScalePct]);

  const qrPreviewDataUrl = useMemo(() => {
    if (!qrOutput) return null;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrOutput.svg)}`;
  }, [qrOutput]);

  const handleDownloadQrPng = async () => {
    if (!qrOutput || !qrPreviewDataUrl) return;
    const img = new Image();
    img.src = qrPreviewDataUrl;
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error('Could not rasterize QR SVG'));
    });
    const canvas = document.createElement('canvas');
    canvas.width = qrSizePx;
    canvas.height = qrSizePx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, qrSizePx, qrSizePx);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stator_qr_${qrSizePx}px.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    playUiSound('success');
    onToast(`Downloaded ${qrSizePx}px QR PNG`);
  };

  const handleUploadLogo = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
        setEcLevel('H');
        playUiSound('click');
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          layoutId="stator-vector-qr-submode"
          ariaLabel="Vector tracer or QR studio"
          size="xs"
          value={subMode}
          onChange={setSubMode}
          options={[
            { value: 'trace', label: 'Bitmap → SVG Tracer' },
            { value: 'qr', label: 'QR Code Studio' },
          ]}
        />
        <span className="text-[11px] font-mono text-[var(--stator-fg-muted)]">
          100% local vector geometry · zero remote calls
        </span>
      </div>

      {/* MODE 1: BITMAP TO SVG TRACER */}
      {subMode === 'trace' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-5">
          <input
            ref={traceInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void loadTraceImage(f);
              e.target.value = '';
            }}
          />

          <LabDropZone
            acceptKinds={['image']}
            expectedLabel="PNG, JPEG, or WebP image"
            onFilesDrop={(files) => {
              if (files[0]) void loadTraceImage(files[0]);
            }}
            onInvalidDrop={onToast}
            className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <Button variant="secondary" size="sm" onClick={() => traceInputRef.current?.click()}>
                <Upload className="w-3.5 h-3.5" />
                <span>{traceFile ? 'Change Image' : 'Upload Logo / Sketch'}</span>
              </Button>
              {traceResult && (
                <span className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  {traceResult.pathCount} layers · {traceResult.nodeCount} nodes · {(traceResult.byteSize / 1024).toFixed(1)} KB
                </span>
              )}
            </div>

            {tracePreviewUrl && tracedSvgDataUrl ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-xl border border-[var(--stator-border)] bg-[#101112] p-3 space-y-1.5">
                  <div className="text-[10px] font-mono text-neutral-400">
                    Source Bitmap
                  </div>
                  <div className="h-[320px] flex items-center justify-center">
                    <img
                      src={tracePreviewUrl}
                      alt="Source bitmap"
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--stator-border)] bg-[#101112] p-3 space-y-1.5">
                  <div className="text-[10px] font-mono text-neutral-400">
                    Traced Vector SVG
                  </div>
                  <div className="h-[320px] flex items-center justify-center bg-[radial-gradient(#26282e_1px,transparent_1px)] [background-size:12px_12px] rounded-lg">
                    <img
                      src={tracedSvgDataUrl}
                      alt="Traced SVG output"
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div
                onClick={() => traceInputRef.current?.click()}
                className="rounded-xl border border-dashed border-[var(--stator-border-control)] py-20 text-center space-y-2 cursor-pointer"
              >
                <Shapes className="w-7 h-7 mx-auto text-[var(--stator-fg-muted)]" />
                <p className="text-sm font-medium text-[var(--stator-fg)]">
                  Convert logos, icons, and flat illustrations into scalable SVG paths
                </p>
                <p className="text-xs text-[var(--stator-fg-muted)]">
                  Deterministic local color quantization + contour polygon simplification.
                </p>
              </div>
            )}

            {traceResult && traceResult.palette.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap pt-1">
                <span className="text-[11px] text-[var(--stator-fg-muted)]">Traced Swatches:</span>
                {traceResult.palette.map((hex) => (
                  <span
                    key={hex}
                    className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--stator-fg)]"
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-sm border border-[var(--stator-border-strong)]"
                      style={{ backgroundColor: hex }}
                    />
                    {hex}
                  </span>
                ))}
              </div>
            )}
          </LabDropZone>

          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <PrecisionSlider
                label="Palette Colors"
                value={maxColors}
                min={2}
                max={12}
                step={1}
                onChange={setMaxColors}
              />
              <PrecisionSlider
                label="Curve Smoothing"
                value={smoothing}
                min={0}
                max={3}
                step={1}
                unit=" passes"
                onChange={setSmoothing}
              />
              <PrecisionSlider
                label="Path Simplification"
                value={simplifyTolerance}
                min={0.4}
                max={3.4}
                step={0.2}
                unit="px"
                onChange={setSimplifyTolerance}
              />
              <div className="flex items-center justify-between gap-2 text-xs text-[var(--stator-fg)] pt-1">
                <span>Drop dominant border background</span>
                <ToggleSwitch
                  checked={removeBackground}
                  onChange={setRemoveBackground}
                  ariaLabel="Drop dominant border background"
                />
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-[var(--stator-border)]">
              <Button
                variant="primary"
                disabled={!traceResult}
                onClick={() => {
                  if (!traceResult) return;
                  const stem = traceFile?.name.replace(/\.[^/.]+$/, '') || 'traced';
                  handleDownloadSvg(traceResult.svg, `${stem}_vector.svg`);
                }}
                className="w-full"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Vector SVG</span>
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!traceResult}
                onClick={() => traceResult && void handleCopySvg(traceResult.svg)}
                className="w-full"
              >
                {copiedSvg ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSvg ? 'Copied SVG Code' : 'Copy Inline <svg>'}</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: QR CODE STUDIO */}
      {subMode === 'qr' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5">
          <input
            ref={logoInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleUploadLogo(f);
              e.target.value = '';
            }}
          />

          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-5 flex flex-col items-center justify-center gap-4 min-h-[420px]">
            {qrPreviewDataUrl && qrOutput ? (
              <>
                <div className="p-5 rounded-2xl bg-[#101112] border border-[var(--stator-border)] shadow-sm">
                  <img
                    src={qrPreviewDataUrl}
                    alt="Generated QR code"
                    className="w-[260px] h-[260px] sm:w-[300px] sm:h-[300px] object-contain rounded-lg"
                  />
                </div>
                <div className="flex items-center gap-4 text-[11px] font-mono tabular-nums text-[var(--stator-fg-muted)]">
                  <span>ISO/IEC 18004 · v{qrOutput.version}</span>
                  <span>{qrOutput.moduleCount}×{qrOutput.moduleCount} modules</span>
                  <span>EC Level {logoDataUrl ? 'H (auto)' : ecLevel}</span>
                </div>
              </>
            ) : (
              <div className="text-center space-y-2 text-xs text-[var(--stator-fg-muted)]">
                <QrCode className="w-7 h-7 mx-auto" />
                <p>Enter a URL, Wi-Fi network, or contact card to generate a local QR code.</p>
              </div>
            )}
          </div>

          <div className="rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border)] p-4 flex flex-col justify-between gap-4">
            <div className="space-y-3.5">
              <SegmentedControl
                layoutId="stator-qr-payload-mode"
                ariaLabel="QR payload mode"
                size="xs"
                fullWidth
                value={qrMode}
                onChange={setQrMode}
                options={[
                  { value: 'text', label: 'URL / Text' },
                  { value: 'wifi', label: 'Wi-Fi' },
                  { value: 'vcard', label: 'vCard' },
                ]}
              />

              {qrMode === 'text' && (
                <textarea
                  value={qrText}
                  onChange={(e) => setQrText(e.target.value)}
                  rows={3}
                  placeholder="https://example.com or any text…"
                  className="w-full px-2.5 py-2 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] font-mono text-xs text-[var(--stator-fg)] resize-none"
                />
              )}

              {qrMode === 'wifi' && (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={wifiSsid}
                    onChange={(e) => setWifiSsid(e.target.value)}
                    placeholder="Wi-Fi SSID"
                    className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                  />
                  <input
                    type="text"
                    value={wifiPassword}
                    onChange={(e) => setWifiPassword(e.target.value)}
                    placeholder="Password (optional for open)"
                    className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                  />
                  <SegmentedControl
                    layoutId="stator-qr-wifi-enc"
                    ariaLabel="Wi-Fi encryption"
                    size="xs"
                    fullWidth
                    value={wifiEnc}
                    onChange={setWifiEnc}
                    options={[
                      { value: 'WPA', label: 'WPA/WPA2' },
                      { value: 'WEP', label: 'WEP' },
                      { value: 'nopass', label: 'Open' },
                    ]}
                  />
                </div>
              )}

              {qrMode === 'vcard' && (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={vcardName}
                    onChange={(e) => setVcardName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                  />
                  <input
                    type="text"
                    value={vcardOrg}
                    onChange={(e) => setVcardOrg(e.target.value)}
                    placeholder="Organization"
                    className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="email"
                      value={vcardEmail}
                      onChange={(e) => setVcardEmail(e.target.value)}
                      placeholder="Email"
                      className="h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                    />
                    <input
                      type="text"
                      value={vcardPhone}
                      onChange={(e) => setVcardPhone(e.target.value)}
                      placeholder="Phone"
                      className="h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                    />
                  </div>
                  <input
                    type="text"
                    value={vcardUrl}
                    onChange={(e) => setVcardUrl(e.target.value)}
                    placeholder="Website URL"
                    className="w-full h-8 px-2.5 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-control)] text-xs text-[var(--stator-fg)]"
                  />
                </div>
              )}

              <div className="space-y-1.5 pt-1 border-t border-[var(--stator-border)]">
                <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                  Module Geometry
                </label>
                <SegmentedControl
                  layoutId="stator-qr-style"
                  ariaLabel="QR module style"
                  size="xs"
                  fullWidth
                  value={moduleStyle}
                  onChange={setModuleStyle}
                  options={[
                    { value: 'square', label: 'Square' },
                    { value: 'rounded', label: 'Rounded' },
                    { value: 'dots', label: 'Dots' },
                  ]}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                  Error Correction
                </label>
                <SegmentedControl
                  layoutId="stator-qr-ec"
                  ariaLabel="QR error correction"
                  size="xs"
                  fullWidth
                  value={ecLevel}
                  onChange={setEcLevel}
                  options={[
                    { value: 'L', label: 'L (7%)' },
                    { value: 'M', label: 'M (15%)' },
                    { value: 'Q', label: 'Q (25%)' },
                    { value: 'H', label: 'H (30%)' },
                  ]}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] text-xs">
                  <span className="text-[var(--stator-fg-muted)]">Modules</span>
                  <input
                    type="color"
                    value={fgColor}
                    onChange={(e) => setFgColor(e.target.value)}
                    className="w-5 h-5 cursor-pointer bg-transparent border-0"
                  />
                </label>
                <label className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[var(--stator-surface-2)] border border-[var(--stator-border)] text-xs">
                  <span className="text-[var(--stator-fg-muted)]">Backdrop</span>
                  <input
                    type="color"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="w-5 h-5 cursor-pointer bg-transparent border-0"
                  />
                </label>
              </div>

              <PrecisionSlider
                label="Quiet Zone"
                value={quietZone}
                min={1}
                max={6}
                step={1}
                unit=" mod"
                onChange={setQuietZone}
              />

              <PrecisionSlider
                label="PNG Export Size"
                value={qrSizePx}
                min={256}
                max={2048}
                step={128}
                unit="px"
                onChange={setQrSizePx}
              />

              <div className="space-y-2 pt-1 border-t border-[var(--stator-border)]">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium text-[var(--stator-fg-muted)]">
                    Center Brand Logo
                  </span>
                  {logoDataUrl ? (
                    <button
                      type="button"
                      onClick={() => setLogoDataUrl(null)}
                      className="text-[11px] text-[var(--stator-fg-muted)] hover:text-red-500 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3 h-3" /> Remove
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="text-[11px] font-medium text-[var(--stator-fg)] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ImagePlus className="w-3 h-3" /> Add Logo
                    </button>
                  )}
                </div>
                {logoDataUrl && (
                  <PrecisionSlider
                    label="Logo Size"
                    value={logoScalePct}
                    min={14}
                    max={26}
                    step={1}
                    unit="%"
                    onChange={setLogoScalePct}
                  />
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[var(--stator-border)]">
              <Button
                variant="primary"
                disabled={!qrOutput}
                onClick={() => qrOutput && handleDownloadSvg(qrOutput.svg, 'stator_qrcode.svg')}
              >
                <Download className="w-3.5 h-3.5" />
                <span>SVG</span>
              </Button>
              <Button
                variant="secondary"
                disabled={!qrOutput}
                onClick={() => void handleDownloadQrPng()}
              >
                <Download className="w-3.5 h-3.5" />
                <span>PNG</span>
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
