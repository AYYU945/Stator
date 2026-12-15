# Stator

**An all-in-one, local-first creative and media studio that runs 100% inside your browser.**

[![Version](https://img.shields.io/badge/release-v1.3.0-292A2D?style=flat-square)](https://github.com/AYYU945/Stator/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-292A2D?style=flat-square)](./LICENSE)
[![Privacy](https://img.shields.io/badge/network_egress-zero_bytes-292A2D?style=flat-square)](#privacy--zero-network-architecture)
[![Runtime](https://img.shields.io/badge/processing-WebCodecs_%2B_Local_WASM-292A2D?style=flat-square)](#architecture)

Stator is a unified desktop-class media workstation built for engineers, designers, and creators who refuse to upload private files to third-party servers. Convert, compress, grade, annotate, vectorize, merge, master, inspect, and sign video, audio, images, animated GIFs, SVGs, and PDFs directly in browser memory via WebCodecs (`mediabunny`), self-hosted FFmpeg WebAssembly (`@ffmpeg/core` / `@ffmpeg/core-mt`), lazy-loaded WASM image codecs (`libheif-js`, `@jsquash/avif`, `@jsquash/oxipng`), Web Audio API, `pdf-lib`, and `OffscreenCanvas` workers.

**No backend server. No account system. No telemetry. No remote CDN requests. Every byte stays on your device.**

[Overview](#unified-studio-experience) · [Capability Matrix](#capability-matrix) · [Supported Formats](#supported-formats) · [Privacy Architecture](#privacy--zero-network-architecture) · [Keyboard Shortcuts](#keyboard-shortcuts) · [Quick Start](#quick-start) · [Deployment](#deployment--cross-origin-isolation) · [Architecture](#architecture) · [License](#license--attribution)

---

## Unified Studio Experience

Stator brings every creative utility into a single keyboard-first shell designed around a **Monochrome Luxe** aesthetic (`Soft Ivory` Light / `Graphite Black` Dark, machined surface elevation with directional specular hairlines, Darkroom canvas stage, tabular monospace telemetry, and full reduced-motion parity):

- **Shared Media Tray & Universal Drop Zones:** Drop files, nested folders, or paste from the clipboard (`Cmd/Ctrl + V`) anywhere—including directly onto the Launch Page hero—to stage assets synced across Core Studio, GIF Studio, Design Lab, Motion Lab, Audio Workshop, and PDF & Dev Lab, with validated drag-and-drop intake (`LabDropZone`) inside every file-accepting Lab tab.
- **Precision Spring Motion & Tactile Micro-Interactions:** Built with frequency-aware, interruptible `motion/react` physics featuring tactile button presses, shared `layoutId` workspace and tab indicators, spring-interpolated tabular counters (`MB`, `%`, `PSNR`/`SSIM`), zero-layout-shift morphing icons, animated layout sorting, drag-to-reorder queues, inline two-step destructive confirmations, animated undo toasts, and synchronized OS `prefers-reduced-motion` + in-app Reduced Motion parity (`<MotionConfig>`).
- **Keyboard-First Command Palette (`Cmd/Ctrl + K`) & Hardware Telemetry:** Instant launcher access to every workspace, specialized lab tool, context-aware active file actions, export dialog, and theme toggle, paired with machined `<Kbd>` keycaps and live local-engine telemetry.
- **3D Spatial Launch Page & Live Capability Probe:** Pure CSS 3D architectural stage (`HeroSpatialStage`), interactive 6-workspace `ExplodedWorkspaceStack`, live micro-demos, and real-time `probeBrowserCapabilities()` runtime verification—zero WebGL/Three.js overhead and zero external assets.
- **Saved Projects & Smart Pipelines:** Persist multi-file workspaces with inline-validated renames, undo/redo snapshots in `IndexedDB`, or chain multi-step resize, grade, watermark, and transcode recipes into single-pass encodes across entire batches.

---

## Capability Matrix

### 1. Core Studio (Converter, Compressor, Video, Image & Audio)
- **Universal Media Transcoder & Smart Compressor:** Adaptive target-MB compression with inline clamp validation and smart downscaling, **Batch Contact Sheet** visual grid + drag-to-reorder queue table view, live animated savings telemetry, **live filename rename rules** (tokens, prefix/suffix, find & replace), folder-preserving ZIP exports, and interactive `BeforeAfterSlider` inspection.
- **Image Studio:** Live `CropOverlayCanvas`, **direct canvas watermark drag & resize**, **auto-trim whitespace**, rotation/flip, tonal grading, text/logo/tiled watermarks, `.ICO` & Favicon/PWA ZIP packs, baseline `TIFF`, 24-bit `BMP`, and lazy-cached `HEIC` decode / `AVIF` encode / lossless `OxiPNG`.
- **Video & Audio Timeline:** Dual-handle filmstrip trim timeline (`Space`, `J`/`K`/`L`, `I`/`O`, `S`), multi-resolution ZIP ladders (`1080p`, `720p`, `480p`), frame capture PNG export, audio track replacement, `-16 LUFS` EBU R128 loudness normalization, and ID3 tagging.

### 2. Design Lab
| Tool | Capabilities |
| --- | --- |
| **BG Remover** | Multi-seed edge-aware Flood Fill + Foreground Cutout engine (`bgRemoverEngine`) with hair/soft-edge feathering, color-spill despill, adaptive tolerance, and manual Erase/Restore refine brush. |
| **Markup Studio** | Vector screenshot annotation canvas with arrows, shapes, auto-incrementing numbered step badges, highlighter, callout text, pixelate/blur privacy redaction, interactive zoom loupe, drag-to-reposition, undo/redo, and Retina PNG export. |
| **Color Grade** | Non-destructive Lightroom-style grading with Fritsch-Carlson monotonic cubic spline **RGB & Master Tone Curves**, live 256-bin RGB/Luminance histogram, shadows/highlights split toning, 6 film looks, and **`.cube` 3D LUT** import/export. |
| **Trace & QR** | **Bitmap-to-SVG Vector Tracer** (k-means color quantization, contour tracing, RDP/Chaikin path smoothing) + **Styled QR Code Studio** (ISO/IEC 18004 URL, Wi-Fi, and vCard modes, square/rounded/dot modules, custom colors, center logo knockout, SVG & PNG export). |
| **Mockup Studio** | Device and window frames (`macOS`, browser chrome, phone bezels) with customizable studio backdrops, shadows, padding, and Retina export. |
| **Collage Stitcher** | Multi-image Grid, Bento, Horizontal Strip, and Vertical Strip layouts with drag-to-reorder slots, gap, corner radius, aspect ratio, and background controls. |
| **SVG Studio** | Local SVG optimizer/minifier, React JSX component generator, and multi-scale `@1x`/`@2x`/`@3x` PNG/WebP ZIP rasterizer. |
| **Color Palette** | Dominant color extraction with Hex, RGB, OKLCH readouts, WCAG AA/AAA contrast matrices, and one-click CSS/Tailwind token export. |

### 3. Motion Lab
| Tool | Capabilities |
| --- | --- |
| **Clip Merger** | Multi-clip drag-to-reorder video timeline with per-clip In/Out segment trimming, hard-cut concatenation or FFmpeg `xfade` crossfade transitions, resolution normalization, and single-file MP4/WebM export. |
| **SRT Editor** | Interactive `.SRT` / `.VTT` cue table with live video synchronization, click-to-seek, global millisecond timing shift (`±ms`), split/merge/add cues, clean `.SRT`/`.VTT` export, and FFmpeg hard-burn onto video. |
| **Timed Captions** | Styled kinetic text and caption overlays burned directly into Video, GIF, or Image outputs with font, stroke, box, and timing controls. |
| **Storyboard** | Automatic video contact-sheet and thumbnail grid generator with optional burned-in timecode stamps and high-res PNG/JPEG export. |
| **PiP & Split-Screen** | Dual-video Picture-in-Picture and Side-by-Side / Stacked split-screen composer with live layout preview and audio track mixing. |
| **Waveform MP4** | Audio-to-video audiogram generator rendering animated frequency bars or oscilloscope waveforms over custom artwork for podcasts and clips. |

### 4. Audio Workshop
| Tool | Capabilities |
| --- | --- |
| **Voice Recorder** | Zero-upload browser microphone & voiceover capture with live level meter, pause/resume, and direct WAV/MP3 export into the Shared Media Tray. |
| **EQ & Spectrogram** | Radix-2 FFT **STFT Frequency Spectrogram**, autocorrelation **BPM Tempo Detector**, **10-Band Parametric Equalizer** (`32 Hz` – `16 kHz`) with presets + high-pass + dynamic compressor (`OfflineAudioContext` WAV mastering), and **Silence Chapter Splitter** with batch ZIP WAV export. |
| **Pitch & Loop** | Pitch semitone shifter, tempo/speed scaling (Nightcore / Lo-Fi presets), seamless crossfade loop builder, and iPhone `.M4R` ringtone exporter. |

### 5. PDF & Developer Lab
| Tool | Capabilities |
| --- | --- |
| **PDF Toolkit** | Local PDF **Merge**, **Split/Extract/Rotate**, **PDF → Images** (`pdfjs-dist` rasterizer), **Sign & Watermark** (freehand signature canvas pad, date/text stamps, diagonal/tiled watermarks), and **Images → PDF** composer (`A4`, `Letter`, `Fit-to-Image`, margins & orientation). |
| **EXIF & Privacy** | Deep EXIF, IPTC, XMP, Camera, and GPS coordinate inspector (`exifr`), verified **Privacy Scrubber** (re-encodes pixels cleanly with 0 residual EXIF/GPS tags), and pure client-side **PNG `tEXt` metadata injector** with CRC-32 checksums. |
| **Image Diff** | Pixel-by-pixel visual regression QA checker featuring **Diff Heatmap**, **Split Curtain**, and **Onion-Skin** overlays alongside live **PSNR (dB)**, **MSE**, **Changed Pixels %**, and **Max Channel Delta** telemetry. |
| **Dev Assets** | Base64 Data URI generator, ultra-compact **LQIP** blurred placeholder builder, and responsive multi-width `srcset` + `<picture>` HTML + ZIP asset bundler. |
| **Stream Analyzer** | Deep FFmpeg container/codec/bitrate stream probe paired with broadcast **EBU R128 Loudness (LUFS)** and true-peak dynamics inspection. |

### 6. GIF Studio, Quality Lab & Smart Pipelines
- **GIF & Animation Studio:** Drag-to-reorder frame sequencer, ZIP/video-to-GIF compiler (`palettegen` + `paletteuse`), Animated WebP/APNG/AVIF export, optimizer, frame splitter, sprite sheet generator, screen recorder, repair tools, and shareable `#preset=` Creator Recipes.
- **Quality Lab:** Side-by-side encoder benchmarking with real-time animated SSIM/PSNR fidelity metrics and file-size savings comparison.
- **Smart Pipelines:** Reusable drag-to-reorder visual automation recipes compiled into a single-pass encode and executed locally across batched files.

---

## Supported Formats

| Category | Supported Inputs | Export Targets | Implementation Notes |
| --- | --- | --- | --- |
| **Images** | `PNG`, `JPEG`, `WEBP`, `AVIF`, `HEIC`/`HEIF`, `GIF`, `BMP`, `ICO`, `SVG` | `WEBP`, `PNG` (OxiPNG), `JPEG`, `AVIF`, `SVG`, `ICO`, `TIFF`, `BMP`, `GIF`, `PDF`, PWA ZIP | `HEIC`, `AVIF`, and `OxiPNG` WASM codecs lazy-load locally on first use and cache offline (`stator-wasm-codecs-v1`). |
| **Video** | `MP4`, `MOV`, `MKV`, `WEBM`, `AVI`, `M4V`, `FLV`, `TS`, `OGV` | `MP4`, `WEBM`, `MOV`, `MKV`, `AVI`, `GIF`, Multi-Res ZIP | Uses hardware-accelerated WebCodecs (`mediabunny`) when compatible; seamlessly falls back to multi-threaded or single-threaded FFmpeg WASM. |
| **Audio** | `MP3`, `WAV`, `AAC`, `OGG`, `FLAC`, `M4A`, `OPUS`, `WMA` | `MP3`, `WAV`, `AAC`, `OGG`, `FLAC`, `M4R`, Chapter ZIP | Web Audio `OfflineAudioContext` for 10-band EQ & FFT spectrogram; FFmpeg WASM for transcoding and EBU R128 loudness. |
| **Documents & Text** | `PDF`, `SRT`, `VTT`, `.CUBE` (3D LUT) | `PDF`, `PNG`/`JPEG` ZIP, `SRT`, `VTT`, `.CUBE`, `JSON` | Powered by `pdf-lib` and `pdfjs-dist` running strictly in browser memory. |

---

## Privacy & Zero-Network Architecture

Stator is engineered with strict client-side isolation:

- **Strict Content Security Policy:** Production builds enforce `connect-src 'self' blob:` with zero third-party analytics, font CDNs, or external API endpoints.
- **Self-Hosted Assets & Codecs:** Typography (`@fontsource-variable/plus-jakarta-sans`, `@fontsource-variable/jetbrains-mono`) and WebAssembly cores (`/wasm/`) ship locally inside the bundle and cache for offline PWA usage via Workbox.
- **Ephemeral Privacy Mode:** Toggle Ephemeral Mode in Settings to process sensitive media strictly in volatile RAM without persisting snapshots or conversion history to `IndexedDB`.
- **Two-Step Storage Purge:** Manage or completely wipe the local `250 MB` LRU conversion history cache with inline two-step confirmation at any time.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Cmd / Ctrl + K` | Open Global Command Palette |
| `Cmd / Ctrl + V` | Paste image or media directly from clipboard into the Shared Media Tray |
| `\` (Hold) | Hold-to-compare original image in Darkroom Canvas |
| `+` / `-` / `0` | Zoom in, zoom out, or reset Darkroom Canvas view |
| `Space + Drag` | Pan Darkroom Canvas |
| `Space` | Play / Pause media preview in Video & Audio Studio |
| `J` / `K` / `L` | Shuttle Reverse / Pause / Forward in Video Studio |
| `I` / `O` | Set Trim In / Out points at current playhead |
| `S` | Split clip at current playhead |
| `Cmd / Ctrl + Z` / `Shift + Z` | Undo / Redo project or canvas annotations |
| `←` / `→` | Scrub interactive `BeforeAfterSlider` or step frames |

---

## Quick Start

Stator requires **no backend services, databases, or API keys**.

### Prerequisites
- **Node.js** `18.x` or higher
- **npm**

### Local Development

```bash
git clone [https://github.com/AYYU945/Stator.git](https://github.com/AYYU945/Stator.git)
cd Stator
npm install
npm run dev
Open http://localhost:3000 in your browser.Available ScriptsCommandDescriptionnpm run devCopies self-hosted FFmpeg WASM cores and starts Vite on port 3000 with COOP/COEP headers.npm run buildSyncs WASM binaries into public/wasm/ and compiles the production bundle into dist/.npm run previewServes the production dist/ build locally with Cross-Origin Isolation headers.npm run testRuns the Vitest unit test suite (17 test files / 130 tests across all processing engines, encoders, batch rename rules, and presets).npm run lintRuns strict TypeScript type-checking (tsc --noEmit).npm run copy-wasmSyncs @ffmpeg/core and @ffmpeg/core-mt assets into public/wasm/.npm run cleanCleans build outputs (dist/).Deployment & Cross-Origin IsolationMulti-threaded FFmpeg WebAssembly (@ffmpeg/core-mt) uses SharedArrayBuffer, which requires Cross-Origin Isolation (window.crossOriginIsolated === true). Configure your static host to serve:HTTPCross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
Ready-to-deploy templates are included in the repository:Vercel: vercel.jsonCloudflare Pages / Netlify: public/_headers & public/_redirectsAutomatic Fallback: In environments without Cross-Origin Isolation, Stator automatically falls back to single-threaded @ffmpeg/core so every conversion continues uninterrupted.ArchitectureTechnology StackLayerTechnologiesUI & MotionReact 19, TypeScript, Vite, Tailwind CSS v4, Motion (motion/react), Lucide ReactVideo, Audio & Image Enginesmediabunny (WebCodecs), @ffmpeg/ffmpeg, @ffmpeg/core & @ffmpeg/core-mt (0.12.6), libheif-js, @jsquash/avif, @jsquash/oxipng, Web Audio API, OffscreenCanvas Worker PoolDocument, Vector & Metadatapdf-lib, pdfjs-dist, exifr, qrcode, pure TS Fritsch-Carlson spline & .cube 3D LUT engine, contour SVG tracer, Radix-2 FFT STFT analyzerStorage & Offline PWABrowser IndexedDB, localStorage, Cache Storage (stator-wasm-codecs-v1), JSZip, Workbox (vite-plugin-pwa)Quality AssuranceVitest (17 suites / 130 unit tests), Playwright E2E, strict tsc --noEmitProject StructurePlaintextStator/
├── public/
│   ├── _headers                      # Cloudflare Pages / Netlify COOP & COEP headers
│   ├── _redirects                    # SPA routing fallback
│   ├── wasm/                         # Self-hosted @ffmpeg/core & @ffmpeg/core-mt binaries
│   └── favicon.svg
├── scripts/
│   └── copy-wasm.mjs                 # Syncs FFmpeg WASM binaries into public/wasm/
├── src/
│   ├── __tests__/                    # Vitest unit test suites (130 tests across 17 files)
│   ├── components/
│   │   ├── landing/                  # LandingPage, HeroSpatialStage, ExplodedWorkspaceStack, StudioShowcaseReel & LandingSections
│   │   ├── layout/                   # Primary Pro Sidebar Rail & TopBar
│   │   ├── studio/                   # StatorStudio, StudioInspector, UnifiedStudioBar, SharedMediaTray, BatchContactSheet, BatchRenamePanel, CropOverlayCanvas, AudioWaveformBar, ExportCenterModal
│   │   ├── design-lab/               # BgRemoverTab, MarkupStudioTab, ColorGradeTab, VectorQrTab, MockupStudioTab, CollageStitcherTab, SvgStudioTab, ColorPaletteTab
│   │   ├── motion-lab/               # ClipMergerTab, SrtEditorTab, TimedTextTab, StoryboardTab, PipSplitTab, WaveformVideoTab
│   │   ├── audio-lab/                # VoiceRecorderTab, SpectrogramEqTab, PitchLoopTab
│   │   ├── pdf-dev-lab/              # PdfToolkitTab, ExifPrivacyTab, ImageDiffTab, DevAssetsTab, StreamAnalyzerTab
│   │   ├── gif-studio/               # Maker, Optimizer, Splitter, Sprite & Capture tabs
│   │   ├── inspector/                # BeforeAfterSlider, AdvancedPresetsModal
│   │   ├── ui/                       # Accessible Primitives, MotionPrimitives, LabDropZone
│   │   ├── DesignLabPanel.tsx        # Unified Design Lab shell
│   │   ├── MotionLabPanel.tsx        # Unified Motion Lab shell
│   │   ├── AudioLabPanel.tsx         # Unified Audio Workshop shell
│   │   ├── PdfDevLabPanel.tsx        # Unified PDF & Developer Lab shell
│   │   ├── GifStudioPanel.tsx        # GIF & Animation Studio shell
│   │   ├── QualityLabView.tsx        # SSIM/PSNR codec benchmark lab
│   │   ├── SmartPipelinesView.tsx    # Multi-step recipe automation builder
│   │   ├── CommandPalette.tsx        # Cmd/Ctrl+K global launcher
│   │   └── ...                       # HomeDashboard, ProjectsView, HistoryWorkspaceView, SettingsView, GuideWorkspaceView
│   ├── hooks/                        # Queue, shared media, project workspace & undo/redo hooks
│   ├── lib/                          # Motion tokens, sharedMediaContext, presets, pipelines, theme & settings stores
│   ├── types/                        # TypeScript domain contracts
│   ├── utils/                        # Core engines (markupEngine, colorGradeEngine, vectorQrEngine, videoMergerSrtEngine, audioMasteringEngine, qaPrivacyPdfEngine, bgRemoverEngine, ffmpegManager, webCodecsEngine, wasmImageCodecs, ...)
│   ├── workers/                      # OffscreenCanvas background image processing workers
│   ├── App.tsx                       # Root application shell, MotionConfig & legal routing
│   └── main.tsx
├── vercel.json                       # Vercel headers & SPA rewrites
├── vite.config.ts                    # Dev/preview headers, CSP & PWA manifest configuration
└── package.json
Documentation & CommunityRelease Notes: CHANGELOG.mdContributing Guide: CONTRIBUTING.mdCode of Conduct: CODE_OF_CONDUCT.mdSecurity Policy: SECURITY.mdIssues & Feature Requests: GitHub IssuesLicense & AttributionStator Codebase: Licensed under the MIT License.Third-Party Codecs & Libraries: Self-hosted WebAssembly binaries and bundled open-source libraries retain their respective licenses (@ffmpeg/core & @ffmpeg/core-mt GPL-2.0-or-later, libheif-js LGPL-3.0, mediabunny MPL-2.0, @jsquash/avif & @jsquash/oxipng Apache-2.0 / BSD-2-Clause / MIT, pdfjs-dist Apache-2.0, pdf-lib & qrcode MIT, self-hosted OFL-1.1 fonts). Complete notices are documented in THIRD_PARTY_NOTICES.md and shipped in dist/THIRD_PARTY_NOTICES.md.Maintainer: AYYU945 · github.com/AYYU945/Stator
---

### Matching `CHANGELOG.md` Entry

Prepend this to your existing `CHANGELOG.md` right above `[1.2.0]`:

```markdown
## [1.3.0] - 2026-12-15

### Added
- **3D Spatial Launch Page:** Introduced `HeroSpatialStage` (scroll-linked CSS 3D perspective stage around `StudioShowcaseReel`) and interactive `ExplodedWorkspaceStack` illustrating the 6-workspace Shared Media Tray architecture with zero external assets or WebGL overhead.
- **Shared Spring Motion System:** Added `src/lib/motion.ts` and `MotionPrimitives` (`AnimatedNumber`, `MorphIcon`, `TwoStepConfirmButton`, `UndoToast`) synced with OS `prefers-reduced-motion` and the in-app Reduced Motion toggle via `<MotionConfig>` and `useStatorReducedMotion()`.
- **Drag-to-Reorder Workflows:** Enabled spring-driven pointer reordering across Batch Queue, Collage Stitcher, Clip Merger, GIF Maker frames, and Smart Pipelines.
- **Keyboard & Optical Materiality Polish:** Upgraded monochrome surface elevation with directional specular hairlines, machined `<Kbd>` keycaps, context-aware Command Palette actions, and direct hero drop/paste intake.

### Changed
- Upgraded all workspace rails and Lab tabs (Design Lab, Motion Lab, Audio Workshop, PDF & Dev Lab, GIF Studio) with shared `layoutId` spring indicators and tactile press feedback.
- Replaced destructive one-click storage/tray wipes with inline two-step confirmation buttons and animated undo toasts.
- Updated `README.md` project structure and keyboard shortcut documentation.

### Verified
- All 17 Vitest suites (130 unit tests), `tsc --noEmit`, production build, and Light/Dark/Mobile Chromium visual 
