# Security Policy

## Local-First Security Architecture

Stator processes all media strictly on the user's machine across all three runtimes:

* **Zero Server Processing:** Media files are never uploaded to remote servers, cloud APIs, or third-party analytics endpoints.
* **No Embedded Secrets:** The codebase contains zero private credentials, OAuth secrets, or API keys.
* **Web Studio CSP & Isolation:** Production builds enforce `connect-src 'self' blob:` and `object-src 'none'`. Cross-origin isolated deployments send `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` to isolate `SharedArrayBuffer` memory.
* **Desktop Studio (Tauri v2) Least Privilege:**
  * `src-tauri/tauri.conf.json` restricts CSP to `'self'`, `blob:`, `data:`, `ipc:`, `http://ipc.localhost`, and `asset:`/`http://asset.localhost` with zero remote origins.
  * `src-tauri/capabilities/default.json` grants zero wildcard `shell:` permissions.
  * Typed Rust commands in `src-tauri/src/lib.rs` reject path traversal (`..`, path separators, NUL bytes), restrict extensions to alphanumeric characters, block stream/network FFmpeg protocols (`http://`, `https://`, `ftp://`, `file:`, `pipe:`, `concat:`, `subfile:`), execute `ffmpeg` via direct argv arrays (`std::process::Command`), and remove temp directories unconditionally.
* **Agent Companion (`stator-agent`):** Executes strictly on local filesystem paths via `sharp`, `exifr`, and local `ffmpeg` (`spawnSync` argv arrays, never a shell) with zero network egress or telemetry.
* **Metadata Hygiene:** Image pipelines strip EXIF/IPTC/XMP/GPS metadata by default and verify `0` residual tags in `stator_scrub_exif`.

---

## Supported Versions

| Version | Supported | Notes |
| --- | --- | --- |
| `2.x` | Yes | Current release line (Web Studio + Desktop Studio + `stator-agent`) |
| `1.4.x` | Security fixes only | Web Studio + `stator-agent` |
| `< 1.4.0` | No | Please upgrade to `2.x` |

---

## Reporting a Vulnerability

If you discover a security issue (XSS, unsafe SVG/HTML handling, path traversal, FFmpeg argument injection, dependency vulnerability, or WebAssembly/IPC isolation bypass), **do not open a public GitHub issue**.

Report it privately to the maintainer (**[AYYU945](https://github.com/AYYU945)**) via:

* **GitHub Security Advisories:** [Report a vulnerability](https://github.com/AYYU945/Stator/security/advisories) on `AYYU945/Stator`.

Please include:
1. A clear description of the vulnerability and potential impact.
2. Minimal reproduction steps or sample payload (without sensitive personal files).
3. Affected surface (`Web`, `Desktop`, or `stator-agent`), OS, and version.

Expect an initial acknowledgment within 72 hours and a coordinated fix/disclosure timeline once verified.
