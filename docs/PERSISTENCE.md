# Persistence Layer Documentation

## Overview

The persistence layer stores and restores game state across the Electron desktop app and web browsers. The architecture separates **semantics** from **transport**:

- **One semantic gate** — `src/persistence/persistenceFacade.ts` validates every save against the canonical zod schema before writing, and every load before state re-enters the game. No backend performs its own semantic validation.
- **Two honest transports** — backends move bytes only:
  - **Electron**: IPC to the main process, which writes per-slot files atomically (temp file + rename).
  - **OPFS**: a Web Worker writing to the Origin Private File System in capable browsers. Writes are serialized but _not_ atomic — corruption is detected on load and surfaced honestly.
- **No silent fallback**: where neither backend is available, persistence is reported unavailable (`PersistenceUnavailableError`) instead of degrading to lossy storage.

## Save envelope

Every save is a versioned envelope:

- a format marker and exact envelope/save version,
- `savedAt` (Unix milliseconds),
- the canonical `state`.

**Wrong-version and legacy saves are rejected, not migrated.** Migration machinery was deliberately removed: semantic drift accumulates silently in migrated state, and an honest rejection beats a plausible-looking corrupted game. The version constant lives in `src/persistence/saveSchema.ts` — bumping it invalidates old saves by design.

## Slots

Strict slot discipline, enforced identically across backends:

- **Slot 0** — autosave-owned. Manual saves may not write it.
- **Slots 1–2** — manual saves.
- Any other slot number is rejected.

Slot metadata (week, studio name, cash, timestamp) is extracted during validation — not stored in a stale-prone sidecar — so corrupt occupied slots surface as corrupt rather than vanishing.

## Hardening

- 10MB envelope cap enforced at the facade for identical cross-backend behavior.
- Prototype-pollution keys (`__proto__` etc.) are scanned on the raw input _before_ zod transformation — scanning transformed output misses them.
- Electron additionally transport-validates bounded size, JSON parseability, and strict slot/path handling in the main process.
- Export/import flows through the same canonical validation as slots.

## Autosave

- Writes are coalesced: consecutive queued autosaves collapse to the newest state.
- An epoch identifies the game session; starting/loading a game invalidates every queued write so a stale autosave can never overwrite fresh state.
- Failures surface once per session (honest degraded indicator) — never one toast per week, never silently swallowed.

## Files

- `src/persistence/persistenceFacade.ts` — the semantic gate and unified API
- `src/persistence/saveSchema.ts` — canonical envelope schema and version
- `src/persistence/backends/` — `electronBackend.ts`, `opfsBackend.ts`, `saveWorker.ts`, selection logic
- `src/persistence/saveLoad.ts` — orchestration the store consumes
- `electron/main.cjs` — transport validation + atomic writes in the main process

## Testing

`src/test/persistence/` covers the schema gate, both backends, and `parityFixtures.test.ts` — the proof that identical inputs are accepted/rejected identically across backends. `bun run test:stress` includes the persistence lane.
