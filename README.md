# Stator

**A privacy-first, open-source media studio that runs entirely in your browser.**

[![Version](https://img.shields.io/badge/release-v1.0.0-292A2D?style=flat-square)](https://github.com/AYYU945/Stator/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-292A2D?style=flat-square)](./LICENSE)
[![Architecture](https://img.shields.io/badge/processing-100%25%20local%20WASM-292A2D?style=flat-square)](#architecture)

Stator converts, compresses, trims, and compares video, audio, images, PDFs, and animated GIFs directly in browser memory using browser WebCodecs (`mediabunny`), self-hosted FFmpeg WebAssembly (`@ffmpeg/core`), lazy-loaded WASM image codecs (`libheif-js`, `@jsquash/avif`, `@jsquash/oxipng`), and `OffscreenCanvas` Web Workers. There is no backend server, no account system, no telemetry, and no file upload—your media never leaves your device.

[Features](#features) · [Supported Formats](#supported-formats) · [Quick Start](#quick-start) · [Deployment](#deployment--cross-origin-isolation) · [Architecture](#architecture) · [License](#license--attribution)

---

## Why Stator

- **Zero Network Egress:** Media decoding, transcoding, grading, EXIF inspection, and PDF export run 100% client-side. Typography (`@fontsource-variable/*`) and WebAssembly codecs (`/wasm/`) are self-hosted with offline-ready PWA caching via Workbox and lazy on-demand codec caching (`stator-wasm-codecs-v1`).
- **Universal Codecs + Honest Probing:** WebCodecs support, `SharedArrayBuffer` multi-threading, and native encoders are probed at runtime—falling back seamlessly to self-hosted FFmpeg WASM and lazy WASM image codecs (`AVIF`, `OxiPNG`, `HEIC` decode) with live diagnostics in Engine Diagnostics.
- **Monochrome Luxe Workspace:** Designed around `Soft Ivory` (Light) and `Graphite Black` (Dark) palettes, keyboard-first navigation (`Cmd/Ctrl + K`), density controls, high-contrast focus rings, and full `prefers-reduced-motion` compliance.

---

## Features

### Workspaces & Project Management
- **Home & Batch Queue:** File and nested folder drag-and-drop with ZIP hierarchy preservation, clipboard paste (`Cmd/Ctrl + V`), batch format overrides, and customizable output filename templates.
- **Saved Projects:** Persistent project state, undo/redo history, JSON bundle import/export, and snapshot restoration backed by browser `IndexedDB`.
- **Command Palette:** Instant workspace switching, tool launching, and theme/action execution via `Cmd/Ctrl + K`.

### Image Converter, Compressor & Inspector
- **Real-Time Inspection:** Interactive `BeforeAfterSlider` comparison, live `CropOverlayCanvas`, rotation/flip controls, tonal grading, and a pre-strip EXIF/GPS metadata inspector (`exifr`).
- **Universal WASM Image Codecs:** Lazy-loaded `HEIC`/`HEIF` decoding (`libheif-js`), universal `AVIF` encoding (`@jsquash/avif`), and lossless `OxiPNG` optimization (`@jsquash/oxipng`) cached after first use for offline access.
- **Smart Compression, Watermarking & PDF Export:** Adaptive target-MB budgeting with smart downscaling, text/logo/diagonal-tiled watermarks, EXIF stripping, local **Images → PDF** export (`pdf-lib`), plus `.ICO`, Favicon/PWA ZIP packs, baseline `TIFF`, and 24-bit `BMP`.

### Video & Audio Studio
- **WebCodecs + FFmpeg Fallback:** Browser WebCodecs transcoding via `mediabunny` when compatible (including AAC audio support for `MP4`/`MOV` exports), with automatic fallback to multi-threaded `@ffmpeg/core-mt` or single-threaded `@ffmpeg/core`.
- **Dual-Handle Trim Timeline & Hotkeys:** Filmstrip timeline with keyboard-accessible In/Out handles, `Space` / `J` / `K` / `L` / `I` / `O` / `S` transport & split hotkeys, and audio track replacement.
- **Subtitles, Multi-Res & Audio Mastering:** `.SRT`/`.VTT` subtitle editing, multi-resolution ZIP exports (`1080p`, `720p`, `480p`), EBU R128 `-16 LUFS` loudness normalization, silence trimming, dynamic compression, and EQ presets.

### GIF Studio, Quality Lab, Smart Pipelines & Engine Diagnostics
- **GIF & Animation Sequencer:** Frame-by-frame timing, live loop/boomerang/reverse preview, 2-pass FFmpeg `palettegen` + `paletteuse` compilation, Animated WebP export, sprite sheets, and shareable URL recipes.
- **Quality Lab:** Side-by-side codec comparison with real-time SSIM/PSNR visual fidelity metrics and delta size readouts.
- **Smart Pipelines:** Executable multi-step recipes that chain resize, tonal grade, watermark, format transcoding, and ZIP packaging across batches.
- **Live Engine Diagnostics:** Browser capability telemetry, lazy WASM codec cache status, and filterable live FFmpeg/WebCodecs log console.

### Privacy & Storage Controls
- **Ephemeral Privacy Mode:** Process files strictly in volatile RAM without writing conversion history or project snapshots to disk.
- **Local History Cache:** Configurable `IndexedDB` history store (`250 MB` LRU cache) with one-click full storage purge.

---

## Supported Formats

| Media Type | Supported Inputs | Export Targets | Notes |
| --- | --- | --- | --- |
| **Images** | `PNG`, `JPG`/`JPEG`, `WEBP`, `AVIF`, `HEIC`/`HEIF`, `GIF`, `BMP`, `ICO`, `SVG` | `WEBP`, `PNG` (OxiPNG), `JPEG`, `AVIF` (Native/WASM), `ICO`, `TIFF`, `BMP`, `GIF`, `PDF`, PWA ZIP | `HEIC`, `AVIF`, and `OxiPNG` WASM codecs lazy-load on first use and cache offline; camera RAW (`CR2`, `NEF`, `ARW`, `DNG`, etc.) must be pre-converted. |
| **Video** | `MP4`, `MOV`, `MKV`, `WEBM`, `AVI`, `M4V`, `FLV`, `TS`, `OGV` | `MP4`, `WEBM`, `MOV`, `MKV`, `AVI`, `GIF`, Multi-Res ZIP | Uses WebCodecs when compatible (AAC-backed `MP4`/`MOV`, `WEBM`, `MKV`), otherwise falls back to FFmpeg WASM. Soft caution above `500 MB`; `~1.8 GB` WASM32 `MEMFS` memory guardrail. |
| **Audio** | `MP3`, `WAV`, `AAC`, `OGG`, `FLAC`, `M4A`, `OPUS`, `WMA` | `MP3`, `WAV`, `AAC`, `OGG`, `FLAC` | Supports `-16 LUFS` normalization, silence removal, dynamic compression, EQ, fades, and ID3 tags. |

---

## Quick Start

Stator requires **no backend services, databases, or API keys**.

### Prerequisites
- **Node.js** `18.x` or higher
- **npm**

### Run Locally

```bash
git clone https://github.com/AYYU945/Stator.git
cd Stator
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Starts the Vite development server on port `3000` with Cross-Origin Isolation headers. |
| `npm run build` | Copies self-hosted WASM cores into `public/wasm/` and builds the production bundle into `dist/`. |
| `npm run preview` | Serves the production `dist/` build locally with required `COOP`/`COEP` headers. |
| `npm run test` | Executes the Vitest unit test suite across presets, FFmpeg arg builders, encoders, and routing. |
| `npm run lint` | Runs strict TypeScript type-checking (`tsc --noEmit`). |
| `npm run copy-wasm` | Syncs `@ffmpeg/core` and `@ffmpeg/core-mt` binaries into `public/wasm/`. |
| `npm run clean` | Removes build artifacts (`dist/`). |

---

## Deployment & Cross-Origin Isolation

Multi-threaded FFmpeg WebAssembly (`@ffmpeg/core-mt`) relies on `SharedArrayBuffer`, which browsers only enable in Cross-Origin Isolated contexts (`window.crossOriginIsolated === true`).

Any static host serving `dist/` should send these HTTP response headers:

```http
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

Pre-configured hosting templates are included out of the box:
- **Vercel:** [`vercel.json`](./vercel.json) (COOP/COEP headers + SPA rewrites)
- **Cloudflare Pages / Netlify:** [`public/_headers`](./public/_headers) and [`public/_redirects`](./public/_redirects)

> **Automatic Fallback:** If a host or browser environment does not provide Cross-Origin Isolation, Stator automatically falls back to single-threaded WebAssembly (`@ffmpeg/core`) so conversions continue to work reliably.

---

## Architecture

### Technology Stack

| Layer | Technologies |
| --- | --- |
| **UI & State** | React 19, TypeScript, Vite, Tailwind CSS v4, Motion (`motion/react`), Lucide React |
| **Media Engines** | `mediabunny` (WebCodecs), `@ffmpeg/ffmpeg`, `@ffmpeg/core` & `@ffmpeg/core-mt` (`0.12.6`), `libheif-js`, `@jsquash/avif`, `@jsquash/oxipng`, `pdf-lib`, `exifr`, `OffscreenCanvas` Worker Pool |
| **Storage & Offline** | Browser `IndexedDB`, `localStorage`, Cache Storage (`stator-wasm-codecs-v1`), `JSZip`, Workbox (`vite-plugin-pwa`) |
| **Testing & Tooling** | Vitest, Playwright (Chromium, Firefox, WebKit), `tsc` |

### Project Structure

```text
Stator/
├── public/
│   ├── _headers                     # Cloudflare Pages / Netlify COOP & COEP headers
│   ├── _redirects                   # SPA fallback routing
│   ├── wasm/                        # Self-hosted @ffmpeg/core & @ffmpeg/core-mt assets
│   └── favicon.svg
├── scripts/
│   └── copy-wasm.mjs                # Copies FFmpeg WASM cores into public/wasm/
├── src/
│   ├── __tests__/                   # Vitest unit test suites
│   ├── components/
│   │   ├── layout/                  # Sidebar, TopBar
│   │   ├── studio/                  # StatorStudio, StudioInspector, CropOverlayCanvas, AudioWaveformBar, ExportCenterModal
│   │   ├── inspector/               # AdvancedPresetsModal, BeforeAfterSlider
│   │   ├── ui/                      # Accessible primitive controls
│   │   ├── HomeDashboard.tsx        # Dropzone, quick actions, staged queue
│   │   ├── ProjectsView.tsx         # Saved IndexedDB project workspaces
│   │   ├── GifStudioPanel.tsx       # Frame sequencer & animation compiler
│   │   ├── QualityLabView.tsx       # Codec & bitrate comparison lab
│   │   ├── SmartPipelinesView.tsx   # Multi-step recipe builder
│   │   ├── HistoryWorkspaceView.tsx # Local 250 MB LRU conversion history
│   │   ├── SettingsView.tsx         # Theme, density, privacy, and export defaults
│   │   ├── GuideWorkspaceView.tsx   # Help, engine diagnostics, and capabilities
│   │   ├── CommandPalette.tsx       # Cmd/Ctrl+K global launcher
│   │   ├── PrivacyPolicy.tsx        # Client-side privacy documentation (/privacy)
│   │   ├── TermsOfService.tsx       # Software Terms & License (/terms)
│   │   ├── CopyrightNotice.tsx      # Copyright & DMCA Notice (/dmca)
│   │   └── StatusFooter.tsx         # Release badge footer
│   ├── hooks/                       # Queue, project workspace, and undo/redo history hooks
│   ├── lib/                         # Links, motion tokens, presets, pipelines, theme & settings stores
│   ├── types/                       # TypeScript domain definitions
│   ├── utils/                       # FFmpeg manager, pixel encoders, IndexedDB stores, capability probes
│   ├── workers/                     # OffscreenCanvas background image worker
│   ├── App.tsx                      # Root shell & client-side legal routing
│   └── main.tsx
├── vercel.json                      # Vercel headers & SPA rewrites
├── vite.config.ts                   # Dev/preview headers, CSP, and PWA configuration
└── package.json
```

---

## Documentation & Community

- **Release Notes:** [`CHANGELOG.md`](./CHANGELOG.md)
- **Contributing Guide:** [`CONTRIBUTING.md`](./CONTRIBUTING.md)
- **Code of Conduct:** [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)
- **Security Policy:** [`SECURITY.md`](./SECURITY.md)
- **Bug Reports & Feature Requests:** [GitHub Issues](https://github.com/AYYU945/Stator/issues/new/choose)

---

## License & Attribution

- **Stator Codebase:** Licensed under the **[MIT License](./LICENSE)**.
- **Third-Party Codecs & Assets:** Self-hosted WebAssembly binaries and libraries retain their own open-source licenses (`@ffmpeg/core` & `@ffmpeg/core-mt` GPL-2.0-or-later, `libheif-js` LGPL-3.0, `mediabunny` MPL-2.0, `@jsquash/avif` & `@jsquash/oxipng` Apache-2.0/BSD-2-Clause/MIT, self-hosted `OFL-1.1` fonts). Full attributions, license texts, and static redistribution obligations are documented in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) and shipped in `dist/THIRD_PARTY_NOTICES.md`.
- **Maintainer:** [AYYU945](https://github.com/AYYU945) · [github.com/AYYU945/Stator](https://github.com/AYYU945/Stator)
