import heroDarkroomImg from '../../assets/images/stator_hero_darkroom_1796582510352.jpg';
import colorGradeStillImg from '../../assets/images/stator_color_grade_still_1796582511605.jpg';
import motionCinemaImg from '../../assets/images/stator_motion_cinema_1796582511636.jpg';
import audioAcousticImg from '../../assets/images/stator_audio_acoustic_1796582511944.jpg';
import type { UnifiedStudioMode } from '../../lib/sharedMediaContext.tsx';
import type { NavToolId } from '../../types/settings.ts';
import type { DesignLabTabId } from '../DesignLabPanel.tsx';
import type { MotionLabTabId } from '../MotionLabPanel.tsx';
import type { AudioLabTabId } from '../AudioLabPanel.tsx';
import type { PdfDevLabTabId } from '../PdfDevLabPanel.tsx';
import type { GifStudioTabId } from '../gif-studio/types.ts';

export type LandingLaunchTarget =
  | { kind: 'nav'; nav: NavToolId }
  | { kind: 'mode'; mode: UnifiedStudioMode }
  | { kind: 'design'; tab: DesignLabTabId }
  | { kind: 'motion'; tab: MotionLabTabId }
  | { kind: 'audio'; tab: AudioLabTabId }
  | { kind: 'pdf-dev'; tab: PdfDevLabTabId }
  | { kind: 'gif'; tab: GifStudioTabId };

export interface WorkspaceSubToolLink {
  label: string;
  target: LandingLaunchTarget;
}

export interface LandingWorkspaceItem {
  id: UnifiedStudioMode;
  index: string;
  title: string;
  shortTitle: string;
  summary: string;
  metaLine: string;
  ctaLabel: string;
  launchTarget: LandingLaunchTarget;
  image?: string;
  imageAlt?: string;
  bentoSpan: 'wide' | 'narrow';
  subTools: WorkspaceSubToolLink[];
}

