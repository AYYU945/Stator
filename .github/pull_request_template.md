## Summary

<!-- Describe what this PR changes and why. -->

## Affected Surfaces

- [ ] Web Studio (`src/`)
- [ ] Desktop Studio (`src-tauri/`)
- [ ] Agent Companion (`packages/stator-agent/`)
- [ ] Community Ecosystem (`community/`)
- [ ] CI / Docs / Config

## Verification Checklist

- [ ] `npm run lint` passed
- [ ] `npm run test` passed
- [ ] `npm run build` passed
- [ ] `GITHUB_PAGES=true npm run build` passed
- [ ] `npm run build -w packages/stator-agent` & `npm run test -w packages/stator-agent` passed (if applicable)
- [ ] `cargo test --manifest-path src-tauri/Cargo.toml` passed (if applicable)
- [ ] Zero new external network requests, telemetry, or wildcard `shell:` permissions
- [ ] Docs (`README.md`, `CHANGELOG.md`, `SECURITY.md`) updated if needed
