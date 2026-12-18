---
name: stator
description: Use Stator's local MCP tools or CLI for visual regression QA, screen-recording keyframe extraction, web icon/responsive asset packing, OKLCH design token extraction, and pre-commit EXIF/GPS privacy scrubbing with zero network egress.
---

# Stator Agent Skill

Every `stator_*` tool runs strictly on local files with zero uploads, zero cloud APIs, and zero telemetry. Prefer `stator-mcp` tools directly when configured; otherwise fall back to `stator <command> --json`.

## When to Call Each Tool

### 1. `stator_visual_qa` (UI Visual Regression Gate)
Call automatically **after** any frontend, CSS, layout, or component change whenever before/after screenshots exist:
- Inputs: `beforePath`, `afterPath`, `outDir`, optional `maxChangedPct` (default `0.5`), `minPsnrDb` (default `32`).
- Read `pass`, `diffRegions`, and `heuristics` (`blankCanvas`, `edgeClipped`, `clippedEdges`).
- Inspect the generated `vision-diff-strip.png` (`Before | After | Heatmap`) instead of loading three separate full-resolution screenshots.
- If `pass` is `false` or `heuristics.blankCanvas` / `heuristics.edgeClipped` is `true`, fix the layout/rendering regression before finishing.

### 2. `stator_video_to_frames` (Screen Recording Keyframes)
Call whenever the user attaches or points to a `.mp4` or `.webm` bug recording or UI walkthrough:
- Inputs: `videoPath`, `outDir`, optional `deltaThreshold` (default `0.02`), `maxFrames` (default `12`), `sampleFps` (default `4`).
- Open the single labeled `keyframes-sheet.png` contact sheet (with `0.00s` timestamp badges) and read `keyframes.json` instead of guessing from raw frames.
- If `ffmpeg` is missing from `PATH`, relay the structured install hint returned by the tool.

### 3. `stator_ship_web_assets` (Icons, Responsive Ladder & LQIP)
Call when preparing production image assets, favicons, PWA icons, or hero banners:
- Inputs: `inputPath`, `outDir`, `mode` (`"icons"`, `"responsive"`, or `"all"`).
- Automatically strips EXIF/IPTC/XMP/GPS metadata, outputs `favicon.ico`, PWA PNGs (`16`, `32`, `180`, `192`, `512`), `WebP` + `AVIF` ladders (`480`, `960`, `1440`), and a compact base64 LQIP blur string.
- Paste the returned `headTags` and `pictureSnippet` verbatim into HTML/JSX and report byte savings from `telemetry`.

### 4. `stator_extract_tokens` (Design Tokens & WCAG Matrix)
Call when extracting a color system from a screenshot, brand reference, or mockup:
- Inputs: `imagePath`, optional `count` (default `6`).
- Use the returned `tailwindThemeCss` (`@theme` OKLCH variables) and check `wcagMatrix` (`aaNormal >= 4.5`, `aaaNormal >= 7.0`) before assigning foreground/background text pairs.

### 5. `stator_scrub_exif` (Pre-Commit Privacy Gate)
Call before committing user-provided images, docs screenshots, or release assets:
- Audit first with `checkOnly: true` in CI/pre-commit workflows; fail if `dirtyCount > 0`.
- Scrub with `inPlace: true` (atomic overwrite) or specify `outDir`, and confirm `verifiedCleanCount === scannedCount` (`afterTagCount === 0`).

### 6. `stator_desktop_handoff` (Human-in-the-Loop Desktop Bridge)
Call when a visual edit needs human judgment inside Stator Desktop Studio (Tauri v2):
- Inputs: `imagePath`, `workspaceDir`, `instruction`, optional `mode` (`"markup"`, `"bg-remover"`, `"studio"`), `timeoutSec` (default `0`).
- Writes `<workspaceDir>/.stator/handoff/pending.json` and returns instructions for opening it in Stator Desktop Studio. If `timeoutSec > 0`, polls until `result.json` arrives.

## CLI Fallback

When MCP is unavailable, invoke the identical commands with `--json`:

```bash
stator doctor --json
stator visual-qa --before a.png --after b.png --out .qa --json
stator video-to-frames --video bug.mp4 --out .frames --json
stator ship-web-assets --input hero.png --out public/assets --mode all --json
stator extract-tokens --image ref.png --count 6 --json
stator scrub-exif --target docs/images --check-only --json
stator handoff --image cutout.png --workspace . --instruction "Feather hair edges" --mode bg-remover --json
```