export const LANDING_WORKSPACES: LandingWorkspaceItem[] = [
  {
    id: 'core',
    index: '01.',
    title: 'Core Media Studio',
    shortTitle: 'Core Studio',
    summary:
      'Transcode video, images, and audio locally with adaptive target-MB compression, interactive before/after inspection, dual-handle trimming, and folder-preserving ZIP batch exports.',
    metaLine: 'WebCodecs · Self-hosted FFmpeg WASM · OffscreenCanvas Workers',
    ctaLabel: 'Open Core Studio',
    launchTarget: { kind: 'mode', mode: 'core' },
    image: heroDarkroomImg,
    imageAlt: 'Anodized black precision camera lens rings and knurled metal dial on dark basalt',
    bentoSpan: 'wide',
    subTools: [
      { label: 'Converter', target: { kind: 'nav', nav: 'converter' } },
      { label: 'Smart Compressor', target: { kind: 'nav', nav: 'compressor' } },
      { label: 'Video Editor', target: { kind: 'nav', nav: 'video' } },
      { label: 'Image Studio', target: { kind: 'nav', nav: 'images' } },
      { label: 'Quality Lab', target: { kind: 'nav', nav: 'quality-lab' } },
      { label: 'Smart Pipelines', target: { kind: 'nav', nav: 'pipelines' } },
    ],
  },
  {
    id: 'design-lab',
    index: '02.',
    title: 'Design Lab',
    shortTitle: 'Design Lab',
    summary:
      'Remove backgrounds with edge-aware cutout brushes, mark up screenshots with numbered callouts and redaction loupes, grade with spline tone curves and .cube 3D LUTs, trace bitmaps to SVG, and generate styled QR codes.',
    metaLine: '8 integrated tools · Non-destructive canvas · Retina PNG & SVG export',
    ctaLabel: 'Open Design Lab',
    launchTarget: { kind: 'mode', mode: 'design-lab' },
    image: colorGradeStillImg,
    imageAlt: 'Minimalist concrete and travertine architecture under crisp late-afternoon sunlight',
    bentoSpan: 'narrow',
    subTools: [
      { label: 'BG Remover', target: { kind: 'design', tab: 'bg-remover' } },
      { label: 'Markup Studio', target: { kind: 'design', tab: 'markup' } },
      { label: 'Color Grade & LUTs', target: { kind: 'design', tab: 'color-grade' } },
      { label: 'Trace & QR', target: { kind: 'design', tab: 'trace-qr' } },
      { label: 'Mockups', target: { kind: 'design', tab: 'mockup' } },
      { label: 'SVG Optimizer', target: { kind: 'design', tab: 'svg' } },
    ],
  },
  {
    id: 'motion-lab',
    index: '03.',
    title: 'Motion Lab',
    shortTitle: 'Motion Lab',
    summary:
      'Stitch multi-clip timelines with crossfade transitions, edit and shift .SRT/.VTT subtitle cues in real time, burn kinetic captions, build contact-sheet storyboards, compose split-screen layouts, and render podcast audiograms.',
    metaLine: '6 video workflows · FFmpeg filtergraphs · Hard-burn subtitles',
    ctaLabel: 'Open Motion Lab',
    launchTarget: { kind: 'mode', mode: 'motion-lab' },
    image: motionCinemaImg,
    imageAlt: 'Modernist steel and glass pavilion overlooking misty twilight ridges',
    bentoSpan: 'narrow',
    subTools: [
      { label: 'Clip Merger', target: { kind: 'motion', tab: 'clip-merger' } },
      { label: 'SRT Editor', target: { kind: 'motion', tab: 'srt-editor' } },
      { label: 'Timed Captions', target: { kind: 'motion', tab: 'timed-text' } },
      { label: 'Storyboard', target: { kind: 'motion', tab: 'storyboard' } },
      { label: 'PiP & Split', target: { kind: 'motion', tab: 'pip-split' } },
      { label: 'Waveform MP4', target: { kind: 'motion', tab: 'waveform-video' } },
    ],
  },
  {
    id: 'audio-lab',
    index: '04.',
    title: 'Audio Workshop',
    shortTitle: 'Audio Workshop',
    summary:
      'Capture studio voiceovers directly from your microphone, inspect Radix-2 FFT spectrograms, sculpt sound with a 10-band parametric EQ and compressor, detect BPM tempo, split chapters on silence, and craft seamless crossfade loops.',
    metaLine: 'Web Audio OfflineAudioContext · 10-Band EQ · EBU R128 -16 LUFS',
    ctaLabel: 'Open Audio Workshop',
    launchTarget: { kind: 'mode', mode: 'audio-lab' },
    image: audioAcousticImg,
    imageAlt: 'Matte black studio condenser microphone beside dark graphite acoustic baffles',
    bentoSpan: 'wide',
    subTools: [
      { label: 'Voice Recorder', target: { kind: 'audio', tab: 'recorder' } },
      { label: 'Spectrogram & 10-Band EQ', target: { kind: 'audio', tab: 'eq-spectrogram' } },
      { label: 'Pitch & Seamless Loops', target: { kind: 'audio', tab: 'pitch-loop' } },
      { label: 'Audio Studio', target: { kind: 'nav', nav: 'audio' } },
    ],
  },
  {
    id: 'pdf-dev-lab',
    index: '05.',
    title: 'PDF & Developer Lab',
    shortTitle: 'PDF & Dev',
    summary:
      'Merge, split, sign, watermark, and compose PDFs from images, inspect and scrub GPS/EXIF metadata with verified zero-tag exports, run pixel-level PSNR visual regression diffs, generate responsive srcset bundles, and probe media streams.',
    metaLine: 'pdf-lib · pdfjs-dist · EXIF/GPS scrub · PSNR visual diff',
    ctaLabel: 'Open PDF & Dev Lab',
    launchTarget: { kind: 'mode', mode: 'pdf-dev-lab' },
    bentoSpan: 'wide',
    subTools: [
      { label: 'PDF Sign & Compose', target: { kind: 'pdf-dev', tab: 'pdf' } },
      { label: 'EXIF & Privacy Scrubber', target: { kind: 'pdf-dev', tab: 'exif-privacy' } },
      { label: 'Visual Image Diff', target: { kind: 'pdf-dev', tab: 'image-diff' } },
      { label: 'Dev Assets & LQIP', target: { kind: 'pdf-dev', tab: 'dev-assets' } },
      { label: 'Stream & LUFS Probe', target: { kind: 'pdf-dev', tab: 'analyzer' } },
    ],
  },
  {
    id: 'gif-studio',
    index: '06.',
    title: 'GIF & Animation Studio',
    shortTitle: 'GIF Studio',
    summary:
      'Assemble frame sequences or video clips into 2-pass palette-optimized GIFs, Animated WebP, APNG, and AVIF loops—complete with frame splitting, sprite sheets, screen capture, and repair diagnostics.',
    metaLine: '2-pass palettegen/paletteuse · Frame sequencer · Screen capture',
    ctaLabel: 'Open GIF Studio',
    launchTarget: { kind: 'mode', mode: 'gif-studio' },
    bentoSpan: 'narrow',
    subTools: [
      { label: 'GIF Maker', target: { kind: 'gif', tab: 'maker' } },
      { label: 'Optimizer', target: { kind: 'gif', tab: 'optimizer' } },
      { label: 'Frame Splitter', target: { kind: 'gif', tab: 'splitter' } },
      { label: 'Sprite Sheet', target: { kind: 'gif', tab: 'sprites' } },
      { label: 'Screen Capture', target: { kind: 'gif', tab: 'recorder' } },
    ],
  },
];

