# Stator

**Local media studio. Zero uploads.**

[![Release](https://img.shields.io/badge/release-v2.0.0-18181B?style=flat-square)](https://github.com/AYYU945/Stator/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-18181B?style=flat-square)](./LICENSE)
[![Network Egress](https://img.shields.io/badge/network_egress-0_bytes-18181B?style=flat-square)](#privacy--zero-egress-architecture)
[![Runtime](https://img.shields.io/badge/runtime-WebCodecs_%2B_Local_WASM-18181B?style=flat-square)](#architecture)
[![Tests](https://img.shields.io/badge/vitest-130_passing-18181B?style=flat-square)](#available-scripts)

Stator is an open-source, local-first creative workstation and media engineering suite that runs 100% inside the browser. Convert, compress, trim, color-grade, annotate, vectorize, master, inspect, and sign video, audio, images, animated GIFs, SVGs, and PDFs directly in browser memory via hardware WebCodecs (`mediabunny`), self-hosted FFmpeg WebAssembly (`@ffmpeg/core` / `@ffmpeg/core-mt`), lazy-loaded WASM image codecs (`libheif-js`, `@jsquash/avif`, `@jsquash/oxipng`), Web Audio `OfflineAudioContext`, `pdf-lib`, and `OffscreenCanvas` workers.

**No backend server. No accounts. No telemetry. No remote CDN requests. Every byte stays on your device.**

[Installation](#installation) · [Workspaces](#workspaces--tools) · [Formats](#supported-formats) · [Privacy](#privacy--zero-egress-architecture) · [Shortcuts](#keyboard-shortcuts) · [Deployment](#deployment--cross-origin-isolation) · [Architecture](#architecture) · [License](#license--attribution)

<!--
Optional theme-aware hero preview (uncomment once you add screenshots to docs/):
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/stator-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="./docs/stator-light.png">
  <img alt="Stator Studio Workspace" src="./docs/stator-dark.png" width="100%">
</picture>
-->

---

## Core Design Principles

| Pillar | Implementation |
| --- | --- |
| **Verifiable Zero Egress** | Production builds enforce a strict CSP (`connect-src 'self' blob:`, `object-src 'none'`) with self-hosted variable fonts, icons, and WASM binaries. Verify `0 B` uploaded in browser DevTools. |
| **6-Workspace Shared Media Tray** | Drop files, nested folders (preserving paths for ZIP exports), or paste from clipboard (`Cmd/Ctrl + V`) once. Assets stay synced across all 6 workspaces and every file-accepting Lab tab. |
| **Single-Pass Media Pipelines** | Multi-step automation recipes compile into a single `PresetSettings` encode pass to avoid generational quality loss from chained re-encodes. |
| **Precision Monochrome UI** | Unified `Soft Ivory` (Light) and `Graphite Black` (Dark) workstation with frequency-aware `motion/react` spring physics, drag-to-reorder queues, inline two-step confirmations, undo toasts, and full OS + in-app reduced-motion parity. |
| **100% Offline PWA** | Workbox service worker and dedicated runtime caches (`stator-wasm-codecs-v1`, `stator-wasm-binaries-v1`) allow full offline processing once loaded or installed. |

---

## Installation

Stator requires **no backend services, databases, or API keys**. Install it directly as an offline PWA or run it locally from source.

### Option 1: Install as an Offline App (PWA)

Open your hosted Stator instance in any modern Chromium or WebKit browser:

- **Desktop (Chrome, Edge, Brave, Arc):** Click the **Install** icon in the address bar, or open the browser menu -> **Cast, save, and share** -> **Install Stator**.
- **Android (Chrome / Edge):** Tap the browser menu -> **Add to Home screen** -> **Install**.
- **iOS / iPadOS (Safari):** Tap **Share** -> **Add to Home Screen**.

Once loaded, Workbox caches the application shell, typography, and WASM codecs for offline use.

### Option 2: Install & Run Locally from Source

#### Prerequisites
- **Node.js** `18.x` or higher (`20+` recommended)
- **npm** `9+`
- **Git**

#### 1. Clone and install dependencies
```bash
git clone [https://github.com/AYYU945/Stator.git](https://github.com/AYYU945/Stator.git)
cd Stator
npm install
```

#### 2. Start the development server
```bash
npm run dev
```
Syncs self-hosted FFmpeg WASM cores into `public/wasm/` and starts Vite at `http://localhost:3000` with `COOP`/`COEP` headers enabled for multi-threaded WASM.

#### 3. Run a local production build
```bash
npm run build
npm run preview
```
Builds `dist/` with strict CSP (`connect-src 'self' blob:`) and Workbox PWA assets, then serves the production bundle locally with Cross-Origin Isolation headers.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Syncs WASM binaries and starts Vite dev server on port `3000` with `COOP`/`COEP` headers. |
| `npm run build` | Syncs WASM binaries into `public/wasm/` and compiles the production bundle into `dist/`. |
| `npm run preview` | Serves the compiled `dist/` bundle locally with Cross-Origin Isolation headers. |
| `npm run test` | Runs the Vitest unit test suite (17 test files / 130 tests covering engines, encoders, presets, and rename rules). |
| `npm run lint` | Runs strict TypeScript type-checking (`tsc --noEmit`). |
| `npm run copy-wasm` | Copies `@ffmpeg/core` and `@ffmpeg/core-mt` assets into `public/wasm/`. |
| `npm run clean` | Removes build artifacts (`dist/`). |

---

## Workspaces & Tools

### 1. Core Studio
Universal darkroom transcoder, adaptive compressor, video/audio editor, and batch queue.
- **Smart Compression & Batch Queue:** Adaptive compression modes (`Smaller`, `Balanced`, `Highest`, `Target Size MB` with feasibility validation, `Custom`), toggleable **Queue Table** and **Batch Contact Sheet** views, drag-to-reorder queues, live animated savings counters, folder-preserving ZIP exports, and token-based batch filename renaming (`{name}`, `{format}`, `{width}x{height}`, `{index}`, `{date}`, `{quality}`, prefix/suffix, find & replace, case transforms).
- **Darkroom Image Stage:** Split-curtain `BeforeAfterSlider`, live `CropOverlayCanvas`, rotation (`90deg` steps + custom angle), flips, auto-trim whitespace/black bars, direct-on-canvas draggable text/logo/tiled watermarks, pixel effects, chroma/smart background removal, blur/pixelate redaction boxes, `.ICO` / Favicon PWA ZIP packs, baseline `TIFF`, 24-bit `BMP`, and lazy-cached `HEIC` / `AVIF` / `OxiPNG`.
- **Video & Audio Timeline:** Dual-handle trim timeline, frame capture PNG export, multi-resolution ladder ZIPs (`1080p`, `720p`, `480p`), clip merge, audio track replacement, `-16 LUFS` EBU R128 loudness normalization, high-pass noise reduction, EQ presets, subtitle burn-in, and ID3 tagging.

### 2. Design Lab (8 Tools)

| Tool | Capabilities |
| --- | --- |
| **BG Remover** | Multi-seed edge-aware Flood Fill + Sobel edge-barrier foreground cutout (`bgRemoverEngine`) with hair/soft-edge feathering, color-spill despill, adaptive tolerance, and manual Erase/Restore brush. |
| **Markup Studio** | Vector screenshot annotation canvas with arrows, shapes, auto-incrementing step badges, highlighter, callout text, blur/pixelate privacy redaction, zoom loupe, undo/redo, and Retina PNG export. |
| **Color Grade** | Non-destructive grading with Fritsch-Carlson monotonic cubic spline RGB & Master Tone Curves, live 256-bin RGB/Luminance histogram, split toning, 6 film looks, and `.cube` 3D LUT import/export. |
| **Trace & QR** | Bitmap-to-SVG contour tracer (k-means quantization + RDP/Chaikin path smoothing) and ISO/IEC 18004 styled QR generator (URL, Wi-Fi, vCard, custom modules/colors, center logo knockout, SVG/PNG export). |
| **Mockup Studio** | Device and window frames (`macOS`, browser chrome, phone bezels) with studio backdrops, shadows, padding, and Retina export. |
| **Collage Stitcher** | Multi-image Grid, Bento, Horizontal Strip, and Vertical Strip layouts with drag-to-reorder slots, gap, corner radius, aspect ratio, and background controls. |
| **SVG Studio** | Client-side SVG optimizer/minifier, React JSX component generator, and `@1x`/`@2x`/`@3x` PNG/WebP ZIP rasterizer. |
| **Color Palette** | Dominant color extraction (Hex, RGB, OKLCH), WCAG AA/AAA contrast matrices, and one-click CSS/Tailwind token export. |

### 3. Motion Lab (6 Workflows)

| Tool | Capabilities |
| --- | --- |
| **Clip Merger** | Multi-clip drag-to-reorder timeline with per-clip In/Out trimming, hard cuts or FFmpeg `xfade` crossfades, resolution normalization, and single-file MP4/WebM export. |
| **SRT Editor** | Interactive `.SRT`/`.VTT` cue table synced to video playback with click-to-seek, global millisecond shift (`+/-ms`), cue split/merge/add, export, and FFmpeg hard-burn. |
| **Timed Captions** | Styled kinetic text overlays burned directly into Video, GIF, or Image outputs with font, stroke, box, and timing controls. |
| **Storyboard** | Automatic video contact-sheet thumbnail grid generator with optional burned-in timecodes and high-res PNG/JPEG export. |
| **PiP & Split-Screen** | Dual-video Picture-in-Picture and Side-by-Side / Stacked composer with live layout preview and audio track mixing. |
| **Waveform MP4** | Audio-to-video audiogram generator rendering animated frequency bars or oscilloscopes over custom artwork. |

### 4. Audio Workshop (3 Tools)

| Tool | Capabilities |
| --- | --- |
| **Voice Recorder** | Zero-upload browser microphone capture with live level meter, pause/resume, and direct WAV/MP3 export into the Shared Media Tray. |
| **EQ & Spectrogram** | Radix-2 FFT frequency spectrogram, autocorrelation BPM tempo detector, 10-band Parametric EQ (`32 Hz` to `16 kHz`) + high-pass + dynamic compressor (`OfflineAudioContext`), and Silence Chapter Splitter with batch ZIP WAV export. |
| **Pitch & Loop** | Semitone pitch shifter, tempo/speed scaling (Nightcore / Lo-Fi presets), seamless crossfade loop builder, and iPhone `.M4R` ringtone exporter. |

### 5. PDF & Developer Lab (5 Tools)

| Tool | Capabilities |
| --- | --- |
| **PDF Toolkit** | Local PDF Merge, Split/Extract/Rotate, PDF-to-Images (`pdfjs-dist`), Sign & Watermark (freehand signature pad, date/text stamps, tiled watermarks), and Images-to-PDF composer (`A4`, `Letter`, `Fit-to-Image`). |
| **EXIF & Privacy** | Deep EXIF, IPTC, XMP, Camera, and GPS inspector (`exifr`), verified 0-tag Privacy Scrubber, and pure client-side PNG `tEXt` metadata injector with CRC-32 checksums. |
| **Image Diff** | Pixel-by-pixel regression QA checker with Diff Heatmap, Split Curtain, and Onion-Skin modes alongside live `PSNR (dB)`, `MSE`, `Changed Pixels %`, and `Max Channel Delta`. |
| **Dev Assets** | Base64 Data URI generator, compact LQIP blurred placeholder builder, and responsive multi-width `srcset` + `<picture>` HTML + ZIP asset bundler. |
| **Stream Analyzer** | Deep FFmpeg container/codec/bitrate probe paired with broadcast EBU R128 Loudness (`LUFS`) and true-peak dynamics inspection. |

### 6. GIF Studio, Quality Lab & Smart Pipelines
- **GIF & Animation Studio:** Drag-to-reorder frame Maker (crossfades, per-frame `ms` duration, boomerang/reverse, sprite sheet export), Video to Anim (`palettegen` + `paletteuse`), Frame Splitter, Optimizer, Sprite Sheet, Screen Recorder, Repair Tool, and shareable `#preset=` Creator Recipes.
- **Quality Lab:** Side-by-side codec and quality benchmarking with real-time animated `PSNR`/`SSIM` telemetry, pixel diff inspection, and winning preset handoff to Core Studio.
- **Smart Pipelines:** Visual drag-to-reorder automation builder compiling multi-step edits into a single-pass encode, complete with JSON import/export and shareable recipe links.

---

## Three-Tier Architecture: Web Studio, Desktop Studio & Agent Companion

Stator `v2.0.0` runs 100% locally across three interchangeable surfaces sharing one codebase:

| Surface | Runtime | Key Capabilities |
| --- | --- | --- |
| **Web Studio (PWA)** | Browser (WebCodecs + WASM) | Zero-egress offline workstation (`connect-src 'self' blob:`), 6 workspaces, GitHub Pages `/Stator/` support. |
| **Desktop Studio (Tauri v2)** | Native Rust shell (`src-tauri/`) | Direct multi-file folder export (`write_batch_outputs`), native multi-core FFmpeg acceleration (`run_native_ffmpeg`), and `.stator/handoff/` agent round-trips. |
| **Agent Companion (`stator-mcp` & CLI)** | Node (`packages/stator-agent/`) | 6 local builder tools exposed identically over `stator` CLI (`--json`) and `stator-mcp` `stdio` MCP server. |

### Desktop Studio Scripts

```bash
npm run desktop:dev    # Launch native Tauri v2 Desktop Studio against local Vite server
npm run desktop:build  # Build production frontend + native OS installer bundles
```

Native installers for macOS (`arm64` & `x64`), Linux (`ubuntu-22.04`), and Windows are built automatically via [`.github/workflows/release-desktop.yml`](./.github/workflows/release-desktop.yml) on every `v*` tag.

### Agent Companion Tools (`stator-mcp` & CLI)

| Tool | CLI Command | Purpose |
| --- | --- | --- |
| `stator_visual_qa` | `stator visual-qa` | Before/after pixel diff, PSNR/MSE, clustered `diffRegions`, blank/clipping heuristics, and `vision-diff-strip.png`. |
| `stator_video_to_frames` | `stator video-to-frames` | Local `ffmpeg` frame sampling into a deduplicated, timestamped `keyframes-sheet.png` + `keyframes.json`. |
| `stator_ship_web_assets` | `stator ship-web-assets` | Strips metadata and builds `favicon.ico`, PWA PNGs, responsive `WebP`/`AVIF` ladders, LQIP blur, and HTML snippets. |
| `stator_extract_tokens` | `stator extract-tokens` | Dominant OKLCH/Hex palette extraction, pairwise WCAG AA/AAA matrix, and Tailwind v4 `@theme` CSS. |
| `stator_scrub_exif` | `stator scrub-exif` | Inspect/strip EXIF, IPTC, XMP, and GPS tags with 0-residual verification (`--check-only` for pre-commit CI). |
| `stator_desktop_handoff` | `stator handoff` | Write `.stator/handoff/pending.json` for human review in Desktop Studio and optionally poll for `result.json`. |

Setup guides for **Antigravity**, **Claude Code**, **Codex**, and shell-only CLI usage live in [`community/skills/stator/INSTALL.md`](./community/skills/stator/INSTALL.md). Shareable Agent Skills, Smart Pipeline recipes (`.stator.json`), and CC0 `.cube` LUTs live in [`community/`](./community/).

---

## Supported Formats

| Category | Inputs | Export Targets | Engine Notes |
| --- | --- | --- | --- |
| **Images** | `PNG`, `JPEG`, `WEBP`, `AVIF`, `HEIC`/`HEIF`, `GIF`, `BMP`, `ICO`, `SVG` | `WEBP`, `PNG` (OxiPNG), `JPEG`, `AVIF`, `SVG`, `ICO`, `TIFF`, `BMP`, `GIF`, `APNG`, `PDF`, PWA ZIP | `HEIC`, `AVIF`, and `OxiPNG` WASM codecs lazy-load locally on first use and cache offline (`stator-wasm-codecs-v1`). |
| **Video** | `MP4`, `MOV`, `MKV`, `WEBM`, `AVI`, `M4V`, `FLV`, `TS`, `OGV` | `MP4`, `WEBM`, `MOV`, `MKV`, `AVI`, `GIF`, `APNG`, `WEBP`, `AVIF`, `MP3`, `WAV`, Multi-Res ZIP | Uses hardware WebCodecs (`mediabunny`) when supported, with automatic multi-threaded or single-threaded FFmpeg WASM fallback. |
| **Audio** | `MP3`, `WAV`, `AAC`, `OGG`, `FLAC`, `M4A`, `OPUS`, `WMA` | `MP3`, `WAV`, `AAC`, `OGG`, `FLAC`, `M4R`, Chapter ZIP | Web Audio `OfflineAudioContext` for 10-band EQ and FFT analysis; FFmpeg WASM for transcoding and EBU R128 loudness. |
| **Docs & Meta** | `PDF`, `SRT`, `VTT`, `.CUBE` (3D LUT) | `PDF`, `PNG`/`JPEG` ZIP, `SRT`, `VTT`, `.CUBE`, `JSON` | Processed strictly in browser memory via `pdf-lib`, `pdfjs-dist`, and custom TypeScript engines. |

---

## Privacy & Zero-Egress Architecture

- **Strict Content Security Policy:** Production builds enforce `connect-src 'self' blob:` and `object-src 'none'`. Zero analytics scripts, font CDNs, or external API calls leave the device.
- **Self-Hosted Dependencies:** Variable typography (`@fontsource-variable/plus-jakarta-sans`, `@fontsource-variable/jetbrains-mono`), icons, and WebAssembly binaries (`/wasm/`) are bundled locally and cached via Workbox.
- **Ephemeral Privacy Mode (RAM-Only):** Toggle Ephemeral Mode in Settings to run strictly in volatile memory without writing snapshots, project states, or history caches to `IndexedDB`.
- **Bounded Cache & Two-Step Purge:** Standard mode maintains a bounded `250 MB` LRU conversion cache in `IndexedDB` and `localStorage` with an inline two-step confirmation for full storage purge.

---

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| <kbd>Cmd</kbd> / <kbd>Ctrl</kbd> + <kbd>K</kbd> | Open Global Command Palette |
| <kbd>Cmd</kbd> / <kbd>Ctrl</kbd> + <kbd>V</kbd> | Paste image or media from clipboard into Shared Media Tray |
| <kbd>\</kbd> (Hold) | Hold-to-compare original in Darkroom Canvas |
| <kbd>+</kbd> / <kbd>-</kbd> / <kbd>0</kbd> | Zoom in, zoom out, or reset Darkroom Canvas |
| <kbd>Space</kbd> + Drag | Pan Darkroom Canvas |
| <kbd>Space</kbd> / <kbd>K</kbd> | Play or pause Video & Audio Timeline |
| <kbd>J</kbd> / <kbd>L</kbd> | Shuttle timeline reverse / forward (`2s`) |
| <kbd>I</kbd> / <kbd>O</kbd> | Set timeline Trim In / Out points |
| <kbd>S</kbd> | Split clip at playhead |
| <kbd>Cmd</kbd> / <kbd>Ctrl</kbd> + <kbd>Z</kbd> / <kbd>Shift</kbd> + <kbd>Z</kbd> | Undo / Redo project or canvas edits |
| <kbd>←</kbd> / <kbd>→</kbd> | Scrub `BeforeAfterSlider` or step frames |

---

## Deployment & Cross-Origin Isolation

Multi-threaded FFmpeg WebAssembly (`@ffmpeg/core-mt`) relies on `SharedArrayBuffer`, which requires Cross-Origin Isolation (`window.crossOriginIsolated === true`). Configure your static host to send:

```http
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Pre-configured deployment templates are included in the repository:
- **Vercel:** [`vercel.json`](./vercel.json)
- **Cloudflare Pages / Netlify:** [`public/_headers`](./public/_headers) and [`public/_redirects`](./public/_redirects)

> **Automatic Fallback:** On hosts without Cross-Origin Isolation headers, Stator automatically falls back to single-threaded `@ffmpeg/core` and hardware WebCodecs so all workflows continue uninterrupted.

---

## Architecture

### Tech Stack

| Layer | Technologies |
| --- | --- |
| **UI, Motion & State** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Motion (`motion/react`), Lucide React |
| **Video & Audio Engines** | `mediabunny` (WebCodecs), `@ffmpeg/ffmpeg`, `@ffmpeg/core` & `@ffmpeg/core-mt` (`0.12.6`), Web Audio `OfflineAudioContext` |
| **Image & Vector Engines** | `OffscreenCanvas` worker pool (`imageWorkerPool`), `libheif-js`, `@jsquash/avif`, `@jsquash/oxipng`, Fritsch-Carlson spline & `.cube` LUT engine, contour SVG tracer, Flood Fill + Sobel BG remover |
| **Documents & Metadata** | `pdf-lib`, `pdfjs-dist`, `exifr`, `qrcode`, `JSZip`, custom PNG `tEXt` & CRC-32 writer |
| **PWA & Verification** | Workbox (`vite-plugin-pwa`), Vitest (`17 suites / 130 unit tests`), strict `tsc --noEmit`, Playwright E2E |

### Project Structure

```text
Stator/
├── public/
│   ├── _headers                      # Cloudflare Pages / Netlify COOP & COEP headers
│   ├── _redirects                    # SPA routing fallback
│   ├── wasm/                         # Self-hosted @ffmpeg/core & @ffmpeg/core-mt binaries
│   └── favicon.svg
├── scripts/
│   └── copy-wasm.mjs                 # Syncs FFmpeg WASM binaries into public/wasm/
├── src/
│   ├── __tests__/                    # Vitest unit test suites (17 files / 130 tests)
│   ├── components/
│   │   ├── landing/                  # LandingPage, HeroSpatialStage, ExplodedWorkspaceStack, StudioShowcaseReel, LandingSections
│   │   ├── layout/                   # Sidebar rail & TopBar
│   │   ├── studio/                   # StatorStudio, StudioInspector, UnifiedStudioBar, SharedMediaTray, BatchContactSheet, BatchRenamePanel, CropOverlayCanvas, AudioWaveformBar, ExportCenterModal
│   │   ├── design-lab/               # 8 Design Lab tools (BG Remover, Markup, Color Grade, Trace & QR, Mockup, Collage, SVG, Palette)
│   │   ├── motion-lab/               # 6 Motion Lab workflows (Clip Merger, SRT Editor, Timed Captions, Storyboard, PiP/Split, Waveform MP4)
│   │   ├── audio-lab/                # 3 Audio Workshop tools (Voice Recorder, EQ & Spectrogram, Pitch & Loop)
│   │   ├── pdf-dev-lab/              # 5 PDF & Dev tools (PDF Toolkit, EXIF & Privacy, Image Diff, Dev Assets, Stream Analyzer)
│   │   ├── gif-studio/               # Maker, Optimizer, Splitter, Sprite & Screen Capture tabs
│   │   ├── inspector/                # BeforeAfterSlider, AdvancedPresetsModal
│   │   ├── ui/                       # Primitives, MotionPrimitives, LabDropZone
│   │   ├── CommandPalette.tsx        # Cmd/Ctrl+K global launcher
│   │   ├── QualityLabView.tsx        # PSNR/SSIM encoder benchmark lab
│   │   ├── SmartPipelinesView.tsx    # Single-pass recipe automation builder
│   │   └── ...                       # Workspace shells, HomeDashboard, Projects, History, Settings, Guide
│   ├── hooks/                        # Conversion queue, project workspace & undo/redo hooks
│   ├── lib/                          # Motion config, sharedMediaContext, presets, pipelines, theme & settings stores
│   ├── types/                        # TypeScript domain contracts
│   ├── utils/                        # Core media, audio, vector, PDF, QA & codec engines
│   ├── workers/                      # OffscreenCanvas background image workers
│   ├── App.tsx                       # Root shell, MotionConfig reduced-motion sync & legal routes
│   └── main.tsx
├── vercel.json                       # Vercel headers & SPA rewrites
├── vite.config.ts                    # Dev/preview COOP/COEP headers, CSP & PWA manifest
└── package.json
```

---

## Documentation & Community

- **Release Notes:** [`CHANGELOG.md`](./CHANGELOG.md)
- **Contributing Guide:** [`CONTRIBUTING.md`](./CONTRIBUTING.md)
- **Code of Conduct:** [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)
- **Security Policy:** [`SECURITY.md`](./SECURITY.md)
- **Issues & Feature Requests:** [GitHub Issues](https://github.com/AYYU945/Stator/issues/new/choose)

---

## License & Attribution

- **Stator Codebase:** Licensed under the **[MIT License](./LICENSE)**.
- **Third-Party Codecs & Libraries:** Self-hosted WebAssembly binaries and bundled libraries retain their respective licenses (`@ffmpeg/core` & `@ffmpeg/core-mt` GPL-2.0-or-later, `libheif-js` LGPL-3.0, `mediabunny` MPL-2.0, `@jsquash/avif` & `@jsquash/oxipng` Apache-2.0 / BSD-2-Clause / MIT, `pdfjs-dist` Apache-2.0, `pdf-lib` & `qrcode` MIT, self-hosted `OFL-1.1` fonts). Full notices are documented in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) and bundled in `dist/THIRD_PARTY_NOTICES.md`.
- **Maintainer:** [AYYU945](https://github.com/AYYU945) · [github.com/AYYU945/Stator](https://github.com/AYYU945/Stator)
