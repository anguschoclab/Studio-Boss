# STUDIO BOSS

<div align="center">
  <h3>A Hollywood Studio Management Simulation</h3>
  <p>Build your empire. Control the narrative.</p>
</div>

---

**STUDIO BOSS** is a deterministic simulation game where you take the helm of a film and television studio. Navigate the entertainment industry, manage your project pipeline, handle finances, and compete against rival studios. It runs as a web app (browser, OPFS-persisted) and as a packaged desktop app (Electron).

## Features

- **Studio Management:** Choose your studio's archetype (Major, Mid-tier, Indie), start with initial capital, and build prestige.
- **Project Slate & Pipeline:** Greenlight and oversee film and TV projects through development, production, and release — including scripted series, unscripted formats, franchise exploitation, and talent-driven series development.
- **Financial Strategy:** Balance budget tiers, weekly operating costs, loans, and distribution deals. Track weekly revenue versus expenses over the studio's lifetime.
- **Dynamic Rivals:** Compete against procedurally generated rival studios making their own moves — and attract regulatory scrutiny if you dominate.
- **News Feed & Events:** Industry headlines spanning rival activity, market changes, talent, and awards.
- **Save & Load:** Versioned, schema-validated saves — atomic file writes in the Electron backend, OPFS in capable browsers — with explicit manual slots and a protected autosave slot.

## Requirements

- [Bun](https://bun.sh) 1.1+ (package management, scripts, tests)
- No environment variables or API keys are required — the game is fully self-contained and offline-capable.

## Getting started

```sh
git clone <repo-url>
cd Studio-Boss
bun install
bun run dev
```

The dev server binds `127.0.0.1:8081` (strict port). Open http://localhost:8081/ in a browser.

## Common commands

| Command                           | Purpose                                                        |
| --------------------------------- | -------------------------------------------------------------- |
| `bun run dev`                     | Vite dev server with HMR                                       |
| `bun run build`                   | Production web build to `dist/`                                |
| `bun run test`                    | Unit/integration test suite (vitest)                           |
| `bun run test:watch`              | Tests in watch mode                                            |
| `bun run typecheck`               | TypeScript check (app + node configs)                          |
| `bun run lint`                    | Oxlint fast lane + ESLint                                      |
| `bun run format` / `format:check` | Prettier write/check                                           |
| `bunx playwright test`            | E2E tests (auto-starts the dev server)                         |
| `bun run electron:dev`            | Desktop app in dev mode (Vite + Electron together)             |
| `bun run electron:package`        | Unsigned local desktop package into `release/`                 |
| `bun run electron:dist`           | Desktop distributables via electron-builder                    |
| `bun run smoke:electron`          | Packaged-app smoke test (CDP-driven, no Playwright dependency) |

## Project layout

- `src/engine/` — deterministic simulation core: types, systems, impact vocabulary, and the week coordinator. UI code consumes it only through the `src/engine/public.ts` facade.
- `src/store/` — zustand store: slices dispatch typed impacts through the reducer; all state writes flow through `applyImpacts`.
- `src/persistence/` — versioned save envelope, schema gate, and the Electron/OPFS backends.
- `src/components/`, `src/pages/` — UI. Design rules live in `docs/UI_UX_Design_Bible.md` and are enforced.
- `electron/` — main-process entry, preload bridge, and the `app://` protocol handler.
- `docs/` — design bibles, audit ledgers, deployment/persistence guides.

## Testing philosophy

The simulation is deterministic: the same seed and inputs produce bit-identical outcomes, and the test suite pins that property. Impact-volume, state-growth, and persistence-parity invariants are enforced by dedicated stress/contract tests. If you change gameplay tuning, expect RNG-stream divergence — several tests document how to recalibrate ceilings honestly rather than blanket-bumping them.

## Desktop (Electron)

`bun run electron:dev` starts Vite and Electron together with a live-reloading shell. Packaged builds load the app over a fixed `app://studio-boss/` protocol with strict host validation, path-traversal rejection, and SPA fallback only for extensionless client routes. Saves are transport-validated in the main process and schema-validated in the renderer before use. Signing/notarization for distribution is out of scope for local builds.
