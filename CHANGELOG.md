# Changelog

All notable changes to Stator will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [2.2.6] - 2026-12-26 - Windows In-App Updater & WebView2 Cache Invalidation Fix

### Fixed
* **Service Worker Disabled on Desktop:** Switched `vite-plugin-pwa` to `injectRegister: false` and added `syncServiceWorkerForRuntime()` so Web Studio continues registering its PWA service worker in production while Tauri Desktop never registers one and actively unregisters any existing service worker registrations and stale Workbox/PWA caches without touching user data.
* **Automatic WebView2 Cache Invalidation on Upgrade:** Added a Windows-only `.last_launched_version` check in `src-tauri/src/lib.rs` during `setup` that clears only WebView2's volatile asset caches (`Cache`, `Code Cache`, `GPUCache`, `Service Worker`) on version change while preserving `Local Storage`, `IndexedDB`, `presets.json`, and `agent-policy.json`.
* **Consistent Windows NSIS Updater Configuration:** Set `bundle.publisher` to `"AYYU945"`, locked `bundle.windows.nsis.installMode` to `"currentUser"`, set `plugins.updater.windows.installMode` to `"passive"`, and pinned `latest.json`'s `windows-x86_64` updater entry to the NSIS `-setup.exe` artifact in `.github/workflows/release-desktop.yml`.
* **Clean Pre-Update Teardown:** Cancels active FFmpeg child processes and flushes shared config writes before starting `downloadAndInstall()`, disables the **Install & Restart** button during install with clear status text (`Downloading update...` -> `Launching installer...`), and skips redundant `relaunch()` on Windows where NSIS handles exit and restart.

## [2.2.5] - 2026-12-26 - Target Size, Trim/Crop, Clipboard/Taskbar & Custom Agent Controls

### Added
* **Target File Size Mode:** Added `Target Size` mode in the Desktop Inspector (`8 MB`, `10 MB`, `25 MB`, plus custom MB). Video mode probes real duration via `ffprobe`, subtracts audio bitrate and a 5% container margin with a safe bitrate floor, updates live FFmpeg flags, and supports an optional 2-Pass encode. Image mode (`webp`, `avif`, `jpg`) runs a bounded 6-iteration binary search to land cleanly under the target byte budget with atomic replacement.
* **In-Stage Video Trim & Aspect Crop:** Added a lightweight trim bar below video stages with draggable `In` / `Out` handles, tabular `HH:MM:SS.ms` readouts, `,` / `.` frame stepping, and a Lossless Fast Cut (`-c copy`) toggle (automatically disabled when crop/scale/target-size filters are active). Added a toggleable sharp-cornered crop frame inside `MediaStage` supporting `Free`, `16:9`, `9:16`, `1:1`, and `4:5` presets, corner handles, live pixel readout, and reset.
* **Copy Output File (`Ctrl+Shift+C`) & Native Taskbar Progress:** Added cross-platform `copy_file_to_clipboard` Tauri command (`powershell.exe` STA + `STATOR_CLIP_PATH` env on Windows, `osascript` `on run argv` on macOS, `wl-copy` / `xclip` URI-list on Linux) wired across queue rows, context menu, History rows, and Command Palette. Added throttled `set_taskbar_progress` via Tauri v2 `WebviewWindow::set_progress_bar`.
* **Smart Batch Concurrency:** Upgraded the Desktop queue runner to run `1` to `4` parallel CPU/image workers (default `2`, persisted locally) while serializing GPU-encoded video jobs (`nvenc`, `qsv`, `amf`, `videotoolbox`) through a single hardware encoder slot and showing active worker count in the Status Bar.
* **Shared Local Bridge (`presets.json` & `agent-policy.json`):** Both Desktop and `packages/stator-agent` now read/write the OS-standard config dir (`STATOR_CONFIG_DIR` override) with zero daemon so custom presets and guardrails take effect on the next MCP tool call.
* **5 New MCP Tools in `stator-agent`:** Added `stator_probe_media`, `stator_trim_crop`, `stator_contact_sheet`, `stator_list_presets`, and `stator_run_preset` with policy guardrail enforcement and `bytesBefore`, `bytesAfter`, and `policyBlocked` activity logging.
* **Agents Control Center Upgrades:** Added custom MCP client profiles (with OpenCode, Cursor, and Windsurf starters and dotted JSON key-path merge previews), `Guardrails` (per-tool toggles for all 11 tools, canonicalized allowed workspace roots, global EXIF/no-overwrite/max-MB defaults), `Playground` (dry-run command preview and prompt copy), and `Inspect in Stage` Split Compare handoff from `Activity`.

