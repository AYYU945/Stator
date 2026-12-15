import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'motion/react';
import {
  Search,
  Home,
  FolderKanban,
  History,
  ArrowLeftRight,
  Minimize2,
  Video,
  Image as ImageIcon,
  Music,
  Film,
  Layers,
  FlaskConical,
  Workflow,
  SlidersHorizontal,
  Settings,
  HelpCircle,
  FolderOpen,
  Palette,
  Eraser,
  Globe,
  Zap,
  Sun,
  Moon,
  Trash2,
  Download,
  FilePlus2,
  Code2,
  Bug,
  Scale,
  Tag,
  ShieldCheck,
  FileText,
  ExternalLink,
  Scissors,
  Grid,
  Monitor,
  Wrench,
  Gauge,
  Clapperboard,
  Mic,
  LayoutGrid,
  PictureInPicture2,
  AudioWaveform,
  Activity,
  Type,
  PenTool,
  QrCode,
  Subtitles,
  Diff,
} from 'lucide-react';
import { NavToolId } from '../types/settings.ts';
import { GifStudioTabId } from './gif-studio/types.ts';
import { DesignLabTabId } from './DesignLabPanel.tsx';
import { MotionLabTabId } from './MotionLabPanel.tsx';
import { AudioLabTabId } from './AudioLabPanel.tsx';
import { PdfDevLabTabId } from './PdfDevLabPanel.tsx';
import { REDUCED_FADE, STATOR_SPRING, STATOR_TRANSITION, useStatorReducedMotion } from '../lib/motion.ts';
import { playUiSound } from '../lib/uiSound.ts';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap.ts';
import { useSharedMedia } from '../lib/sharedMediaContext.tsx';
import { Kbd } from './ui/Primitives.tsx';
import {
  LegalRoute,
  STATOR_ISSUES_URL,
  STATOR_VERSION,
  STATOR_LICENSE_URL,
  STATOR_RELEASES_URL,
  STATOR_REPO_URL,
  STATOR_THIRD_PARTY_NOTICES_URL,
} from '../lib/links.ts';

export type CommandPaletteSection =
  | 'Active File Actions'
  | 'Studio & Files'
  | 'Navigation'
  | 'Preferences'
  | 'Open Source & Legal';

const SECTION_ORDER: CommandPaletteSection[] = [
  'Active File Actions',
  'Studio & Files',
  'Navigation',
  'Preferences',
  'Open Source & Legal',
];

export interface CommandPaletteAction {
  id: string;
  label: string;
  section: CommandPaletteSection;
  shortcut?: string;
  keywords?: string;
  icon: React.ReactNode;
  disabled?: boolean;
  href?: string;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  hasQueuedFiles: boolean;
  readyCount: number;
  activeNav: NavToolId;
  activeWorkspaceLabel?: string;
  onSelectNav: (nav: NavToolId) => void;
  onOpenGifStudioTab?: (tab: GifStudioTabId) => void;
  onOpenDesignLabTab?: (tab: DesignLabTabId) => void;
  onOpenMotionLabTab?: (tab: MotionLabTabId) => void;
  onOpenAudioLabTab?: (tab: AudioLabTabId) => void;
  onOpenPdfDevLabTab?: (tab: PdfDevLabTabId) => void;
  onQuickCompressWebP?: () => void;
  onSendActiveToBatch?: () => void;
  onOpenLandingPage?: () => void;
  onNavigateLegal?: (route: Exclude<LegalRoute, 'none'>) => void;
  onCreateBlankProject: () => void;
  onChooseFiles: () => void;
  onLoadSamples: () => void;
  onConvertAll: () => void;
  onClearQueue: () => void;
  onOpenExportCenter: () => void;
  onOpenPresets: () => void;
  onToggleTheme: () => void;
  isDark: boolean;
}

