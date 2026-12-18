# `stator-agent`

100% local media engineering CLI (`stator`) and `stdio` MCP server (`stator-mcp`) companion for [Stator](../../README.md). Zero network egress, zero cloud APIs, zero telemetry.

## Build & Verify

```bash
npm install
npm run build -w packages/stator-agent
npm run test -w packages/stator-agent
node packages/stator-agent/dist/cli.js doctor --json
```

## Binaries

- `stator` (`dist/cli.js`): Scriptable CLI supporting `--json` output for shell agents and CI.
- `stator-mcp` (`dist/mcp.js`): Local `stdio` MCP server powered by `@modelcontextprotocol/sdk`.

## Tools (6)

| MCP Tool | CLI Command | Key Flags / Inputs |
| --- | --- | --- |
| `stator_visual_qa` | `stator visual-qa` | `--before`, `--after`, `--out`, `--max-changed 0.5`, `--min-psnr 32` |
| `stator_video_to_frames` | `stator video-to-frames` | `--video`, `--out`, `--delta 0.02`, `--max-frames 12`, `--sample-fps 4` |
| `stator_ship_web_assets` | `stator ship-web-assets` | `--input`, `--out`, `--mode all\|icons\|responsive` |
| `stator_extract_tokens` | `stator extract-tokens` | `--image`, `--count 6` |
| `stator_scrub_exif` | `stator scrub-exif` | `--target`, `--out`, `--in-place`, `--check-only` |
| `stator_desktop_handoff` | `stator handoff` | `--image`, `--workspace`, `--instruction`, `--mode studio\|markup\|bg-remover`, `--timeout 0` |

## Dependencies

Windows-safe prebuilt binaries only (`sharp`, `exifr`, `@modelcontextprotocol/sdk`, `zod`) — zero `node-gyp` / C++ compilation required. `stator_video_to_frames` uses local `ffmpeg` on `PATH` and emits clear install instructions if absent.

## Client Setup

See [`../../community/skills/stator/INSTALL.md`](../../community/skills/stator/INSTALL.md) for Antigravity, Claude Code, Codex, and shell-only CLI configuration snippets.

## License

MIT — see [`../../LICENSE`](../../LICENSE).
