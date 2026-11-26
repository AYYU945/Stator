# Third-Party Notices & Open-Source Licenses

Stator (`https://github.com/AYYU945/Stator`) is an open-source, 100% client-side media conversion workspace. **Stator's own source code** is released under the **MIT License** (`./LICENSE`).

All runtime dependencies, self-hosted fonts, and WebAssembly binaries are bundled or self-hosted for zero-egress offline privacy. Because several precompiled WebAssembly codec binaries carry copyleft obligations (`GPL-2.0-or-later`, `LGPL-3.0`, `MPL-2.0`), this document records verified package versions, actual linked codecs, upstream source locations, and binary redistribution obligations. A copy of this file and full license texts are shipped directly in `dist/` (`/THIRD_PARTY_NOTICES.md` and `/wasm/codecs/*_LICENSE.txt`).

---

## 1. WebAssembly Media Engines & Codecs

### FFmpeg WebAssembly (`@ffmpeg/core@0.12.6` & `@ffmpeg/core-mt@0.12.6`)
- **Upstream Project:** https://ffmpeg.org · https://github.com/ffmpegwasm/ffmpeg.wasm-core
- **Effective Binary License:** **GPL-2.0-or-later** (precompiled upstream binaries are built with `--enable-gpl`)
- **npm Wrapper License (`@ffmpeg/ffmpeg@0.12.10`, `@ffmpeg/util@0.12.1`):** MIT License
- **Verified Linked Libraries (inspected from bundled binary configure flags):**
  - `libx264` — **GPL-2.0-or-later** (H.264 / AVC encoder)
  - `libx265` — **GPL-2.0-or-later** (HEVC encoder)
  - `libvpx` — **BSD-3-Clause** (VP8 / VP9 WebM codec)
  - `libmp3lame` — **LGPL-2.0-or-later** (MP3 audio encoder)
  - `libopus` — **BSD-3-Clause** (Opus audio codec)
  - `libvorbis` / `libogg` / `libtheora` — **BSD-3-Clause** (Ogg / Vorbis / Theora)
  - `libwebp` — **BSD-3-Clause** (WebP / Animated WebP)
  - `libfreetype` — **FTL / GPL-2.0-or-later**
  - `libfribidi` — **LGPL-2.1-or-later**
  - `libass` — **ISC**
  - `libzimg` — **WTFPL**
  - `zlib` — **Zlib License**
- **Self-Hosted Asset Locations:**
  - `/wasm/core-mt/ffmpeg-core.wasm` (multi-threaded `SharedArrayBuffer` build)
  - `/wasm/core-st/ffmpeg-core.wasm` (single-threaded fallback build)
- **Redistribution & Source Availability:**
  - Stator loads these binaries as separate, unmodified WebAssembly assets via dynamic `fetch()` / Web Worker instantiation; Stator's own JavaScript/TypeScript source code remains under the MIT License.
  - Anyone redistributing compiled `dist/` builds containing `ffmpeg-core.wasm` must preserve this notice and provide corresponding source access for the exact `@ffmpeg/core@0.12.6` build (`https://github.com/ffmpegwasm/ffmpeg.wasm-core/tree/v0.12.6`). Note that GPL-2.0+ compliance for commercial or closed-source forks that redistribute `ffmpeg-core.wasm` requires honoring GPL-2.0+ corresponding-source obligations (or substituting an LGPL-only FFmpeg WASM build without `--enable-gpl` / `libx264` / `libx265`).

### `libheif-js` (`1.23.5`) — HEIC / HEIF Decoder WASM
- **Upstream Project:** https://github.com/catdad-experiments/libheif-js · https://github.com/strukturag/libheif
- **Effective Binary License:** **LGPL-3.0-only / LGPL-3.0-or-later** (Emscripten build without `x265`)
- **Verified Linked Libraries (confirmed in `node_modules/libheif-js/libheif-wasm/LICENSE`):**
  - `libheif` — **LGPL-3.0**
  - `libde265` — **LGPL-3.0** (HEVC/H.265 software decoder)
  - `dav1d` — **BSD-2-Clause** (AV1 decoder)
- **Self-Hosted Asset Locations:**
  - `/wasm/codecs/libheif.wasm` (lazy-loaded on demand on first HEIC/HEIF file)
  - Full bundled license text: `/wasm/codecs/LIBHEIF_LICENSE.txt`
- **Redistribution & LGPL-3.0 Compliance:**
  - Loaded dynamically at runtime as a standalone `/wasm/codecs/libheif.wasm` binary (not statically merged into application JS), permitting end users and self-hosters to replace `libheif.wasm` with a relinked or modified compatible build directly in `public/wasm/codecs/` or `dist/wasm/codecs/`.
  - Upstream source and build recipe: `https://github.com/catdad-experiments/libheif-js` (version `1.23.5`).