## [2.2.1] - 2026-12-20 - Updater Modal Polish & Safe Release Notes Renderer

### Added
* **Safe Release Notes Renderer (`ReleaseNotesView.tsx`):** Pure-React Markdown parser rendering `##`/`###` headings, bullet lists, `**bold**`, inline `` `code` `` chips, and clickable label-only `https://` links without `dangerouslySetInnerHTML`, external dependencies, or raw URL wrapping. Non-`https:` links render safely as plain text.
* **Validated External Link Handler (`open_external_url`):** Least-privilege Tauri command restricting external browser opens strictly to valid `https://` URLs.
* **Automated Release Highlights:** `.github/workflows/release-desktop.yml` now extracts the matching version section from `CHANGELOG.md` and places **What's Changed** above the fold ahead of **Install & Unsigned Build Notes**.

### Fixed
* **Modal Backdrop Bleed & Contrast:** Strengthened Software Updates modal scrim and blur in Dark and Light modes so the checkerboard transparency stage does not bleed behind dialog text.
* **Actionable Updater Error UX:** Displays a clear inline error banner with a working **Open Release Page** button (and a one-time manual upgrade note on minisign key mismatch errors for older `v2.1.1` builds).
* **Launch Overlay Reveal Timing:** Waits for `showDesktopWindow()` (or the fallback reveal timer) plus one `requestAnimationFrame` before starting the SVG stroke-draw and `780ms` auto-dismiss timer so cold WebView2 launches do not burn the boot animation while hidden.

## [2.2.0] - 2026-12-20 - Desktop Workstation Overhaul

### Added
* **Motion System & Launch Sequence:** Added `LaunchOverlay.tsx`, `motionTokens.ts`, shared `layoutId` indicators, `AnimatePresence` transitions, and reduced-motion skipping.
* **Interactive Media Stage & Presets:** Added `MediaStage.tsx` (split compare, Fit/100%/zoom-pan, checkerboard, metadata strip with pure-Rust lossless `scrub_exif_file`), 6 built-in presets, custom preset persistence, expandable live FFmpeg Command Inspector, queue reorder/search/actions, persisted History table, resizable splitters, and full keyboard shortcuts.

### Fixed
* Enabled Tauri `protocol-asset` with dynamic `asset_protocol_scope()` grants, added Windows frameless window shadow and 2.5s reveal fallback, added macOS/Linux FFmpeg lookup fallbacks, and fixed stale closures, cancel-vs-fail races, modal `Escape` handling, and unhandled IPC promises.

## [2.1.1] - 2026-12-18 - Manual Signed In-App Desktop Updater

### Added
* **Signed In-App Updates (`tauri-plugin-updater` + `tauri-plugin-process`):** Added `tauri-plugin-updater = "2.14.1"` and `tauri-plugin-process = "2.4.0"` with `updater:default` and `process:allow-restart` permissions, `bundle.createUpdaterArtifacts: true`, and the public minisign key configured in `src-tauri/tauri.conf.json`.
* **Manual-Only Updater UI:** Added lazy-imported `checkForDesktopUpdate()` and `installDesktopUpdate(onProgress)` helpers in `src/lib/runtimeAdapter.ts` (strictly zero background network calls on startup) plus a **Check for Updates** button in the Desktop Workstation titlebar and `Ctrl+K` Command Palette with status, release notes, download progress bar, and **Install & Restart**.
* **Signed Updater Artifacts in CI:** Passed `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` secrets into `.github/workflows/release-desktop.yml` with `includeUpdaterJson: true`.

