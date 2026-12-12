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
    summary: 'Transcode, target-MB compress, trim, and batch-export locally.',
    metaLine: 'WebCodecs · FFmpeg WASM · Workers',
    ctaLabel: 'Open Core Studio',
    launchTarget: { kind: 'mode', mode: 'core' },
    image: heroDarkroomImg,
    imageAlt: 'Anodized black precision camera lens rings and knurled metal dial on dark basalt',
    bentoSpan: 'wide',
    subTools: [
      { label: 'Converter', target: { kind: 'nav', nav: 'converter' } },
      { label: 'Compressor', target: { kind: 'nav', nav: 'compressor' } },
      { label: 'Video Editor', target: { kind: 'nav', nav: 'video' } },
      { label: 'Image Studio', target: { kind: 'nav', nav: 'images' } },
    ],
  },
  {
    id: 'design-lab',
    index: '02.',
    title: 'Design Lab',
    shortTitle: 'Design Lab',
    summary: 'Cutouts, screenshot markup, 3D LUT grading, and vectors.',
    metaLine: 'Canvas · .cube LUTs · SVG & QR',
    ctaLabel: 'Open Design Lab',
    launchTarget: { kind: 'mode', mode: 'design-lab' },
    image: colorGradeStillImg,
    imageAlt: 'Minimalist concrete and travertine architecture under crisp late-afternoon sunlight',
    bentoSpan: 'narrow',
    subTools: [
      { label: 'BG Remover', target: { kind: 'design', tab: 'bg-remover' } },
      { label: 'Markup Studio', target: { kind: 'design', tab: 'markup' } },
      { label: 'Color & LUTs', target: { kind: 'design', tab: 'color-grade' } },
      { label: 'Trace & QR', target: { kind: 'design', tab: 'trace-qr' } },
    ],
  },
  {
    id: 'motion-lab',
    index: '03.',
    title: 'Motion Lab',
    shortTitle: 'Motion Lab',
    summary: 'Merge clips, edit SRT subtitles, split screens, and audiograms.',
    metaLine: 'FFmpeg filtergraphs · Hard-burn captions',
    ctaLabel: 'Open Motion Lab',
    launchTarget: { kind: 'mode', mode: 'motion-lab' },
    image: motionCinemaImg,
    imageAlt: 'Modernist steel and glass pavilion overlooking misty twilight ridges',
    bentoSpan: 'narrow',
    subTools: [
      { label: 'Clip Merger', target: { kind: 'motion', tab: 'clip-merger' } },
      { label: 'SRT Editor', target: { kind: 'motion', tab: 'srt-editor' } },
      { label: 'PiP & Split', target: { kind: 'motion', tab: 'pip-split' } },
      { label: 'Waveform MP4', target: { kind: 'motion', tab: 'waveform-video' } },
    ],
  },
  {
    id: 'audio-lab',
    index: '04.',
    title: 'Audio Workshop',
    shortTitle: 'Audio Workshop',
    summary: 'Voice capture, 10-band EQ, FFT spectrograms, and seamless loops.',
    metaLine: 'Web Audio · 10-Band EQ · -16 LUFS',
    ctaLabel: 'Open Audio Workshop',
    launchTarget: { kind: 'mode', mode: 'audio-lab' },
    image: audioAcousticImg,
    imageAlt: 'Matte black studio condenser microphone beside dark graphite acoustic baffles',
    bentoSpan: 'wide',
    subTools: [
      { label: 'Voice Recorder', target: { kind: 'audio', tab: 'recorder' } },
      { label: 'Spectrogram & EQ', target: { kind: 'audio', tab: 'eq-spectrogram' } },
      { label: 'Pitch & Loops', target: { kind: 'audio', tab: 'pitch-loop' } },
      { label: 'Audio Studio', target: { kind: 'nav', nav: 'audio' } },
    ],
  },
  {
    id: 'pdf-dev-lab',
    index: '05.',
    title: 'PDF & Developer Lab',
    shortTitle: 'PDF & Dev',
    summary: 'Sign PDFs, scrub GPS/EXIF tags, visual diff, and srcset assets.',
    metaLine: 'pdf-lib · EXIF scrub · PSNR diff',
    ctaLabel: 'Open PDF & Dev Lab',
    launchTarget: { kind: 'mode', mode: 'pdf-dev-lab' },
    bentoSpan: 'wide',
    subTools: [
      { label: 'PDF Toolkit', target: { kind: 'pdf-dev', tab: 'pdf' } },
      { label: 'EXIF Scrubber', target: { kind: 'pdf-dev', tab: 'exif-privacy' } },
      { label: 'Image Diff', target: { kind: 'pdf-dev', tab: 'image-diff' } },
      { label: 'Dev Assets', target: { kind: 'pdf-dev', tab: 'dev-assets' } },
    ],
  },
  {
    id: 'gif-studio',
    index: '06.',
    title: 'GIF & Animation Studio',
    shortTitle: 'GIF Studio',
    summary: '2-pass palette GIFs, animated WebP, frame splits, and sprites.',
    metaLine: '2-pass palettegen · Screen capture',
    ctaLabel: 'Open GIF Studio',
    launchTarget: { kind: 'mode', mode: 'gif-studio' },
    bentoSpan: 'narrow',
    subTools: [
      { label: 'GIF Maker', target: { kind: 'gif', tab: 'maker' } },
      { label: 'Optimizer', target: { kind: 'gif', tab: 'optimizer' } },
      { label: 'Frame Splitter', target: { kind: 'gif', tab: 'splitter' } },
      { label: 'Sprite Sheet', target: { kind: 'gif', tab: 'sprites' } },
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
    label: 'Raster Images',
    inputs: 'PNG, JPEG, WEBP, AVIF, HEIC, BMP, ICO, GIF',
    exports: 'WEBP, PNG, JPEG, AVIF, ICO, TIFF, PDF, ZIP',
    engine: 'Canvas + WASM',
    notes: 'Lazy local WASM codecs cached offline.',
  },
  {
    category: 'images',
    label: 'Vector & QR',
    inputs: 'SVG, PNG, JPEG',
    exports: 'SVG, React JSX, @1x/@2x/@3x PNG, QR SVG',
    engine: 'SVG + QR Engine',
    notes: 'URL, Wi-Fi, and vCard QR payloads.',
  },
  {
    category: 'video',
    label: 'Video Streams',
    inputs: 'MP4, MOV, MKV, WEBM, AVI, M4V, TS',
    exports: 'MP4, WEBM, MOV, MKV, GIF, 1080p/720p ZIP',
    engine: 'WebCodecs + FFmpeg',
    notes: 'Hardware WebCodecs with multi-thread FFmpeg fallback.',
  },
  {
    category: 'video',
    label: 'Animations',
    inputs: 'GIF, APNG, WEBP, Video, Frame ZIP',
    exports: '2-Pass GIF, WEBP, APNG, AVIF, Sprite Sheet',
    engine: 'FFmpeg 2-Pass',
    notes: 'Palette-optimized loops and per-frame timing.',
  },
  {
    category: 'audio',
    label: 'Audio Mastering',
    inputs: 'MP3, WAV, AAC, OGG, FLAC, M4A, OPUS, Mic',
    exports: 'WAV, MP3, AAC, OGG, FLAC, M4R, Split ZIP',
    engine: 'Web Audio + FFmpeg',
    notes: '10-band EQ, FFT spectrogram, and -16 LUFS.',
  },
  {
    category: 'documents',
    label: 'PDF, Subtitles & LUTs',
    inputs: 'PDF, SRT, VTT, .CUBE, EXIF/XMP',
    exports: 'Signed PDF, Images-to-PDF, SRT/VTT, .CUBE',
    engine: 'pdf-lib + exifr',
    notes: 'Signatures, zero-tag EXIF scrub, and 3D LUTs.',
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
    question: 'Do my files ever leave my device?',
    answer:
      'Never. Decoding, editing, and exporting run strictly in browser memory with zero server uploads or telemetry.',
  },
  {
    id: 'offline-pwa',
    question: 'Can I use Stator completely offline?',
    answer:
      'Yes. Install Stator as a PWA and its WebAssembly codecs cache locally for full offline editing.',
  },
  {
    id: 'large-files',
    question: 'What file sizes can Stator handle?',
    answer:
      'Hardware WebCodecs handles large videos smoothly; FFmpeg WASM warns above 500 MB and caps near 1.8 GB.',
  },
  {
    id: 'open-source',
    question: 'Is Stator free, open-source, and self-hostable?',
    answer:
      'Yes. Stator is MIT-licensed with no accounts or watermarks, ready to deploy as a static bundle anywhere.',
  },
];