export type FormatCategoryFilter = 'all' | 'images' | 'video' | 'audio' | 'documents';

export interface FormatMatrixRow {
  category: Exclude<FormatCategoryFilter, 'all'>;
  label: string;
  inputs: string;
  exports: string;
  engine: string;
  notes: string;
}

export const FORMAT_MATRIX_ROWS: FormatMatrixRow[] = [
  {
    category: 'images',
    label: 'Raster & Next-Gen Images',
    inputs: 'PNG, JPEG, WEBP, AVIF, HEIC, HEIF, BMP, ICO, GIF',
    exports: 'WEBP, PNG (OxiPNG), JPEG, AVIF, ICO, TIFF, BMP, PDF, PWA ZIP',
    engine: 'OffscreenCanvas + Lazy WASM (libheif, @jsquash/avif, oxipng)',
    notes: 'WASM codecs load locally on first use and cache offline in Cache Storage.',
  },
  {
    category: 'images',
    label: 'Vector Graphics & QR',
    inputs: 'SVG, PNG/JPEG (Bitmap Tracer)',
    exports: 'Optimized SVG, React JSX, @1x/@2x/@3x PNG/WEBP ZIP, Styled QR SVG/PNG',
    engine: 'Client SVG Optimizer + Contour Tracer + ISO/IEC 18004 QR',
    notes: 'Supports URL, Wi-Fi, and vCard QR payloads with center logo knockout.',
  },
  {
    category: 'video',
    label: 'Video Containers & Streams',
    inputs: 'MP4, MOV, MKV, WEBM, AVI, M4V, FLV, TS, OGV',
    exports: 'MP4, WEBM, MOV, MKV, AVI, GIF, Multi-Res Ladder ZIP (1080p/720p/480p)',
    engine: 'Hardware WebCodecs (mediabunny) + Self-Hosted FFmpeg WASM',
    notes: 'Automatically uses multi-threaded FFmpeg when Cross-Origin Isolated.',
  },
  {
    category: 'video',
    label: 'Animations & Frame Sequences',
    inputs: 'GIF, APNG, Animated WEBP, Video Clips, Frame Folders/ZIP',
    exports: '2-Pass Palette GIF, Animated WEBP, APNG, AVIF, Sprite Sheets, Frame ZIP',
    engine: 'FFmpeg palettegen/paletteuse + Frame Sequencer',
    notes: 'Supports boomerang reverse, crossfade loops, and per-frame delay editing.',
  },
  {
    category: 'audio',
    label: 'Audio Mastering & Transcoding',
    inputs: 'MP3, WAV, AAC, OGG, FLAC, M4A, OPUS, WMA, Live Mic',
    exports: 'WAV, MP3, AAC, OGG, FLAC, M4R Ringtone, Silence-Split Chapter ZIP',
    engine: 'Web Audio OfflineAudioContext (10-Band EQ / FFT) + FFmpeg WASM',
    notes: 'Includes Radix-2 FFT spectrogram, BPM detection, and -16 LUFS normalization.',
  },
  {
    category: 'documents',
    label: 'PDF, Subtitles & Color LUTs',
    inputs: 'PDF, SRT, VTT, .CUBE (3D LUT), EXIF/IPTC/XMP Metadata',
    exports: 'Merged/Signed/Watermarked PDF, Images-to-PDF, SRT/VTT, .CUBE 3D LUT',
    engine: 'pdf-lib + pdfjs-dist + exifr + Trilinear 3D LUT Sampler',
    notes: 'Freehand signature pad, verified 0-tag EXIF scrubber, and PNG tEXt CRC-32.',
  },
];

