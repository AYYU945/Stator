# Changelog

All notable changes to Stator will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