function renderShortcutKeycaps(shortcut: string) {
  const parts = shortcut.split(/\s+/).filter(Boolean);
  return (
    <span className="inline-flex items-center gap-1 shrink-0">
      {parts.map((part, idx) => (
        <Kbd key={`${part}-${idx}`} size="xs">
          {part}
        </Kbd>
      ))}
    </span>
  );
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  hasQueuedFiles,
  readyCount,
  activeNav,
  activeWorkspaceLabel,
  onSelectNav,
  onOpenGifStudioTab,
  onOpenDesignLabTab,
  onOpenMotionLabTab,
  onOpenAudioLabTab,
  onOpenPdfDevLabTab,
  onQuickCompressWebP,
  onSendActiveToBatch,
  onOpenLandingPage,
  onNavigateLegal,
  onCreateBlankProject,
  onChooseFiles,
  onLoadSamples,
  onConvertAll,
  onClearQueue,
  onOpenExportCenter,
  onOpenPresets,
  onToggleTheme,
  isDark,
}) => {
  const reducedMotion = useStatorReducedMotion();
  const sharedMedia = useSharedMedia();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Map<string, HTMLElement>>(new Map());

  const sharedAssets = sharedMedia?.assets ?? [];
  const activeAsset = sharedMedia?.activeAsset ?? sharedAssets[0] ?? null;
  const hasActiveMedia = sharedAssets.length > 0 || hasQueuedFiles;

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      const t = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(t);
    }
  }, [isOpen]);

  const actions = useMemo<CommandPaletteAction[]>(() => {
    const navMap: Array<{ id: NavToolId; label: string; icon: React.ReactNode; kw: string }> = [
      { id: 'home', label: 'Go to Home Dashboard', icon: <Home className="w-4 h-4" />, kw: 'home start recent projects' },
      { id: 'projects', label: 'Open Saved Projects', icon: <FolderKanban className="w-4 h-4" />, kw: 'projects library list' },
      { id: 'converter', label: 'Open Converter Studio', icon: <ArrowLeftRight className="w-4 h-4" />, kw: 'convert transcode studio' },
      { id: 'compressor', label: 'Open Smart Compressor', icon: <Minimize2 className="w-4 h-4" />, kw: 'compress shrink mb size' },
      { id: 'video', label: 'Open Video Studio', icon: <Video className="w-4 h-4" />, kw: 'video trim split merge captions' },
      { id: 'images', label: 'Open Image Studio', icon: <ImageIcon className="w-4 h-4" />, kw: 'image crop resize watermark icon' },
      { id: 'audio', label: 'Open Audio Studio', icon: <Music className="w-4 h-4" />, kw: 'audio waveform lufs silence eq' },
      { id: 'gif-studio', label: 'Open GIF & Animation Studio', icon: <Film className="w-4 h-4" />, kw: 'gif webp sprite animation' },
      { id: 'design-lab', label: 'Open Design Lab (BG Remover, Markup, Color Grade, Trace & QR)', icon: <Palette className="w-4 h-4" />, kw: 'design lab background remover markup annotate color grade curves lut histogram vector svg trace qr mockup collage palette' },
      { id: 'motion-lab', label: 'Open Motion Lab (Clip Merger, SRT Editor, Captions, Storyboard, PiP)', icon: <Clapperboard className="w-4 h-4" />, kw: 'motion lab clip merger video merge srt vtt subtitle timed text storyboard pip split screen waveform' },
      { id: 'audio-lab', label: 'Open Audio Workshop (Voice Recorder, Spectrogram & 10-Band EQ, Pitch)', icon: <Mic className="w-4 h-4" />, kw: 'audio workshop mic voice recorder spectrogram eq equalizer bpm silence splitter pitch tempo loop ringtone' },
      { id: 'pdf-dev-lab', label: 'Open PDF & Dev Lab (PDF Sign/Compose, EXIF Privacy, Image Diff, Assets)', icon: <FileText className="w-4 h-4" />, kw: 'pdf merge split sign watermark images to pdf exif gps scrub privacy image diff qa base64 lqip srcset probe lufs analyzer' },
      { id: 'batch', label: 'Open Batch Queue', icon: <Layers className="w-4 h-4" />, kw: 'batch queue zip multiple' },
      { id: 'quality-lab', label: 'Open Quality Comparison Lab', icon: <FlaskConical className="w-4 h-4" />, kw: 'quality psnr compare split' },
      { id: 'pipelines', label: 'Open Smart Pipelines', icon: <Workflow className="w-4 h-4" />, kw: 'pipelines recipe automation' },
      { id: 'history', label: 'Open History & Cache Ledger', icon: <History className="w-4 h-4" />, kw: 'history indexeddb cache' },
      { id: 'settings', label: 'Open Settings', icon: <Settings className="w-4 h-4" />, kw: 'settings preferences workers storage' },
      { id: 'help', label: 'Open Architecture & Engine Guide', icon: <HelpCircle className="w-4 h-4" />, kw: 'help guide faq wasm' },
    ];

    const navActions: CommandPaletteAction[] = [
      ...(onOpenLandingPage
        ? [
            {
              id: 'nav-landing-overview',
              label: 'View Landing Page & Product Overview',
              section: 'Navigation' as const,
              keywords: 'landing page overview intro marketing welcome showcase',
              icon: <Globe className="w-4 h-4" />,
              onSelect: () => onOpenLandingPage(),
            },
          ]
        : []),
      ...navMap.map((n) => ({
        id: `nav-${n.id}`,
        label: n.label,
        section: 'Navigation' as const,
        shortcut: activeNav === n.id ? 'Active' : undefined,
        keywords: n.kw,
        icon: n.icon,
        onSelect: () => onSelectNav(n.id),
      })),
      ...(onOpenGifStudioTab
        ? [
            {
              id: 'gif-tab-maker',
              label: 'GIF Maker (Frames / ZIP → GIF, WebP, APNG, AVIF)',
              section: 'Navigation' as const,
              keywords: 'ezgif gif maker apng webp avif zip crossfade loop',
              icon: <Film className="w-4 h-4" />,
              onSelect: () => onOpenGifStudioTab('maker'),
            },
            {
              id: 'gif-tab-video-to-anim',
              label: 'Video to GIF / WebP / APNG / AVIF Converter',
              section: 'Navigation' as const,
              keywords: 'ezgif video to gif mp4 to gif webp apng avif',
              icon: <Video className="w-4 h-4" />,
              onSelect: () => onOpenGifStudioTab('video-to-anim'),
            },
            {
              id: 'gif-tab-splitter',
              label: 'GIF & Animation Frame Splitter (Extract PNGs + ZIP)',
              section: 'Navigation' as const,
              keywords: 'ezgif split gif frames extract png zip apng webp',
              icon: <Scissors className="w-4 h-4" />,
              onSelect: () => onOpenGifStudioTab('splitter'),
            },
            {
              id: 'gif-tab-optimizer',
              label: 'GIF Optimizer (Colors, Lossy, Frame Drop, Target KB)',
              section: 'Navigation' as const,
              keywords: 'ezgif optimize gif compress colors lossy drop frames',
              icon: <Gauge className="w-4 h-4" />,
              onSelect: () => onOpenGifStudioTab('optimizer'),
            },
            {
              id: 'gif-tab-sprite',
              label: 'Sprite Sheet Studio (Cut Tiles & Pack Grid)',
              section: 'Navigation' as const,
              keywords: 'ezgif sprite sheet cutter packer tiles grid game',
              icon: <Grid className="w-4 h-4" />,
              onSelect: () => onOpenGifStudioTab('sprites'),
            },
            {
              id: 'gif-tab-recorder',
              label: 'Browser Screen Recorder (Screen → GIF / MP4 / WebM)',
              section: 'Navigation' as const,
              keywords: 'ezgif screen recorder capture display gif mp4 webm',
              icon: <Monitor className="w-4 h-4" />,
              onSelect: () => onOpenGifStudioTab('recorder'),
            },
            {
              id: 'gif-tab-repair',
              label: 'Repair Corrupted GIF, Video, or Image',
              section: 'Navigation' as const,
              keywords: 'ezgif repair fix broken corrupted gif mp4 media',
              icon: <Wrench className="w-4 h-4" />,
              onSelect: () => onOpenGifStudioTab('repair'),
            },
          ]
        : []),
      ...(onOpenDesignLabTab
        ? [
            {
              id: 'design-bg-remover',
              label: 'Image Background Remover (Smart Cutout & Brush)',
              section: 'Navigation' as const,
              keywords: 'remove background transparent cutout png alpha erase restore brush despill',
              icon: <Eraser className="w-4 h-4" />,
              onSelect: () => onOpenDesignLabTab('bg-remover'),
            },
            {
              id: 'design-markup',
              label: 'Screenshot Annotation & Markup Studio (Arrows, Steps, Redact, Loupe)',
              section: 'Navigation' as const,
              keywords: 'annotate markup screenshot arrow step badge highlight text redact pixelate blur loupe magnifier',
              icon: <PenTool className="w-4 h-4" />,
              onSelect: () => onOpenDesignLabTab('markup'),
            },
            {
              id: 'design-color-grade',
              label: 'Pro Color Grading, Tone Curves, Live Histogram & .CUBE 3D LUTs',
              section: 'Navigation' as const,
              keywords: 'color grade tone curve spline histogram split tone film look cube lut lightroom',
              icon: <SlidersHorizontal className="w-4 h-4" />,
              onSelect: () => onOpenDesignLabTab('color-grade'),
            },
            {
              id: 'design-trace-qr',
              label: 'Bitmap-to-SVG Vector Tracer & Styled QR Code Studio',
              section: 'Navigation' as const,
              keywords: 'bitmap to svg vector trace logo qr code wifi vcard generator png svg',
              icon: <QrCode className="w-4 h-4" />,
              onSelect: () => onOpenDesignLabTab('trace-qr'),
            },
            {
              id: 'design-mockup',
              label: 'Screenshot Mockup Studio (macOS / Browser / Phone Frames)',
              section: 'Navigation' as const,
              keywords: 'mockup screenshot device frame macos browser phone backdrop retina',
              icon: <Monitor className="w-4 h-4" />,
              onSelect: () => onOpenDesignLabTab('mockup'),
            },
            {
              id: 'design-collage',
              label: 'Collage & Image Stitcher (Grid / Bento / Strip)',
              section: 'Navigation' as const,
              keywords: 'collage stitch combine merge images grid horizontal vertical bento',
              icon: <LayoutGrid className="w-4 h-4" />,
              onSelect: () => onOpenDesignLabTab('collage'),
            },
            {
              id: 'design-svg',
              label: 'SVG Optimizer & Multi-Scale Exporter (@1x/@2x/@3x + JSX)',
              section: 'Navigation' as const,
              keywords: 'svg optimize minify react jsx rasterize png webp zip vector',
              icon: <Code2 className="w-4 h-4" />,
              onSelect: () => onOpenDesignLabTab('svg'),
            },
            {
              id: 'design-palette',
              label: 'Color Palette Extractor (Hex, OKLCH, WCAG, CSS/Tailwind)',
              section: 'Navigation' as const,
              keywords: 'color palette extractor swatches hex oklch wcag contrast css tailwind',
              icon: <Palette className="w-4 h-4" />,
              onSelect: () => onOpenDesignLabTab('palette'),
            },
          ]
        : []),
      ...(onOpenMotionLabTab
        ? [
            {
              id: 'motion-timed-text',
              label: 'Timed Text & Caption Overlay Editor (Video / GIF / Image)',
              section: 'Navigation' as const,
              keywords: 'timed text caption overlay burn subtitles video gif',
              icon: <Type className="w-4 h-4" />,
              onSelect: () => onOpenMotionLabTab('timed-text'),
            },
            {
              id: 'motion-clip-merger',
              label: 'Multi-Clip Video Merger & Segment Trimmer (Cut / Crossfade)',
              section: 'Navigation' as const,
              keywords: 'merge video clips stitch concat trim cut crossfade mp4 webm',
              icon: <Film className="w-4 h-4" />,
              onSelect: () => onOpenMotionLabTab('clip-merger'),
            },
            {
              id: 'motion-srt-editor',
              label: 'Interactive SRT / VTT Subtitle Editor & Video Burn-In',
              section: 'Navigation' as const,
              keywords: 'srt vtt subtitle editor captions shift offset timecode burn in mp4',
              icon: <Subtitles className="w-4 h-4" />,
              onSelect: () => onOpenMotionLabTab('srt-editor'),
            },
            {
              id: 'motion-storyboard',
              label: 'Video Storyboard & Contact Sheet Generator',
              section: 'Navigation' as const,
              keywords: 'storyboard contact sheet thumbnails video frames grid timecodes',
              icon: <LayoutGrid className="w-4 h-4" />,
              onSelect: () => onOpenMotionLabTab('storyboard'),
            },
            {
              id: 'motion-pip-split',
              label: 'Picture-in-Picture & Split-Screen Video Composer',
              section: 'Navigation' as const,
              keywords: 'picture in picture pip split screen side by side dual video compose',
              icon: <PictureInPicture2 className="w-4 h-4" />,
              onSelect: () => onOpenMotionLabTab('pip-split'),
            },
            {
              id: 'motion-waveform',
              label: 'Audio-to-Waveform Video Generator (Audiogram MP4)',
              section: 'Navigation' as const,
              keywords: 'audio to video waveform visualizer audiogram podcast mp4 bars spectrum',
              icon: <AudioWaveform className="w-4 h-4" />,
              onSelect: () => onOpenMotionLabTab('waveform-video'),
            },
          ]
        : []),
      ...(onOpenAudioLabTab
        ? [
            {
              id: 'audio-recorder',
              label: 'Browser Voiceover & Microphone Recorder (WAV / MP3)',
              section: 'Navigation' as const,
              keywords: 'voice recorder microphone mic capture voiceover wav mp3',
              icon: <Mic className="w-4 h-4" />,
              onSelect: () => onOpenAudioLabTab('recorder'),
            },
            {
              id: 'audio-eq-spectrogram',
              label: 'Audio Spectrogram, 10-Band EQ, BPM Detector & Silence Splitter',
              section: 'Navigation' as const,
              keywords: 'spectrogram 10 band eq equalizer bpm tempo detector compressor silence chapter splitter zip wav',
              icon: <Activity className="w-4 h-4" />,
              onSelect: () => onOpenAudioLabTab('eq-spectrogram'),
            },
            {
              id: 'audio-pitch-loop',
              label: 'Pitch Shifter, Tempo & Seamless Loop Studio (M4R/MP3/WAV)',
              section: 'Navigation' as const,
              keywords: 'pitch shift tempo speed nightcore lofi seamless crossfade loop ringtone m4r',
              icon: <SlidersHorizontal className="w-4 h-4" />,
              onSelect: () => onOpenAudioLabTab('pitch-loop'),
            },
          ]
        : []),
      ...(onOpenPdfDevLabTab
        ? [
            {
              id: 'pdf-toolkit',
              label: 'Local PDF Toolkit (Merge, Split, Sign & Watermark, Images → PDF)',
              section: 'Navigation' as const,
              keywords: 'pdf merge split extract rotate sign signature watermark stamp images to pdf png jpg webp zip',
              icon: <FileText className="w-4 h-4" />,
              onSelect: () => onOpenPdfDevLabTab('pdf'),
            },
            {
              id: 'pdf-exif-privacy',
              label: 'EXIF / GPS Metadata Inspector & Privacy Scrubber',
              section: 'Navigation' as const,
              keywords: 'exif gps metadata inspect scrub strip privacy camera copyright png text',
              icon: <ShieldCheck className="w-4 h-4" />,
              onSelect: () => onOpenPdfDevLabTab('exif-privacy'),
            },
            {
              id: 'pdf-image-diff',
              label: 'Visual Image Diff QA Checker (Heatmap, Split, Onion-Skin, PSNR)',
              section: 'Navigation' as const,
              keywords: 'image diff compare pixel heatmap split onion skin psnr visual regression qa',
              icon: <Diff className="w-4 h-4" />,
              onSelect: () => onOpenPdfDevLabTab('image-diff'),
            },
            {
              id: 'dev-assets',
              label: 'Base64 Data URI, LQIP & Responsive srcset Generator',
              section: 'Navigation' as const,
              keywords: 'base64 data uri lqip blur placeholder responsive srcset picture html zip',
              icon: <Code2 className="w-4 h-4" />,
              onSelect: () => onOpenPdfDevLabTab('dev-assets'),
            },
            {
              id: 'stream-analyzer',
              label: 'Deep Stream & Broadcast Loudness Analyzer (EBU R128 LUFS)',
              section: 'Navigation' as const,
              keywords: 'stream analyzer probe ffprobe codecs bitrate lufs true peak loudness dynamics',
              icon: <Activity className="w-4 h-4" />,
              onSelect: () => onOpenPdfDevLabTab('analyzer'),
            },
          ]
        : []),
    ];

    const fileAndStudio: CommandPaletteAction[] = [
      {
        id: 'new-blank-project',
        label: 'Create New Blank Studio Project',
        section: 'Studio & Files',
        keywords: 'new project create',
        icon: <FilePlus2 className="w-4 h-4" />,
        onSelect: onCreateBlankProject,
      },
      {
        id: 'choose-files',
        label: 'Import Media Files from Disk',
        section: 'Studio & Files',
        shortcut: 'O',
        keywords: 'upload add open file browse',
        icon: <FolderOpen className="w-4 h-4" />,
        onSelect: onChooseFiles,
      },
      {
        id: 'load-samples',
        label: 'Load Sample Test Media',
        section: 'Studio & Files',
        keywords: 'demo test synthetic sample wav png',
        icon: <FolderOpen className="w-4 h-4" />,
        onSelect: onLoadSamples,
      },
      {
        id: 'open-export-center',
        label: 'Open Unified Export Center',
        section: 'Studio & Files',
        keywords: 'export zip folder download',
        icon: <Download className="w-4 h-4" />,
        onSelect: onOpenExportCenter,
      },
      {
        id: 'convert-all',
        label: `Run All Pending Conversions${readyCount > 0 ? ` (${readyCount})` : ''}`,
        section: 'Studio & Files',
        keywords: 'run start encode transcode batch',
        icon: <Zap className="w-4 h-4" />,
        disabled: !hasQueuedFiles,
        onSelect: onConvertAll,
      },
      {
        id: 'clear-queue',
        label: 'Clear Current Studio Queue',
        section: 'Studio & Files',
        keywords: 'reset remove empty queue',
        icon: <Trash2 className="w-4 h-4" />,
        disabled: !hasQueuedFiles,
        onSelect: onClearQueue,
      },
    ];

    const prefs: CommandPaletteAction[] = [
      {
        id: 'open-presets',
        label: 'Configure Global Saved Presets',
        section: 'Preferences',
        keywords: 'presets defaults quality crf',
        icon: <SlidersHorizontal className="w-4 h-4" />,
        onSelect: onOpenPresets,
      },
      {
        id: 'toggle-theme',
        label: isDark ? 'Switch to Light (Soft Ivory)' : 'Switch to Dark (Graphite Black)',
        section: 'Preferences',
        shortcut: 'T',
        keywords: 'theme light dark color appearance',
        icon: isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        onSelect: onToggleTheme,
      },
    ];

    const openSourceAndLegal: CommandPaletteAction[] = [
      ...(onNavigateLegal
        ? [
            {
              id: 'legal-privacy',
              label: 'Open Privacy Policy',
              section: 'Open Source & Legal' as const,
              keywords: 'privacy local storage indexeddb ephemeral',
              icon: <ShieldCheck className="w-4 h-4" />,
              onSelect: () => onNavigateLegal('privacy'),
            },
            {
              id: 'legal-terms',
              label: 'Open Software Terms & License',
              section: 'Open Source & Legal' as const,
              keywords: 'terms license mit warranty',
              icon: <Scale className="w-4 h-4" />,
              onSelect: () => onNavigateLegal('terms'),
            },
            {
              id: 'legal-dmca',
              label: 'Open Copyright & DMCA Notice',
              section: 'Open Source & Legal' as const,
              keywords: 'copyright dmca github notice',
              icon: <FileText className="w-4 h-4" />,
              onSelect: () => onNavigateLegal('dmca'),
            },
          ]
        : []),
      {
        id: 'github-repo',
        label: 'Open GitHub Repository (AYYU945/Stator)',
        section: 'Open Source & Legal',
        keywords: 'github source code repository',
        icon: <Code2 className="w-4 h-4" />,
        href: STATOR_REPO_URL,
        onSelect: () => {},
      },
      {
        id: 'github-bug',
        label: 'Report a Bug on GitHub',
        section: 'Open Source & Legal',
        keywords: 'bug report issue feedback github',
        icon: <Bug className="w-4 h-4" />,
        href: STATOR_ISSUES_URL,
        onSelect: () => {},
      },
      {
        id: 'github-releases',
        label: `View Stator Releases (v${STATOR_VERSION})`,
        section: 'Open Source & Legal',
        keywords: `release changelog version v${STATOR_VERSION} github`,
        icon: <Tag className="w-4 h-4" />,
        href: STATOR_RELEASES_URL,
        onSelect: () => {},
      },
      {
        id: 'github-license',
        label: 'View MIT License on GitHub',
        section: 'Open Source & Legal',
        keywords: 'mit license legal',
        icon: <Scale className="w-4 h-4" />,
        href: STATOR_LICENSE_URL,
        onSelect: () => {},
      },
      {
        id: 'github-notices',
        label: 'View Third-Party Notices',
        section: 'Open Source & Legal',
        keywords: 'third party notices ffmpeg codecs fonts',
        icon: <FileText className="w-4 h-4" />,
        href: STATOR_THIRD_PARTY_NOTICES_URL,
        onSelect: () => {},
      },
    ];

    const activeFileActions: CommandPaletteAction[] = hasActiveMedia
      ? [
          {
            id: 'active-compress-webp',
            label: activeAsset ? `Compress "${activeAsset.name}" to WebP` : 'Compress Active File to WebP',
            section: 'Active File Actions',
            shortcut: 'W',
            keywords: 'compress webp optimize active file image shrink quick',
            icon: <Minimize2 className="w-4 h-4" strokeWidth={1.5} />,
            onSelect: () => {
              if (onQuickCompressWebP) {
                onQuickCompressWebP();
              } else {
                onSelectNav('compressor');
              }
            },
          },
          {
            id: 'active-scrub-exif',
            label: 'Scrub EXIF & GPS Metadata',
            section: 'Active File Actions',
            keywords: 'exif gps scrub metadata privacy strip clean active file',
            icon: <ShieldCheck className="w-4 h-4" strokeWidth={1.5} />,
            onSelect: () =>
              onOpenPdfDevLabTab ? onOpenPdfDevLabTab('exif-privacy') : onSelectNav('pdf-dev-lab'),
          },
          {
            id: 'active-color-grade',
            label: 'Send to Color Grade & Curves',
            section: 'Active File Actions',
            keywords: 'color grade lut curves tone histogram active file',
            icon: <SlidersHorizontal className="w-4 h-4" strokeWidth={1.5} />,
            onSelect: () =>
              onOpenDesignLabTab ? onOpenDesignLabTab('color-grade') : onSelectNav('design-lab'),
          },
          {
            id: 'active-send-batch',
            label: 'Send to Batch Queue',
            section: 'Active File Actions',
            keywords: 'batch queue convert export multiple active file',
            icon: <Layers className="w-4 h-4" strokeWidth={1.5} />,
            onSelect: () => {
              if (onSendActiveToBatch) {
                onSendActiveToBatch();
              } else {
                onSelectNav('batch');
              }
            },
          },
          {
            id: 'active-export-center',
            label: 'Open Export Center',
            section: 'Active File Actions',
            shortcut: 'E',
            keywords: 'export download zip folder active file',
            icon: <Download className="w-4 h-4" strokeWidth={1.5} />,
            onSelect: onOpenExportCenter,
          },
        ]
      : [];

    return [
      ...activeFileActions,
      ...fileAndStudio,
      ...navActions,
      ...prefs,
      ...openSourceAndLegal,
    ].filter((item) => !item.disabled);
  }, [
    activeNav,
    hasQueuedFiles,
    hasActiveMedia,
    activeAsset,
    readyCount,
    isDark,
    onSelectNav,
    onOpenGifStudioTab,
    onOpenDesignLabTab,
    onOpenMotionLabTab,
    onOpenAudioLabTab,
    onOpenPdfDevLabTab,
    onQuickCompressWebP,
    onSendActiveToBatch,
    onOpenLandingPage,
    onNavigateLegal,
    onCreateBlankProject,
    onChooseFiles,
    onLoadSamples,
    onOpenExportCenter,
    onConvertAll,
    onClearQueue,
    onOpenPresets,
    onToggleTheme,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return actions;
    return actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.section.toLowerCase().includes(q) ||
        (a.keywords && a.keywords.toLowerCase().includes(q))
    );
  }, [actions, query]);

  const groupedSections = useMemo(() => {
    const map = new Map<CommandPaletteSection, Array<{ action: CommandPaletteAction; flatIndex: number }>>();
    for (const sec of SECTION_ORDER) {
      map.set(sec, []);
    }
    filtered.forEach((action, flatIndex) => {
      const bucket = map.get(action.section);
      if (bucket) bucket.push({ action, flatIndex });
    });
    return SECTION_ORDER.map((section) => ({
      section,
      items: map.get(section) ?? [],
    })).filter((g) => g.items.length > 0);
  }, [filtered]);

  const dialogRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap({
    isOpen,
    containerRef: dialogRef,
    initialFocusRef: inputRef,
    onClose,
  });

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, filtered.length]);

  useEffect(() => {
    if (!isOpen) return;
    const current = filtered[selectedIndex];
    if (!current) return;
    const el = optionRefs.current.get(current.id);
    el?.scrollIntoView({ block: 'nearest' });
  }, [isOpen, selectedIndex, filtered]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        playUiSound('tick');
        const chosen = filtered[selectedIndex];
        if (chosen.href) {
          const el = document.querySelector<HTMLAnchorElement>(`[data-cmd-id="${chosen.id}"]`);
          el?.click();
        } else {
          chosen.onSelect();
        }
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, filtered, selectedIndex, onClose]);

  const activeOptionId = filtered[selectedIndex]
    ? `stator-cmd-opt-${filtered[selectedIndex].id}`
    : undefined;

  const isFiltered = query.trim().length > 0;
  const workspaceSummary = activeWorkspaceLabel || activeNav;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={STATOR_TRANSITION.overlay}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-start justify-center pt-[11vh] px-4 bg-black/60"
        >
          <motion.div
            ref={dialogRef}
            tabIndex={-1}
            initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -10, scale: 0.985 }}
            animate={reducedMotion ? { opacity: 1 } : { opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.985 }}
            transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.sheet}
            className="w-full max-w-[600px] rounded-xl bg-[var(--stator-surface)] border border-[var(--stator-border-strong)] specular-card stator-modal-sheet overflow-hidden flex flex-col"
          >
            {/* Search Input Header with Live Command Count */}
            <div className="px-4 py-3 border-b border-[var(--stator-border)] flex items-center gap-3 bg-[var(--stator-surface)]">
              <Search className="w-4 h-4 text-[var(--stator-fg-subtle)] shrink-0" strokeWidth={1.5} aria-hidden="true" />
              <input
                ref={inputRef}
                type="text"
                role="combobox"
                aria-expanded={true}
                aria-autocomplete="list"
                aria-controls="stator-cmd-listbox"
                aria-activedescendant={activeOptionId}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  activeAsset
                    ? `Run action on ${activeAsset.name} or jump to workspace…`
                    : 'Type a command, workspace, or media action…'
                }
                aria-label="Search commands"
                className="w-full px-1 py-0.5 rounded bg-transparent text-[13px] text-[var(--stator-fg)] placeholder:text-[var(--stator-fg-subtle)] focus:outline-none"
              />
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] font-mono tabular-nums text-[var(--stator-fg-subtle)] whitespace-nowrap">
                  {isFiltered ? `${filtered.length} / ${actions.length}` : `${actions.length} cmds`}
                </span>
                <Kbd size="xs">Esc</Kbd>
              </div>
            </div>

            {/* Categorized Command Listbox */}
            <LayoutGroup id="stator-command-palette-results">
              <div
                id="stator-cmd-listbox"
                role="listbox"
                aria-label="Workspace commands"
                className="max-h-[372px] overflow-y-auto px-2 py-2 space-y-2.5"
              >
                {groupedSections.length === 0 ? (
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={REDUCED_FADE}
                    className="py-10 text-center space-y-1"
                  >
                    <p className="text-xs font-medium text-[var(--stator-fg)]">
                      No matching workspace commands
                    </p>
                    <p className="text-[11px] text-[var(--stator-fg-subtle)]">
                      Try searching for WebP, EXIF, Color Grade, Batch, or Export.
                    </p>
                  </motion.div>
                ) : (
                  groupedSections.map((group) => (
                    <div key={group.section} className="space-y-0.5">
                      <div className="px-2.5 pt-1 pb-1 flex items-center justify-between">
                        <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--stator-fg-subtle)]">
                          {group.section}
                        </span>
                        {group.section === 'Active File Actions' && activeAsset && (
                          <span className="text-[10px] font-mono text-[var(--stator-fg-muted)] truncate max-w-[220px]">
                            {activeAsset.name}
                          </span>
                        )}
                      </div>

                      {group.items.map(({ action, flatIndex }) => {
                        const isHighlighted = flatIndex === selectedIndex;
                        const optionId = `stator-cmd-opt-${action.id}`;
                        const inner = (
                          <>
                            {isHighlighted && (
                              <motion.span
                                layoutId="stator-cmd-highlight"
                                transition={reducedMotion ? REDUCED_FADE : STATOR_SPRING.snappy}
                                aria-hidden="true"
                                className="absolute inset-0 rounded-md bg-[var(--stator-surface-2)] border border-[var(--stator-border-strong)]"
                              />
                            )}
                            <div className="relative z-10 flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-6 h-6 rounded-md flex items-center justify-center shrink-0 border transition-colors ${
                                  isHighlighted
                                    ? 'bg-[var(--stator-surface)] border-[var(--stator-border-strong)] text-[var(--stator-fg)]'
                                    : 'bg-[var(--stator-shell)] border-[var(--stator-border)] text-[var(--stator-fg-muted)]'
                                }`}
                              >
                                {action.icon}
                              </span>
                              <span className="font-medium text-[var(--stator-fg)] truncate">
                                {action.label}
                              </span>
                            </div>
                            <div className="relative z-10 flex items-center gap-2 shrink-0">
                              {action.href ? (
                                <ExternalLink className="w-3.5 h-3.5 text-[var(--stator-fg-muted)]" strokeWidth={1.5} />
                              ) : action.shortcut ? (
                                renderShortcutKeycaps(action.shortcut)
                              ) : isHighlighted ? (
                                <Kbd size="xs">↵</Kbd>
                              ) : null}
                            </div>
                          </>
                        );

                        if (action.href) {
                          return (
                            <a
                              key={action.id}
                              ref={(node) => {
                                if (node) optionRefs.current.set(action.id, node);
                                else optionRefs.current.delete(action.id);
                              }}
                              id={optionId}
                              role="option"
                              aria-selected={isHighlighted}
                              data-cmd-id={action.id}
                              href={action.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              onMouseEnter={() => setSelectedIndex(flatIndex)}
                              onClick={onClose}
                              className="relative w-full px-2.5 py-2 rounded-md text-left text-xs flex items-center justify-between gap-3 cursor-pointer"
                            >
                              {inner}
                            </a>
                          );
                        }

                        return (
                          <button
                            key={action.id}
                            ref={(node) => {
                              if (node) optionRefs.current.set(action.id, node);
                              else optionRefs.current.delete(action.id);
                            }}
                            id={optionId}
                            role="option"
                            aria-selected={isHighlighted}
                            type="button"
                            onMouseEnter={() => setSelectedIndex(flatIndex)}
                            onClick={() => {
                              playUiSound('tick');
                              action.onSelect();
                              onClose();
                            }}
                            className="relative w-full px-2.5 py-2 rounded-md text-left text-xs flex items-center justify-between gap-3 cursor-pointer"
                          >
                            {inner}
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            </LayoutGroup>

            {/* Persistent 36px Raycast Action Footer Bar */}
            <div className="h-9 px-4 border-t border-[var(--stator-border)] bg-[var(--stator-shell)] flex items-center justify-between gap-3 shrink-0 text-[11px] text-[var(--stator-fg-muted)]">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full bg-[var(--stator-success)] shrink-0"
                />
                <span className="font-medium text-[var(--stator-fg)] truncate">
                  {workspaceSummary}
                </span>
                {sharedAssets.length > 0 && (
                  <>
                    <span aria-hidden="true" className="text-[var(--stator-fg-subtle)]">
                      ·
                    </span>
                    <span className="font-mono tabular-nums truncate max-w-[180px]">
                      {activeAsset ? activeAsset.name : `${sharedAssets.length} files in tray`}
                    </span>
                  </>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Kbd size="xs">↵</Kbd>
                  <span>Run</span>
                </span>
                <span className="hidden sm:inline-flex items-center gap-1 whitespace-nowrap">
                  <Kbd size="xs">↑</Kbd>
                  <Kbd size="xs">↓</Kbd>
                  <span>Navigate</span>
                </span>
                <span className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap">
                  <Kbd size="xs">Esc</Kbd>
                  <span>Close</span>
                </span>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
