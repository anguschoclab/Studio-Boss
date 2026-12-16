# Deployment Guide

## Overview

Studio Boss ships as a static web build and as a packaged Electron desktop app. The game is fully self-contained: **no environment variables, API keys, or backend services are required** for any build target.

## Prerequisites

- Bun 1.1+
- For desktop packaging: macOS or Windows host with Electron build dependencies (electron-builder handles packaging; no signing identity is configured for local builds)

## Web build

```bash
bun install
bun run build
```

Output lands in `dist/`. The app is a pure static SPA:

- Assets are content-hashed; `index.html` carries a strict CSP meta tag.
- Fonts are self-hosted through the asset pipeline — no external font origin is needed, and the CSP permits none.
- Saves use OPFS in capable browsers; where OPFS is unavailable the game reports persistence unavailable rather than silently falling back to lossy storage.

### Static hosting

The `dist/` folder can be deployed to any static host (S3/CloudFront, Netlify, Vercel, GitHub Pages). Requirements:

- SPA fallback: rewrite unknown paths to `/index.html` (TanStack Router uses real pathnames).
- No server-side anything is needed.

## Desktop builds

```bash
# Unsigned local directory package (fast; good for smoke testing)
bun run electron:package

# Distributable artifacts (.dmg etc.) via electron-builder
bun run electron:dist
```

Output lands in `release/`. Notes:

- The packaged app loads over the fixed `app://studio-boss/` protocol — no remote content.
- Saves write through the Electron IPC backend with temp-file-then-rename atomicity.
- Local builds are unsigned. Distribution signing/notarization requires a real Apple Developer identity and is intentionally out of scope for the repository default.

### Verifying a packaged build

```bash
bun run smoke:electron
```

Boots the packaged app over CDP and checks shell render, asset serving, save/load IPC roundtrip, navigation denial, and protocol security behavior.

## CI

`.github/workflows/ci.yml` runs audit (high severity), typecheck, typos, lint, unit tests, build, and e2e on pull requests and pushes to `main`. See the workflow file for the exact gate list.

## Verifying before release

```bash
bun run typecheck
bun run lint
bun run test
bun run test:stress   # determinism, save/reload, growth invariants, persistence parity
bun run build
```