### Changed
* Synced version `2.1.1` across root `package.json`, `packages/stator-agent/package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.

## [2.1.0] - 2026-12-18 - Native Desktop Workstation, Zero-Copy FFmpeg Streaming & Agents Control Center

### Added
* **Dedicated 4-Zone Desktop Workstation (`src/desktop/`):** Replaced the wrapped webpage shell on Desktop with a locked `100vh` Monochrome Luxe workstation (integrated `36px` custom titlebar with tabs/controls, `44px` mode rail for `Library` / `Edit` / `QA & Diff` / `Agents` / `History`, resizable left explorer, pan/zoom center canvas with hold-`Space` peek, `280px` inspector with scrubbable controls, collapsible `Queue`/`Console` bottom drawer, and `24px` status bar). Lazily loaded strictly in desktop runtimes (`isDesktopRuntime()`) or localhost-only `?statorDesktopPreview=1`, leaving Web Studio unchanged.
* **Tauri v2 Native Plugins & Custom Chrome (`src-tauri/`):** Registered `tauri-plugin-single-instance`, `tauri-plugin-window-state` (excluding `VISIBLE` and `DECORATIONS` flags), `tauri-plugin-clipboard-manager`, `tauri-plugin-opener`, and `notify = "8"`. Configured hidden-until-first-paint window reveal, `decorations(false)` on Windows/Linux, and `TitleBarStyle::Overlay` on macOS.
* **Zero-Copy FFmpeg Streaming & GPU Probing:** Extended `get_desktop_diagnostics` to probe hardware encoders (`h264_nvenc`, `h264_qsv`, `h264_amf`, `h264_videotoolbox`) and added `run_native_ffmpeg_path` (`Channel<FfmpegProgressEvent>` with `-progress pipe:1 -nostats` and managed PID map) plus cross-platform `cancel_ffmpeg_job`, `read_local_directory` (with fast EXIF header peek), and `reveal_in_folder`.
* **Zero-Daemon Agents Control Center:** Added best-effort file telemetry (`packages/stator-agent/src/telemetry.ts`) writing PID session heartbeats and bounded `events.jsonl` logs under OS `Stator/agent/` with zero daemons or ports. Added `get_agent_activity`, debounced `notify` `start_agent_watcher`, `detect_mcp_clients`, and `connect_mcp_client` (safe JSON/TOML merge with diff preview and timestamped `.bak` backups) for **Antigravity**, **Claude Code**, and **OpenAI Codex**.

### Changed
* Synced version `2.1.0` across root `package.json`, `packages/stator-agent/package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`.
* Updated `community/skills/stator/INSTALL.md` with `~/.gemini/config/mcp_config.json`, `~/.claude.json`, and `~/.codex/config.toml` setup instructions.

## [2.0.0] - 2026-12-18 - Desktop Studio (Tauri v2), Native FFmpeg & Release Matrix

### Added
* **Tauri v2 Native Desktop Studio (`src-tauri/`):** Scaffolded a least-privilege Rust shell (`tauri 2.13.1`, `tauri-plugin-dialog`, `tauri-plugin-fs`) with strict zero-egress CSP (`ipc:` / `http://ipc.localhost` / `asset:` only), generated native icons (`.ico`, `.icns`, PNGs, Store logos) from `public/favicon.svg`, and Rust unit tests (`#[cfg(test)]`).
* **Typed Native Rust Commands:** Added `get_desktop_diagnostics`, `write_batch_outputs` (traversal-hardened direct folder export), `run_native_ffmpeg` (direct argv `std::process::Command` with Windows `CREATE_NO_WINDOW`, protocol blocking, and unconditional temp cleanup), `read_agent_handoff`, and `complete_agent_handoff`.
* **Runtime Adapter & Desktop UX:** Added `src/lib/runtimeAdapter.ts` (`isDesktopRuntime()`-gated) wiring direct folder export in `useConversionQueue.ts`, native multi-core FFmpeg acceleration with WASM fallback in `ffmpegManager.ts`, Desktop Runtime diagnostics in `SettingsView.tsx` and `GuideWorkspaceView.tsx`, and the **Open Handoff** / **Return to Agent** banner in `StatorStudio.tsx`.
* **6th Agent Tool (`stator_desktop_handoff` / `stator handoff`):** Writes `.stator/handoff/pending.json` and optionally polls for `result.json` across both CLI and `stdio` MCP server.
* **Cross-Platform CI & Release Matrix:** Added `rust-desktop-check` to `.github/workflows/ci.yml` and created `.github/workflows/release-desktop.yml` building installers for macOS (`arm64` & `x64`), Linux (`ubuntu-22.04`), and Windows (`x64`) on `v*` tags.