export interface LandingFaqItem {
  id: string;
  question: string;
  answer: string;
}

export const LANDING_FAQ_ITEMS: LandingFaqItem[] = [
  {
    id: 'zero-network',
    question: 'Do any of my files ever leave my computer or touch a server?',
    answer:
      'Never. Stator executes decoding, transcoding, color grading, audio mastering, EXIF scrubbing, and PDF signing strictly inside your browser memory. Production builds enforce a strict Content Security Policy (connect-src \'self\' blob:) with self-hosted fonts and WebAssembly binaries—zero analytics, zero cloud APIs, and zero bytes uploaded.',
  },
  {
    id: 'offline-pwa',
    question: 'Can I use Stator completely offline after loading it once?',
    answer:
      'Yes. Stator ships as an offline-ready Progressive Web App with Workbox caching and an on-demand local codec cache (stator-wasm-codecs-v1). Once opened or installed, you can disconnect from Wi-Fi and continue editing images, PDFs, audio, and videos locally.',
  },
  {
    id: 'large-files',
    question: 'What are the practical file size limits for in-browser video editing?',
    answer:
      'Stator uses hardware-accelerated WebCodecs whenever your browser supports the target codec, keeping memory usage lean. When falling back to FFmpeg WebAssembly (WASM32 MEMFS), Stator displays a soft caution above 500 MB and enforces an approximately 1.8 GB safety guardrail so your browser tab stays stable.',
  },
  {
    id: 'ephemeral-mode',
    question: 'What does Ephemeral Privacy Mode do?',
    answer:
      'By default, Stator stores optional saved projects and a 250 MB LRU conversion history cache strictly in your local browser IndexedDB. Enabling Ephemeral Privacy Mode in Settings keeps every session purely in volatile RAM—nothing is written to disk, and closing the tab leaves zero local trace.',
  },
  {
    id: 'coep-threads',
    question: 'Why does Stator mention Cross-Origin Isolation and SharedArrayBuffer?',
    answer:
      'Multi-threaded FFmpeg WebAssembly (@ffmpeg/core-mt) uses SharedArrayBuffer to parallelize video encoding across your CPU cores, which browsers unlock when COOP and COEP headers are present. If a host or browser lacks those headers, Stator automatically falls back to single-threaded WebAssembly so conversions still complete reliably.',
  },
  {
    id: 'open-source',
    question: 'Is Stator free, open-source, and self-hostable?',
    answer:
      'Yes. Stator is licensed under the MIT License with zero paywalls, watermarks, or account gates. You can run it locally with npm run dev or deploy the static dist/ bundle to Vercel, Cloudflare Pages, Netlify, or any private internal network using the included COOP/COEP header templates.',
  },
];
