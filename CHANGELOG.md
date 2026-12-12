# Changelog

All notable changes to Stator will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.0] - 2026-12-12 — Stator 1.2 (Studio Polish, Batch Workflows & Redesigned Launch)

### Added
* **Direct Canvas Watermark Drag/Resize & Auto-Trim Whitespace:** Position and resize image/text watermarks directly on the Studio preview canvas, and automatically trim uniform surrounding whitespace before export.
* **Batch Contact Sheet & Live Filename Rename Rules:** Switch between the Batch Queue Table and visual Contact Sheet grid with live aggregate progress hairline, paused status badge, bulk format update confirmations, and real-time filename rename rule previews (`BatchRenamePanel`).
* **Universal Drag-and-Drop Across All Labs:** Added reusable `LabDropZone` with clear idle, valid drag-over, and unsupported-format rejection feedback across all 14 file-accepting tabs in Design Lab, Motion Lab, Audio Workshop, and PDF & Dev Lab.
* **Inline Validation, Autosave Feedback & Loading Skeletons:** Added horizontal shake + inline empty-name validation on TopBar and Projects renames, inline Target MB range clamp notices, transient `"Saved locally"` confirmation on Settings updates, hardware-probe skeletons in Settings, and double-click-guarded async spinners/checkmarks on Sprite Sheet, Icon Pack ZIP, and Frame Capture actions.
* **Single Source of Truth Version Constant:** Exported `STATOR_VERSION` in `src/lib/links.ts` to keep all in-app release references synced with `package.json`.

### Changed
* **Launch Page Redesign:** Cut landing copy by >50% into a focused headline, one-line value proposition, compact 4-chip icon proof strip, interactive 5-scene Studio Showcase Reel, 2×2 privacy pillar grid, scannable monospace format tags, collapsed-by-default FAQs, and animated mobile navigation drawer.
* **Anti-Slop Visual Unification:** Unified Soft Ivory (Light) and Graphite Black (Dark) surfaces across all Labs, streamlined top Studio chrome with the left Sidebar as primary navigation, and stripped gimmicky effects (boot splash, film grain, radial cursor glow, light sweeps, and uppercase micro-label clutter).
* **Fluid, Accessible Motion System:** Replaced blocking route/tab exits with fast `150ms–160ms` non-blocking transitions, migrated `AccordionPanel` to CSS Grid (`0fr → 1fr`) with `overflow-visible` after expand so focus rings are never clipped, added animated desktop Media Bin & Inspector panels, upgraded `PrecisionSlider` with drag value bubbles and discoverable reset indicators, replaced all remaining native Lab checkboxes/range inputs with `ToggleSwitch` and `PrecisionSlider`, and synced in-app `data-motion="reduced"` guards with OS `prefers-reduced-motion`.

### Fixed
* Hardened reliability, accessibility, keyboard navigation, and edge-case handling across Studio Inspector, Labs, worker pools, and batch conversion pipelines (`17 test suites / 130 tests` passing).

## [1.0.0] - 2026-11-21 — Stator 1.0 (Release Candidate)

### Added
* **Multi-Workspace Studio Architecture:** Unified persistent sidebar (`Sidebar`), contextual workspace header (`TopBar`), Home dashboard, Saved Projects (`IndexedDB`), Adaptive Studio (`StatorStudio`), GIF & Animation Studio, Quality Lab, Smart Pipelines, History & Cache, Settings, Engine Diagnostics, and Command Palette (`Cmd/Ctrl+K`).
* **Universal WASM Image Codecs & PDF Export:** Lazy-loaded, offline-cached WebAssembly codecs (`stator-wasm-codecs-v1`) for `HEIC`/`HEIF` decoding (`libheif-js`), universal `AVIF` encoding (`@jsquash/avif`), and lossless `OxiPNG` optimization (`@jsquash/oxipng`), plus adaptive target-MB budgeting with smart downscaling, pre-strip EXIF/GPS inspection (`exifr`), logo & diagonal-tiled watermarks, local Images-to-PDF export (`pdf-lib`), `.ICO`, Favicon/PWA ZIP packs, baseline `TIFF`, and 24-bit `BMP`.
* **WebCodecs + Multi-Threaded FFmpeg Engine:** Browser WebCodecs video transcoding via `mediabunny` with automatic fallback to self-hosted `@ffmpeg/core-mt@0.12.6` (`SharedArrayBuffer`) or single-threaded `@ffmpeg/core@0.12.6`, selectable engine override in Settings, dual-handle filmstrip trim timeline with keyboard shortcuts (`Space`, `J`/`K`/`L`, `I`/`O`, `S`, arrow stepping), split-at-playhead, multi-resolution ZIP export, `.SRT`/`.VTT` subtitles, EBU R128 `-16 LUFS` audio mastering, and 2-pass `palettegen` GIF / Animated WebP compilation.
* **Nested Folder Drop, Smart Pipelines & Quality Lab:** Recursive folder drag-and-drop with sanitized ZIP hierarchy preservation, executable multi-step Smart Pipelines, Quality Lab with real-time SSIM/PSNR fidelity benchmarking, and Live Engine Diagnostics with filterable FFmpeg/WebCodecs logs.
* **Privacy, Security & Licensing Compliance:** Ephemeral Privacy Mode (volatile RAM only), strict CSP headers (`font-src 'self' data:`), SVG sanitization for untrusted previews/watermarks/PDF rasterization, strict local image data-URL validation on project imports, and bundled `THIRD_PARTY_NOTICES.md` + copyleft license notices shipped in `dist/`.

### Fixed
* Enforced AAC audio encoding (`codec: 'aac'`) for `MP4`/`MOV` WebCodecs exports so browsers unable to encode AAC fall back cleanly to FFmpeg WASM instead of silently muxing Opus inside MP4.
* Persisted `preferredVideoEngine` (`auto` / `webcodecs` / `ffmpeg`) cleanly across reloads in `settingsStore`.
* Reordered audio mastering filter chains so `-16 LUFS` loudness normalization runs prior to silence trimming (`-50dB` threshold), preventing quiet recordings from being truncated into empty files.
* Enabled SVG rasterization inside local Images-to-PDF export after sanitizing untrusted markup.
* Prevented duplicate Workbox precaching of lazy `/assets/*.wasm` chunks and validated WebAssembly magic bytes before storing codec payloads in Cache Storage.
* Prevented edge clipping of `VideoTrimTimeline` trim handles, added accessible labels across Studio Inspector, Settings, and GIF Studio controls, and unblocked the AVIF Creator Recipe on browsers using universal WASM AVIF encoding.