### `mediabunny` (`1.66.1`) — WebCodecs Demuxer / Muxer Engine
- **Upstream Project:** https://github.com/Vanilagy/mediabunny
- **License:** **Mozilla Public License 2.0 (`MPL-2.0`)**
- **Bundled License Text:** `/wasm/codecs/MEDIABUNNY_LICENSE.txt`
- **Redistribution & MPL-2.0 Compliance:**
  - Pure TypeScript library with zero runtime dependencies. Stator uses `mediabunny` unmodified as an npm dependency. Under MPL-2.0 (weak file-level copyleft), unmodified use in an MIT-licensed larger work is permitted provided the MPL-2.0 notice is preserved and users are informed where to obtain `mediabunny`'s source code (`https://github.com/Vanilagy/mediabunny`). If any `mediabunny` source files are ever modified, those modified files must be made available under MPL-2.0.

### `@jsquash/avif` (`2.1.1`) — Universal WASM AVIF Encoder
- **Upstream Project:** https://github.com/jamsinclair/jSquash · https://aomedia.googlesource.com/aom/
- **License:** **Apache-2.0** (jSquash wrapper) + **BSD-2-Clause & Alliance for Open Media Patent License 1.0** (`libaom`)
- **Self-Hosted Asset Locations:**
  - `/wasm/codecs/avif_enc.wasm` (lazy-loaded on demand when browser lacks native AVIF Canvas encoding)
  - Bundled Apache-2.0 license text: `/wasm/codecs/JSQUASH_APACHE_2_LICENSE.txt`

### `@jsquash/oxipng` (`2.3.0`) — Lossless PNG Optimizer WASM
- **Upstream Project:** https://github.com/jamsinclair/jSquash · https://github.com/shssoichiro/oxipng
- **License:** **Apache-2.0** (jSquash wrapper) + **MIT License** (`oxipng` Rust core)
- **Self-Hosted Asset Location:** `/wasm/codecs/squoosh_oxipng_bg.wasm` (lazy-loaded on demand during PNG optimization)

---

## 2. Self-Hosted Fonts

- **`@fontsource-variable/plus-jakarta-sans` (`^5.3.0`)** — **SIL Open Font License 1.1 (`OFL-1.1`)**
- **`@fontsource-variable/jetbrains-mono` (`^5.3.0`)** — **SIL Open Font License 1.1 (`OFL-1.1`)**

---

## 3. Application, Export & Tooling Dependencies

- **`react` & `react-dom` (`19.0.1`)** — MIT License
- **`motion` (`^12.23.24`)** — MIT License
- **`lucide-react` (`^0.546.0`)** — ISC License
- **`jszip` (`^3.10.2`)** — Dual-licensed **MIT OR GPL-3.0-or-later** (*Stator elects the MIT License*)
- **`pdf-lib` (`^1.17.1`)** — MIT License (local Images-to-PDF export)
- **`exifr` (`^7.1.3`)** — MIT License (local EXIF / IPTC / XMP / GPS inspection)
- **`@tailwindcss/vite` & `tailwindcss` (`^4.3.3`)** — MIT License
- **`vite` (`^8.3.0`), `@vitejs/plugin-react` (`^6.1.1`), `vite-plugin-pwa` (`^2.0.0`)** — MIT License
- **`vitest` (`^5.1.0`)** — MIT License
- **`playwright` (`^1.65.1`, devDependency)** — Apache-2.0 License
- **`typescript` (`^7.0.2`, devDependency)** — Apache-2.0 License

---

## 4. Redistribution Checklist for Static Hosts & Forks

1. **Preserve License Notices:** Keep `LICENSE`, `THIRD_PARTY_NOTICES.md`, and `/wasm/codecs/*_LICENSE.txt` accessible in any hosted `dist/` deployment or redistributed archive.
2. **Preserve Dynamic WASM Boundary:** Keep `libheif.wasm` and `ffmpeg-core.wasm` as replaceable static files in `/wasm/` rather than statically embedding them into minified application bundles.
3. **GPL-2.0+ Source Offer (`ffmpeg-core.wasm`):** Ensure downstream users can access the matching `@ffmpeg/core@0.12.6` source repository (`https://github.com/ffmpegwasm/ffmpeg.wasm-core/tree/v0.12.6`) whenever hosting or distributing `dist/wasm/core-mt/` or `dist/wasm/core-st/`.