### Fixed
* Scoped all five `#[tauri::command]` functions inside `mod commands` in `src-tauri/src/lib.rs` to eliminate Tauri macro re-export collisions (`E0255`).
* Matched `calculateReductionBadge().badge` typing in `ffmpegManager.ts` native acceleration path and added unit tests in `src/__tests__/runtimeAdapter.test.ts` (`19` root test files / `139` tests; `8` `stator-agent` tests).

## [1.4.0] - 2026-12-18 - In-App Agent Handoffs, `stator-agent` Workspace & Community Ecosystem

### Added
* **In-App Agent Handoffs (Zero-Network Web Studio):**
  * **Markup Studio:** Optional per-annotation defect notes, clamped 2x zoom crop regions, **Copy Agent Brief** (Markdown + JSON), and **Download Brief ZIP** (`annotated.png`, `crop-01.png ...`, `brief.json`, `prompt.md`).
  * **Image Diff:** Coarse-grid BFS connected diff-region bounding boxes (`diffRegions`), **Copy QA JSON**, and **Export Vision Diff Strip** (`Before | After | Diff Heatmap`).
  * **Color Palette:** **Copy @theme + Contrast JSON** emitting OKLCH + Hex Tailwind v4 `@theme` variables alongside a pairwise WCAG AA/AAA contrast matrix.
* **Local `packages/stator-agent` Workspace:** Added npm workspace shipping `stator` CLI (`--json`) and `stator-mcp` (`stdio` MCP server via `@modelcontextprotocol/sdk`), using Windows-safe prebuilt `sharp` + `exifr` + local `ffmpeg`: `stator_visual_qa`, `stator_video_to_frames`, `stator_ship_web_assets`, `stator_extract_tokens`, `stator_scrub_exif`, and `stator doctor`.
* **Community Ecosystem (`community/`):** Added `community/skills/stator/{SKILL.md,INSTALL.md}`, starter Smart Pipeline recipes (`github-readme-demo.stator.json`, `web-hero-avif-pack.stator.json`), and CC0 `monochrome-darkroom.cube` 3D LUT.
* **Repository Hygiene:** Added root `.gitattributes` (`public/wasm/** -text`) to stop Windows LF/CRLF churn in `public/wasm/`.

## [1.3.0] - 2026-12-15 - GitHub Pages Subpath Routing & CI

### Added
* Added `import.meta.env.BASE_URL` asset resolution (`resolvePublicAsset`) and `dist/404.html` SPA fallback for `/Stator/` GitHub Pages deployments.
* Added `.github/workflows/deploy-pages.yml` and expanded CI verification for both root and `/Stator/` subpath builds.

## [1.2.0] - 2026-12-12 - Stator 1.2 (Studio Polish, Batch Workflows & Redesigned Launch)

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

## [1.0.0] - 2026-11-21 - Stator 1.0 (Release Candidate)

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
