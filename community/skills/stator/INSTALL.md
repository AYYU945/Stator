# Installing `stator-mcp` & the `stator` CLI

Run `stator-agent` 100% locally after cloning and building this repository:

```bash
npm install
npm --workspace packages/stator-agent run build
node packages/stator-agent/dist/cli.js doctor --json
```

Replace `<STATOR_REPO>` below with the absolute path to your local clone (for example, `C:/Users/you/Stator` on Windows or `/Users/you/Stator` on macOS/Linux).

---

## Antigravity App (`mcp_config.json`)

Add `stator` to your Antigravity MCP configuration (`~/.gemini/config/mcp_config.json`, or `%USERPROFILE%\.gemini\config\mcp_config.json` on Windows):

```json
{
  "mcpServers": {
    "stator": {
      "command": "node",
      "args": ["<STATOR_REPO>/packages/stator-agent/dist/mcp.js"]
    }
  }
}
```

Optionally copy or symlink `community/skills/stator` into your Antigravity skills folder so the agent knows when to call each tool automatically.

---

## Claude Code (`~/.claude.json` / `claude mcp add`)

```bash
claude mcp add stator -- node <STATOR_REPO>/packages/stator-agent/dist/mcp.js
```

Or add `mcpServers.stator` inside `~/.claude.json`. To install the skill globally for Claude Code:

```bash
cp -r community/skills/stator ~/.claude/skills/stator
```

---

## OpenAI Codex (`~/.codex/config.toml` / `codex mcp add`)

```bash
codex mcp add stator -- node <STATOR_REPO>/packages/stator-agent/dist/mcp.js
```

Or add manually to `~/.codex/config.toml`:

```toml
[mcp_servers.stator]
command = "node"
args = ["<STATOR_REPO>/packages/stator-agent/dist/mcp.js"]
```

---

## Shell-Only CLI Usage

You can run the CLI directly via `node` or link it globally inside `packages/stator-agent`:

```bash
# Optional global link
cd packages/stator-agent && npm link

# Health check (Node, sharp codecs, exifr, ffmpeg)
stator doctor --json

# Visual regression QA gate
stator visual-qa --before baseline.png --after candidate.png --out .qa --max-changed 0.5 --min-psnr 32 --json

# Screen recording -> changed keyframes contact sheet
stator video-to-frames --video recording.mp4 --out .frames --delta 0.02 --max-frames 12 --sample-fps 4 --json

# Generate favicon.ico, PWA icons, WebP/AVIF responsive ladder, LQIP, and HTML snippets
stator ship-web-assets --input hero.png --out ./public/hero --mode all --json

# Extract OKLCH Tailwind v4 @theme tokens + WCAG contrast matrix
stator extract-tokens --image mockup.png --count 6 --json

# Pre-commit EXIF/IPTC/XMP/GPS audit and scrub
stator scrub-exif --target ./docs/assets --check-only --json
stator scrub-exif --target ./docs/assets --in-place --json
```

`stator` and `stator-mcp` never contact external servers, cloud APIs, or telemetry endpoints.
