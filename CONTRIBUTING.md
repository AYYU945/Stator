# Contributing to Stator

Thank you for helping improve Stator. Everything in Stator is open source under the MIT License, with zero proprietary tiers, zero cloud dependencies, and zero feature gating.

---

## Development Setup

### Web Studio (PWA)

```bash
git clone https://github.com/AYYU945/Stator.git
cd Stator
npm install
npm run dev
```

Starts Vite on `http://localhost:3000` with `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` enabled for multi-threaded WebAssembly (`SharedArrayBuffer`).

### Agent Companion (`packages/stator-agent`)

```bash
npm run build -w packages/stator-agent
npm run test -w packages/stator-agent
node packages/stator-agent/dist/cli.js doctor --json
```

### Desktop Studio (`src-tauri`)

Requires Rust stable (`cargo`/`rustc`) and OS Tauri prerequisites (MSVC Build Tools + WebView2 on Windows; Xcode CLI Tools on macOS; `libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf` on Ubuntu/Debian).

```bash
npm run desktop:dev
cargo test --manifest-path src-tauri/Cargo.toml
```

---

## Architecture & Quality Rules

* **100% Local Only:** Never introduce server-side media uploads, remote CDNs, third-party analytics, tracking pixels, telemetry, or API key requirements across Web, Desktop, or `stator-agent`.
* **Strict Browser vs. Node Isolation:** Never import Node-only modules (`fs`, `path`, `child_process`, `sharp`, `@modelcontextprotocol/sdk`) inside `src/`. Keep Tauri calls gated behind `isDesktopRuntime()` in `src/lib/runtimeAdapter.ts`.
* **Least-Privilege Rust:** Never add wildcard `shell:` capabilities to `src-tauri/capabilities/default.json`. Run external tools like `ffmpeg` only via explicit typed Rust commands using direct argv arrays with strict path and argument validation.
* **Windows-Safe Dependencies:** Avoid packages inside `packages/stator-agent` that require `node-gyp` / native C++ compilation on Windows. Prefer prebuilt binaries (`sharp`) or pure TypeScript/WASM.
* **Memory Hygiene:** Unlink temporary virtual files (`ffmpeg.deleteFile`) and native temp directories unconditionally, and revoke unused `ObjectURL` handles.
* **UI System:** Match Soft Ivory (Light) / Graphite Black (Dark) tokens, `Plus Jakarta Sans Variable`, `JetBrains Mono Variable`, and Lucide icons. Avoid purple gradients, emoji icons, and em dashes in UI copy.

---

## Contributing to `community/`

* **Smart Pipeline Recipes (`community/recipes/`):** Export valid `.stator.json` matching `SmartPipelineRecipe` in `src/types/pipeline.ts` and add a row to `community/recipes/README.md`.
* **3D LUTs (`community/luts/`):** Submit only original or CC0/MIT-licensed `.cube` files with `LUT_3D_SIZE` between `2` and `65`.
* **Agent Skills (`community/skills/`):** Include valid YAML frontmatter in `SKILL.md` and keep tool instructions local-only.

---

## Pull Request Checklist

Before opening a pull request, verify:

- [ ] `npm run lint` passes with zero TypeScript errors.
- [ ] `npm run test` passes (all root Vitest suites).
- [ ] `npm run build` and `GITHUB_PAGES=true npm run build` both succeed.
- [ ] `npm run build -w packages/stator-agent` and `npm run test -w packages/stator-agent` pass (if touching `packages/stator-agent`).
- [ ] `cargo test --manifest-path src-tauri/Cargo.toml` passes (if touching `src-tauri/`).
- [ ] New dependencies use MIT-compatible permissive licenses.
- [ ] Docs (`README.md`, `CHANGELOG.md`, `SECURITY.md`) are updated if behavior, formats, or security boundaries changed.
