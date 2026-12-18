<div align="center">

# Stator

**Local media studio. Zero uploads. Web, Desktop, and AI Agent Companion.**

Convert, compress, trim, color-grade, annotate, vectorize, master, inspect, and sign video, audio, images, animated GIFs, SVGs, and PDFs strictly on your own hardware.

[![Release](https://img.shields.io/badge/release-v2.1.1-18181B?style=flat-square)](https://github.com/AYYU945/Stator/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/AYYU945/Stator/ci.yml?branch=main&style=flat-square&label=CI&color=18181B)](https://github.com/AYYU945/Stator/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-18181B?style=flat-square)](./LICENSE)
[![Network Egress](https://img.shields.io/badge/network_egress-0_bytes-18181B?style=flat-square)](#security--zero-egress-architecture)
[![Tests](https://img.shields.io/badge/vitest-147_passing-18181B?style=flat-square)](#available-scripts)
[![Desktop](https://img.shields.io/badge/desktop-Tauri_v2-18181B?style=flat-square)](#2-desktop-studio-tauri-v2)
[![MCP](https://img.shields.io/badge/agent-stator--mcp_%2B_CLI-18181B?style=flat-square)](#3-ai-agent-companion-stator-mcp--cli)

[**Live Web Studio**](https://ayyu945.github.io/Stator/) · [**Desktop Downloads**](https://github.com/AYYU945/Stator/releases) · [**Agent MCP Setup**](./community/skills/stator/INSTALL.md) · [**Community Hub**](./community/) · [**Changelog**](./CHANGELOG.md) · [**Security**](./SECURITY.md)

</div>

---

## Overview

Stator is an open-source, local-first creative workstation and media engineering suite with **no backend server, no accounts, no telemetry, no remote CDNs, and zero paywalls**. It ships across three interchangeable surfaces from a single repository:

| Surface | Runtime | Best For |
| --- | --- | --- |
| **Web Studio (PWA)** | Browser (`WebCodecs` + local `WASM`) | Instant zero-install editing on any modern desktop or mobile browser, including offline PWA mode. |
| **Desktop Studio** | Native Rust shell (`Tauri v2`) | Dedicated 4-zone `100vh` Media Workstation (`src/desktop/`), zero-copy FFmpeg streaming (`Channel<T>`) with GPU probing and PID cancel, direct folder export, and zero-daemon **Agents Control Center**. |
| **Agent Companion** | Node CLI + `stdio` MCP (`stator-agent`) | Headless visual regression QA, video keyframe contact sheets, web asset packing, OKLCH token extraction, and EXIF scrubbing for Antigravity, Claude Code, and Codex. |

```mermaid
flowchart LR
  subgraph Web["Web Studio (PWA)"]
    W1["React 19 + Vite 8"]
    W2["WebCodecs + FFmpeg WASM"]
    W3["OffscreenCanvas Workers"]
  end

  subgraph Desktop["Desktop Studio (Tauri v2)"]
    D1["src-tauri/ Rust Shell"]
    D2["Native Multi-Core FFmpeg"]
    D3["Direct Folder Export"]
  end

  subgraph Agent["Agent Companion (Node)"]
    A1["stator CLI (--json)"]
    A2["stator-mcp (stdio MCP)"]
    A3["sharp + exifr + ffmpeg"]
  end

  A2 <-->|".stator/handoff/ pending.json / result.json"| D1
  Web -->|"runtimeAdapter.ts (zero-egress fallback)"| Desktop
  Web -->|"Agent Brief ZIP / QA JSON / @theme"| Agent
```

---

## Table of Contents

- [Core Principles](#core-principles)
- [Quick Start](#quick-start)
  - [1. Web Studio (PWA or Local Dev)](#1-web-studio-pwa-or-local-dev)
  - [2. Desktop Studio (Tauri v2)](#2-desktop-studio-tauri-v2)
  - [3. AI Agent Companion (`stator-mcp` & CLI)](#3-ai-agent-companion-stator-mcp--cli)
- [Workspaces & Tools](#workspaces--tools)
- [In-App Agent Handoffs](#in-app-agent-handoffs)
- [Supported Formats](#supported-formats)
- [Security & Zero-Egress Architecture](#security--zero-egress-architecture)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Deployment & Cross-Origin Isolation](#deployment--cross-origin-isolation)
- [Available Scripts](#available-scripts)
- [Project Structure](#project-structure)
- [Tech Stack](#tech-stack)
- [Troubleshooting & FAQ](#troubleshooting--faq)
- [Contributing & Governance](#contributing--governance)
- [License & Attribution](#license--attribution)

---

## Core Principles

| Pillar | Implementation |
| --- | --- |
| **Verifiable Zero Egress** | Web production builds enforce `connect-src 'self' blob:` and `object-src 'none'`. Desktop builds restrict IPC strictly to `ipc:` / `http://ipc.localhost` and local assets. Self-hosted fonts, icons, and WASM binaries ship locally. |
| **Single-Pass Pipelines** | Multi-step automation recipes compile into a single encode pass to prevent generational quality loss from chained re-encodes. |
| **6-Workspace Shared Media Tray** | Drop files, nested folders (preserving paths for ZIP exports), or paste from clipboard (`Cmd/Ctrl + V`) once; assets stay synced across Core Studio and every file-accepting Lab tab. |
| **Least-Privilege Native Bridge** | Tauri grants zero wildcard `shell:` permissions. Native FFmpeg execution and batch folder writes run through explicit, typed Rust commands with strict path-traversal guards and argument validation. |
| **Monochrome Luxe UI** | Soft Ivory (Light) and Graphite Black (Dark) workstation with `Plus Jakarta Sans Variable`, `JetBrains Mono Variable`, reduced-motion parity, keyboard-first navigation, and two-step destructive confirmations. |

---

## Quick Start

### 1. Web Studio (PWA or Local Dev)

**Option A — Hosted Offline PWA:** Open [**ayyu945.github.io/Stator**](https://ayyu945.github.io/Stator/) in any modern Chromium, Firefox, or WebKit browser and click **Install** (or **Add to Home Screen**) to cache the app shell, typography, and codecs offline.

**Option B — Run Locally from Source:**

Prerequisites: **Node.js 20+** (24 recommended), **npm 9+**, **Git**.

```bash
git clone https://github.com/AYYU945/Stator.git
cd Stator
npm install
npm run dev
```

`npm run dev` syncs self-hosted FFmpeg WASM cores into `public/wasm/` and serves Vite at `http://localhost:3000` with `COOP`/`COEP` headers enabled for multi-threaded WebAssembly.

For a local production build with strict CSP:

```bash
npm run build
npm run preview
```

---

### 2. Desktop Studio (Tauri v2)

**Option A — WinGet (Windows, pending catalog merge):**

> Submission to `microsoft/winget-pkgs` is prepared under [`packaging/winget/`](./packaging/winget/). Once merged:

```powershell
winget install AYYU945.Stator
```

**Option B — Prebuilt Native Installers:** Download installers for **macOS (ARM64 & x64)**, **Linux (`ubuntu-22.04`)**, and **Windows (x64)** from [GitHub Releases](https://github.com/AYYU945/Stator/releases). Every `v*` tag triggers [`.github/workflows/release-desktop.yml`](./.github/workflows/release-desktop.yml).

- **Windows SmartScreen Note:** Stator's `.exe` and `.msi` installers are built directly from public source code on GitHub Actions and are currently unsigned (no paid Authenticode certificate yet). Windows Defender SmartScreen shows `"Windows protected your PC / Unknown publisher"` as a false positive on new unsigned hashes. You can verify the published SHA-256 checksum on GitHub Releases (`Get-FileHash <file> -Algorithm SHA256`), then choose **More info -> Run anyway**.
- **macOS Gatekeeper:** Builds are unsigned; if macOS blocks launch, verify the checksum and run `xattr -cr /Applications/Stator.app`.
- **Linux:** For `.AppImage` run `chmod +x Stator_*.AppImage && ./Stator_*.AppImage`; for `.deb` run `sudo dpkg -i Stator_*_amd64.deb` (or `sudo apt install ./Stator_*_amd64.deb`).

**Option C — Build Desktop from Source:**

Prerequisites: **Node.js 20+**, **Rust stable (`cargo` / `rustc`)**, and OS Tauri prerequisites (MSVC Build Tools + WebView2 on Windows; Xcode CLI Tools on macOS; `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf` on Ubuntu/Debian). Optional: `ffmpeg` on `PATH` for native multi-core acceleration (falls back seamlessly to WASM when absent).

```bash
npm install
npm run desktop:dev     # Launch native window against local Vite server
npm run desktop:build   # Build dist/ + native OS installer bundles
```

Desktop-only features stay cleanly hidden in browser builds via [`src/lib/runtimeAdapter.ts`](./src/lib/runtimeAdapter.ts):
- **Direct Folder Export:** Writes batch outputs straight to a chosen directory via `write_batch_outputs` with zero ZIP overhead.
- **Native Multi-Core FFmpeg:** Routes single-file transcode jobs through `run_native_ffmpeg` (hidden console window on Windows via `CREATE_NO_WINDOW`) whenever native `ffmpeg` is available, with automatic WASM fallback.
- **Agent Handoff Return Bar:** Opens `.stator/handoff/pending.json` tasks in Desktop Studio and returns refined outputs + `result.json` straight to disk.

---

### 3. AI Agent Companion (`stator-mcp` & CLI)

Build the standalone workspace in [`packages/stator-agent/`](./packages/stator-agent):

```bash
npm install
npm run build -w packages/stator-agent
node packages/stator-agent/dist/cli.js doctor --json
```

| MCP Tool | CLI Command | Description |
| --- | --- | --- |
| `stator_visual_qa` | `stator visual-qa` | Before/after pixel diff, PSNR/MSE, clustered `diffRegions`, blank-canvas & edge-clipping heuristics, and labeled `vision-diff-strip.png`. |
| `stator_video_to_frames` | `stator video-to-frames` | Local `ffmpeg` frame sampling dropping static duplicates below `deltaThreshold` into a timestamped `keyframes-sheet.png` + `keyframes.json`. |
| `stator_ship_web_assets` | `stator ship-web-assets` | Strips metadata and writes `favicon.ico`, PWA PNGs (`16`-`512`), responsive `WebP`/`AVIF` ladders (`480`/`960`/`1440`), LQIP blur URI, and ready-to-paste HTML snippets. |
| `stator_extract_tokens` | `stator extract-tokens` | Dominant palette extraction (Hex, RGB, OKLCH), pairwise WCAG AA/AAA contrast matrix, and Tailwind v4 `@theme` CSS. |
| `stator_scrub_exif` | `stator scrub-exif` | Inspects and strips EXIF/IPTC/XMP/GPS metadata with verified `0` residual tags (`--check-only` for pre-commit CI). |
| `stator_desktop_handoff` | `stator handoff` | Writes `.stator/handoff/pending.json` for human refinement in Desktop Studio and optionally polls for `result.json`. |

Full setup snippets for **Antigravity** (`mcp_config.json`), **Claude Code** (`claude mcp add`), **Codex** (`~/.codex/config.toml`), and shell-only CLI usage live in [`community/skills/stator/INSTALL.md`](./community/skills/stator/INSTALL.md). See also [`packages/stator-agent/README.md`](./packages/stator-agent/README.md).

---

## Workspaces & Tools

### Core Studio
Universal darkroom transcoder, adaptive compressor, video/audio editor, and batch queue.
- **Smart Compression & Batch Queue:** Adaptive goals (`Smaller`, `Balanced`, `Highest`, `Target Size MB` with feasibility validation, `Custom`), toggleable **Queue Table** and **Batch Contact Sheet** views, drag-to-reorder queues, live savings counters, folder-preserving ZIP exports (plus direct **Save to Folder** on Desktop), and token-based batch filename renaming (`{name}`, `{format}`, `{width}x{height}`, `{index}`, `{date}`, `{quality}`, prefix/suffix, find & replace, case transforms).
- **Darkroom Image Stage:** Split-curtain `BeforeAfterSlider`, `CropOverlayCanvas`, rotation (`90deg` steps + custom angle), flips, auto-trim whitespace/black bars, draggable text/logo/tiled watermarks, pixel effects, smart/chroma background removal, blur/pixelate redaction, `.ICO`/PWA ZIP packs, `TIFF`, `BMP`, and lazy-cached `HEIC`/`AVIF`/`OxiPNG`.
- **Video & Audio Timeline:** Dual-handle filmstrip trim timeline, frame capture PNG, multi-resolution ladder ZIPs (`1080p`, `720p`, `480p`), clip merge, audio replacement, `-16 LUFS` EBU R128 loudness normalization, high-pass noise reduction, EQ presets, subtitle burn-in, and ID3 tagging.

### Design Lab (8 Tools)

| Tool | Capabilities |
| --- | --- |
| **BG Remover** | Edge-aware multi-seed Flood Fill + Sobel edge-barrier cutout with feathering, color-spill despill, adaptive tolerance, and Erase/Restore brush. |
| **Markup Studio** | Vector screenshot annotations (arrows, boxes, step badges, highlighters, callout labels, pixel redaction, zoom loupe), undo/redo, Retina export, and **Agent Brief ZIP** compiler. |
| **Color Grade** | Non-destructive grading with Fritsch-Carlson monotonic cubic spline RGB/Master Tone Curves, live 256-bin histogram, split toning, 6 film looks, and `.cube` 3D LUT import/export. |
| **Trace & QR** | Bitmap-to-SVG contour tracer (k-means quantization + RDP/Chaikin smoothing) and ISO/IEC 18004 styled QR generator (URL, Wi-Fi, vCard, logo knockout, SVG/PNG). |
| **Mockup Studio** | Device and window frames (`macOS`, browser chrome, phone bezels) with studio backdrops, shadows, padding, and Retina export. |
| **Collage Stitcher** | Grid, Bento, Horizontal Strip, and Vertical Strip layouts with drag-to-reorder slots, gap, corner radius, aspect ratio, and background controls. |
| **SVG Studio** | Client-side SVG optimizer/minifier, React JSX component generator, and `@1x`/`@2x`/`@3x` PNG/WebP ZIP rasterizer. |
| **Color Palette** | Dominant swatch extractor (Hex, RGB, HSL, OKLCH), WCAG AA/AAA contrast scoring, and one-click CSS / Tailwind v4 `@theme` + contrast JSON export. |

### Motion Lab (6 Workflows)

| Tool | Capabilities |
| --- | --- |
| **Clip Merger** | Multi-clip drag-to-reorder timeline with per-clip trimming, hard cuts or `xfade` crossfades, resolution normalization, and MP4/WebM export. |
| **SRT Editor** | Interactive `.SRT`/`.VTT` cue table synced to video playback with click-to-seek, global millisecond shift, split/merge/add, export, and FFmpeg hard-burn. |
| **Timed Captions** | Styled kinetic text overlays burned directly into Video, GIF, or Image outputs with font, stroke, box, and timing controls. |
| **Storyboard** | Automatic contact-sheet thumbnail grid generator with optional burned-in timecodes and PNG/JPEG export. |
| **PiP & Split-Screen** | Dual-video Picture-in-Picture and Side-by-Side / Stacked composer with live preview and audio mixing. |
| **Waveform MP4** | Audio-to-video audiogram generator rendering animated frequency bars or oscilloscopes over custom artwork. |

### Audio Workshop (3 Tools)

| Tool | Capabilities |
| --- | --- |
| **Voice Recorder** | Zero-upload microphone capture with live level meter, pause/resume, and WAV/MP3 export directly into the Shared Media Tray. |
| **EQ & Spectrogram** | Radix-2 FFT spectrogram, autocorrelation BPM detector, 10-band Parametric EQ (`32 Hz`-`16 kHz`), high-pass filter, compressor, and Silence Chapter Splitter ZIP export. |
| **Pitch & Loop** | Semitone pitch shifter, tempo scaling, seamless crossfade loop builder, and `.M4R` ringtone exporter. |

### PDF & Developer Lab (5 Tools)

| Tool | Capabilities |
| --- | --- |
| **PDF Toolkit** | Local PDF Merge, Split/Extract/Rotate, PDF-to-Images (`pdfjs-dist`), Sign & Watermark (freehand signature pad, stamps, tiled watermarks), and Images-to-PDF composer (`A4`, `Letter`, `Fit`). |
| **EXIF & Privacy** | Deep EXIF/IPTC/XMP/Camera/GPS inspector (`exifr`), verified 0-tag Privacy Scrubber, and pure client-side PNG `tEXt` injector with CRC-32 checksums. |
| **Image Diff** | Pixel-by-pixel regression QA checker (Heatmap, Split, Onion-Skin), `PSNR`, `MSE`, `Changed %`, `Max Delta`, clustered `diffRegions`, **Copy QA JSON**, and **Export Vision Diff Strip**. |
| **Dev Assets** | Base64 Data URI generator, compact LQIP blurred placeholder builder, and responsive `srcset` + `<picture>` HTML + ZIP bundler. |
| **Stream Analyzer** | FFmpeg container/codec/bitrate probe paired with broadcast EBU R128 Loudness (`LUFS`) and true-peak inspection. |

### GIF Studio, Quality Lab & Smart Pipelines
- **GIF & Animation Studio:** Drag-to-reorder Frame Maker, Video to Anim (`palettegen` + `paletteuse`), Frame Splitter, Optimizer, Sprite Sheet, Screen Recorder, Repair Tool, and shareable `#preset=` Creator Recipes.
- **Quality Lab:** Side-by-side codec benchmarking with animated `PSNR`/`SSIM` telemetry, pixel diff inspection, and winning preset handoff to Core Studio.
- **Smart Pipelines:** Drag-to-reorder single-pass automation builder with `.stator.json` import/export. Community recipes live in [`community/recipes/`](./community/recipes/).

---

## In-App Agent Handoffs

Three Web Studio tabs emit compact, high-signal artifacts directly for AI coding agents with zero network egress:

- **Markup Studio (`Bug-to-Patch Compiler`):** Attach optional defect notes per step badge, highlight box, or rectangle. Click **Copy Agent Brief** for structured Markdown + JSON, or **Download Brief ZIP** to bundle `annotated.png`, clamped **2x zoomed crop slices** (`crop-01.png ...`), `brief.json`, and `prompt.md`.
- **Image Diff (`Visual QA Export`):** Automatically clusters changed pixels into tight bounding boxes (`[{ x, y, w, h, changedPct }]`). Click **Copy QA JSON** or **Export Vision Diff Strip** for a single compact labeled `Before | After | Diff Heatmap` PNG sized cleanly for vision models.
- **Color Palette (`Agent Design Tokens`):** Click **Copy @theme + Contrast JSON** to export semantic OKLCH + Hex Tailwind v4 `@theme` variables paired with a pairwise WCAG AA/AAA contrast matrix.

---

## Supported Formats

| Category | Inputs | Export Targets | Engine Notes |
| --- | --- | --- | --- |
| **Images** | `PNG`, `JPEG`, `WEBP`, `AVIF`, `HEIC`/`HEIF`, `GIF`, `BMP`, `ICO`, `SVG` | `WEBP`, `PNG` (OxiPNG), `JPEG`, `AVIF`, `SVG`, `ICO`, `TIFF`, `BMP`, `GIF`, `APNG`, `PDF`, PWA ZIP | `HEIC`, `AVIF`, and `OxiPNG` WASM codecs lazy-load locally on first use and cache offline (`stator-wasm-codecs-v1`). |
| **Video** | `MP4`, `MOV`, `MKV`, `WEBM`, `AVI`, `M4V`, `FLV`, `TS`, `OGV` | `MP4`, `WEBM`, `MOV`, `MKV`, `AVI`, `GIF`, `APNG`, `WEBP`, `AVIF`, `MP3`, `WAV`, Multi-Res ZIP | Uses native multi-core FFmpeg on Desktop when available, hardware WebCodecs (`mediabunny`), or `@ffmpeg/core-mt` / `@ffmpeg/core` WASM fallback. |
| **Audio** | `MP3`, `WAV`, `AAC`, `OGG`, `FLAC`, `M4A`, `OPUS`, `WMA` | `MP3`, `WAV`, `AAC`, `OGG`, `FLAC`, `M4R`, Chapter ZIP | Web Audio `OfflineAudioContext` for 10-band EQ and FFT analysis; native or WASM FFmpeg for transcoding and EBU R128 loudness. |
| **Docs & Meta** | `PDF`, `SRT`, `VTT`, `.CUBE` (3D LUT) | `PDF`, `PNG`/`JPEG` ZIP, `SRT`, `VTT`, `.CUBE`, `JSON` | Processed strictly locally via `pdf-lib`, `pdfjs-dist`, and custom TypeScript engines. |

---

## Security & Zero-Egress Architecture

- **Web Studio CSP:** Production builds enforce `connect-src 'self' blob:` and `object-src 'none'`. All fonts (`@fontsource-variable/plus-jakarta-sans`, `@fontsource-variable/jetbrains-mono`), icons, and WASM binaries are self-hosted and cached via Workbox.
- **Ephemeral Privacy Mode (RAM-Only):** Run strictly in volatile memory without writing snapshots, project states, or history caches to `IndexedDB`. Standard mode keeps a bounded `250 MB` LRU cache with inline two-step purge.
- **Desktop Tauri v2 Isolation:** [`src-tauri/tauri.conf.json`](./src-tauri/tauri.conf.json) restricts CSP to `'self'`, `blob:`, `data:`, `ipc:`, `http://ipc.localhost`, and `asset:`/`http://asset.localhost`. [`src-tauri/capabilities/default.json`](./src-tauri/capabilities/default.json) grants zero wildcard `shell:` permissions.
- **Rust Input Hardening:** [`src-tauri/src/lib.rs`](./src-tauri/src/lib.rs) validates every export filename against traversal (`..`, path separators, NUL bytes), restricts FFmpeg extensions to alphanumeric characters, blocks network/stream protocols (`http://`, `https://`, `file:`, `pipe:`, `concat:`), invokes `ffmpeg` via direct argv arrays (`std::process::Command`, never a shell), and cleans up temp directories unconditionally.
- **Agent Companion (`stator-agent`):** Executes strictly on local files with zero network requests, zero cloud APIs, and zero telemetry.

See [`SECURITY.md`](./SECURITY.md) for vulnerability reporting and supported versions.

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

Multi-threaded FFmpeg WebAssembly (`@ffmpeg/core-mt`) uses `SharedArrayBuffer`, which requires Cross-Origin Isolation (`window.crossOriginIsolated === true`). On static hosts where you control response headers (Cloudflare Pages, Netlify, Vercel, Nginx), configure:

```http
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Embedder-Policy: require-corp
```

> **Automatic Fallback:** On hosts without Cross-Origin Isolation headers (including GitHub Pages `/Stator/`), Stator automatically uses single-threaded `@ffmpeg/core` and hardware WebCodecs with full feature parity.

To build specifically for a `/Stator/` subpath (matching [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml)):

```bash
# PowerShell
$env:GITHUB_PAGES="true"; npm run build; Remove-Item Env:GITHUB_PAGES

# Bash / macOS / Linux
GITHUB_PAGES=true npm run build
```

---

## Available Scripts

| Command | Scope | Description |
| --- | --- | --- |
| `npm run dev` | Web | Syncs WASM binaries into `public/wasm/` and starts Vite on port `3000` with `COOP`/`COEP`. |
| `npm run build` | Web | Syncs WASM binaries and compiles production bundle into `dist/` (plus `dist/404.html`). |
| `npm run preview` | Web | Serves `dist/` locally with Cross-Origin Isolation headers and production CSP. |
| `npm run lint` | Web | Strict TypeScript typecheck (`tsc --noEmit`). |
| `npm run test` | Web | Runs root Vitest suite (`19` files / `139` tests). |
| `npm run desktop:dev` | Desktop | Launches native Tauri v2 Desktop Studio against the local dev server. |
| `npm run desktop:build` | Desktop | Builds `dist/` and native OS installers via Tauri CLI. |
| `npm run build -w packages/stator-agent` | Agent | Compiles `stator` CLI and `stator-mcp` server to `packages/stator-agent/dist/`. |
| `npm run test -w packages/stator-agent` | Agent | Runs `stator-agent` Vitest integration suite (`8` tests including stdio MCP & ffmpeg). |
| `npm run copy-wasm` | Web | Copies `@ffmpeg/core`, `@ffmpeg/core-mt`, lazy codecs, and license notices to `public/`. |
| `npm run clean` | Web | Removes `dist/`. |

---

## Project Structure

```text
Stator/
├── .github/
│   ├── ISSUE_TEMPLATE/               # Bug report & feature request forms
│   ├── pull_request_template.md      # PR verification checklist
│   └── workflows/
│       ├── ci.yml                    # Web (lint/test/build/Pages), stator-agent & Rust desktop checks
│       ├── deploy-pages.yml          # GitHub Pages /Stator/ deployment
│       └── release-desktop.yml       # 4-target Tauri v2 release matrix (macOS arm64/x64, Linux, Windows)
├── community/
│   ├── luts/                         # CC0 .cube 3D LUTs (monochrome-darkroom.cube)
│   ├── recipes/                      # Shareable .stator.json Smart Pipeline recipes
│   └── skills/stator/                # Agent Skill (SKILL.md) & client setup guide (INSTALL.md)
├── packages/
│   └── stator-agent/                 # Local CLI (stator) & stdio MCP server (stator-mcp)
│       ├── src/                      # tools.ts, cli.ts, mcp.ts, agent.test.ts
│       ├── package.json
│       └── README.md
├── public/
│   ├── wasm/                         # Self-hosted FFmpeg ST/MT & lazy codec binaries
│   └── favicon.svg
├── scripts/
│   └── copy-wasm.mjs                 # Syncs WASM binaries and third-party license notices
├── src/
│   ├── __tests__/                    # Root Vitest suites (19 files / 139 tests)
│   ├── components/                   # Core Studio, 4 Labs, GIF Studio, Quality Lab, Pipelines, Settings, Guide
│   ├── hooks/                        # Conversion queue, project workspace & undo/redo hooks
│   ├── lib/                          # runtimeAdapter (Tauri bridge), motion, presets, pipelines, theme & settings
│   ├── types/                        # TypeScript domain contracts
│   ├── utils/                        # Media, audio, vector, PDF, QA, markup, palette & codec engines
│   └── workers/                      # OffscreenCanvas background image workers
├── src-tauri/                        # Tauri v2 Rust shell
│   ├── capabilities/default.json     # Least-privilege permissions (zero wildcard shell)
│   ├── icons/                        # Generated native .ico, .icns & PNG icons
│   ├── src/                          # main.rs & lib.rs (typed commands + Rust unit tests)
│   ├── Cargo.toml
│   └── tauri.conf.json               # Strict zero-egress desktop CSP & bundle config
├── .gitattributes                    # Keeps public/wasm/** clean across Windows/POSIX
├── vite.config.ts                    # COOP/COEP headers, strict CSP, Workbox PWA & 404 fallback
└── package.json                      # Root workspace config (v2.1.1)
```

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Web UI, Motion & State** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Motion (`motion/react`), Lucide React |
| **Desktop Shell** | Tauri v2 (`2.13`), Rust (2021 edition), `tauri-plugin-dialog`, `tauri-plugin-fs` |
| **Agent Companion** | Node.js 20+, `@modelcontextprotocol/sdk`, `sharp`, `exifr`, `zod` |
| **Video & Audio Engines** | `mediabunny` (WebCodecs), `@ffmpeg/ffmpeg`, `@ffmpeg/core` & `@ffmpeg/core-mt`, native `ffmpeg` (Desktop/CLI), Web Audio `OfflineAudioContext` |
| **Image, Vector & Docs** | `OffscreenCanvas` worker pool, `libheif-js`, `@jsquash/avif`, `@jsquash/oxipng`, `.cube` 3D LUT engine, SVG contour tracer, `pdf-lib`, `pdfjs-dist`, `qrcode`, `JSZip` |
| **Testing & Delivery** | Vitest (`147` tests total), Cargo unit tests, Playwright, Workbox (`vite-plugin-pwa`), GitHub Actions |

---

## Troubleshooting & FAQ

**Why does FFmpeg fall back to single-threaded WASM on GitHub Pages?**
GitHub Pages does not send `COOP`/`COEP` headers, so browsers disable `SharedArrayBuffer`. Stator detects this automatically and runs single-threaded `@ffmpeg/core` plus hardware WebCodecs. For full multi-core performance, use the **Desktop Studio** or host behind headers enabling Cross-Origin Isolation.

**`stator video-to-frames` says `ffmpeg` is missing.**
Install `ffmpeg` locally on your `PATH`:
- **Windows:** `scoop install ffmpeg` or `winget install Gyan.FFmpeg`
- **macOS:** `brew install ffmpeg`
- **Ubuntu/Debian:** `sudo apt install ffmpeg`

Run `stator doctor --json` to verify Node, `sharp` codecs (`webp`/`avif`), `exifr`, and `ffmpeg`.

**Does Stator require any API key or cloud account?**
No. Every workflow across Web Studio, Desktop Studio, and `stator-agent` runs 100% locally.

**What is the maximum file size in Web Studio?**
Browser 32-bit WebAssembly memory (`MEMFS`) has a `2 GB` ceiling. Stator warns above `500 MB` and blocks files above `1.8 GB` in WASM mode. Use Desktop Studio with native `ffmpeg` for larger local media.

---

## Contributing & Governance

Contributions of code, bug reports, Smart Pipeline recipes, Agent Skills, and CC0 `.cube` LUTs are welcome.

- **Community Ecosystem:** [`community/README.md`](./community/README.md)
- **Contributing Guide:** [`CONTRIBUTING.md`](./CONTRIBUTING.md)
- **Code of Conduct:** [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md)
- **Security Policy:** [`SECURITY.md`](./SECURITY.md)
- **Release Notes:** [`CHANGELOG.md`](./CHANGELOG.md)
- **Issues & Feature Requests:** [GitHub Issues](https://github.com/AYYU945/Stator/issues/new/choose)

---

## License & Attribution

- **Stator Codebase:** Licensed under the **[MIT License](./LICENSE)**.
- **Third-Party Codecs & Libraries:** Self-hosted WebAssembly binaries and bundled libraries retain their respective licenses (`@ffmpeg/core` & `@ffmpeg/core-mt` GPL-2.0-or-later, `libheif-js` LGPL-3.0, `mediabunny` MPL-2.0, `@jsquash/avif` & `@jsquash/oxipng` Apache-2.0 / BSD-2-Clause / MIT, `pdfjs-dist` Apache-2.0, `pdf-lib` & `qrcode` MIT, self-hosted `OFL-1.1` fonts). Full notices live in [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) and ship inside `dist/THIRD_PARTY_NOTICES.md`.
- **Maintainer:** [AYYU945](https://github.com/AYYU945) · [github.com/AYYU945/Stator](https://github.com/AYYU945/Stator)
