# Studio Boss — Consolidation Verdict

**Authoritative close-out record for the multi-phase consolidation (Phases 1–12).**
Written 2026-12-16. Supersedes the historical root `CONSOLIDATION-VERDICT.md`
(rounds 1–5 of the earlier PR-consolidation program), which was removed from the
root after extraction — every still-valid unresolved item it contained is tracked
here or in `docs/BUG-AUDIT.md`. Git history preserves all predecessor documents.

- **Backup branch (pre-consolidation):** `backup/pre-consolidation-8f32f735`
  tip `8f32f7354e88f212c4eebf17fe049bf53a2da9a4`
- **Consolidation head at verdict time:** `e25b7b82954bd710602f0dec86c1e8fc59cefba3`
  plus the uncommitted Phase 12 final batch (see below — commit SHA recorded in
  the final checkpoint addendum)
- **Remote state:** no push, no force-push, no branch deletion, no settings
  mutation has been performed. Local `main` is intentionally ahead of origin.

---

## 1. Phase-by-phase verdicts

### Phase 6 — engine/store architecture (`4e2be507` … `4f48984f`)

**Verdict: complete.** Typed-impact architecture enforced end to end.

- `SYSTEM_TICK` eliminated; impact vocabulary adjudicated (dead reserved types
  removed with their handlers — grep-verified zero repo-wide hits).
- Arbitrary deep-path `INDUSTRY_UPDATE` eliminated — typed impacts cover every
  concern; registry lambdas extracted into typed handler modules.
- Bag impacts and entity fan-out amplification eliminated: singular talent
  updates per tick went from 2,088 to 5; store write paths consolidated onto
  shared constructors in `src/engine/core/impacts.ts` and the reducer-style
  `applyImpacts`; zero `as StateImpact` casts remain in slices.
- `MODAL_TRIGGERED` replaced with canonical decision events.
- `src/engine/public.ts` facade is the only UI-facing engine surface,
  enforced by eslint `no-restricted-imports` zones and a non-vacuous boundary
  test; the architecture ratchet baseline is zeroed.

### Phase 7 — lifecycle, retention, performance, parity (`0d1acb19`)

**Verdict: complete, with one regression discovered and fixed in Phase 12 (see §3).**

- `PactLifecycleSystem` owns pact expiry in the weekly pass; the legacy divergent
  lifecycle was deleted. Real bug found and fixed: dead talents' pacts charged
  the studio forever.
- Retention policy enforced once per week through `WeekCoordinator`: marketing
  memory windows, TV-recommendation expiry, week-summary count cap + age-tiered
  compaction. Week-60 state size at commit time: 16.21MB → 5.86MB.
- Performance: steady-state tick cost flattened to ~33.5ms uniform (biweekly and
  quad-weekly spikes eliminated via batch impacts — agent-relationship evolution,
  `tickTalentMinds`, TV-recommendation creation).
- Simulation parity proven bit-identical (`stress_simulation_parity`); lifecycle
  double-application in the sim path fixed.
- Biography generation time-sliced deterministically (was 37ms of a 47ms tick).

### Phase 8 — persistence redesign (`334a5bc8`)

**Verdict: complete.**

- Single schema gate (`persistenceFacade`): versioned save envelope; wrong-version
  and legacy saves are rejected, not migrated. `src/engine/migrations/` deleted.
- Two honest backends — Electron IPC and OPFS worker — are transport only;
  semantic validation happens once in the facade. Duplicated validation removed.
- Slot ownership enforced (slot 0 autosave-only), atomic writes, honest failure
  surfacing (autosave-degraded flag, once per session), 10MB cap consistent
  across backends, export/import wired with canonical validation.
- Parity fixtures prove identical acceptance/rejection across backends.

### Phase 9 — Electron productization (`05e4cf03`)

**Verdict: complete.**

- `app://` protocol registered on the correct `persist:studio-boss` partition
  (root-caused the silent failure), SPA fallback ordering fixed, path traversal
  and foreign hosts rejected.
- asar/unpack packaging corrected (`net.fetch(file://)` cannot read inside asar);
  runtime dependency classification cleaned (Vite bundles app code).
- Raw-CDP smoke harness (`scripts/smoke-electron.mjs` / `smoke-electron-dev.mjs`)
  — dev smoke 4/4, packaged smoke 10/10. Playwright's Electron launcher was
  incompatible with this stack; the harness deliberately avoids it.

### Phase 10 — TV recommendations end-to-end (`772a1908`)

**Verdict: complete.**

- Canonical TV taxonomy reconciled across types/formats/generation/biography;
  `TV_FAMILY_TO_PROJECT_GENRE` mapping added (not every family is a project genre).
- Acceptance loop: pure validation module is the single source for UI disabled
  states and the store action; atomic impact batch (`fundsDeducted`,
  `projectCreated`, per-contract `contractAdded`, `tvRecommendationAccepted`,
  `newsAdded`); series draft created through canonical `buildProjectAndContracts`
  with honest role overrides.
- `TVOpportunitiesTab` surfaced in the talent profile; news visibility follows
  the established appendNewsEvents-alongside-impact pattern.

### Phase 11 — UI remediation (`d2f27d65`)

**Verdict: complete.**

- Dev bypass (`autoStart`/`devAutoInit`/"BYPASS PROTOCOL") gated behind
  `import.meta.env.DEV` — proven statically eliminated from production bundles
  (zero occurrences in `dist/`; the gate compiles to `!1` with an empty effect).
- Fabricated chrome removed: fake "VERIFIED SNAPSHOT", surveillance theatre,
  "Connection Stable" in a local game, mislabeled metrics (cash labeled as cash;
  antitrust badge aligned to the real regulatory composite — the design bible
  itself carried the wrong claim and was corrected).
- Legibility enforced per the design bible: global italic heading rule removed,
  ~500 italic class tokens stripped, 347 excessive tracking values capped at
  0.15em, glow effects removed from data screens.
- Fonts self-hosted (`@fontsource-variable/montserrat`/`inter`); Google Fonts
  hosts removed from CSP. Duplicate theme providers consolidated.

### Phase 12 — documentation, process, CI gates (this document's phase)

**Verdict: complete** — commits `7c41f0e7`, `78eb75fd`, `e25b7b82` plus the
final batch (§3).

- README/DEPLOYMENT/CONTRIBUTING/PERSISTENCE rewritten to reality; every
  documented command verified against package.json. The false `GEMINI_API_KEY`
  requirement removed — **zero Gemini usage exists anywhere in the codebase**;
  the game is fully self-contained and offline-capable.
- `docs/BUG-AUDIT.md` statuses updated only with measured evidence (10 items
  resolved across Phases 6–12); `.Jules` diaries and `.gemini` (an RTF file!)
  removed; root verdict artifact superseded by this document.
- Repo-wide format landed as a standalone commit (108-file pre-existing drift —
  semantic neutrality proven: whitespace-stripped token comparison plus the full
  suite). `format:check` now exits 0 and gates CI.
- CI extended: format gate, split lint lanes (Oxlint fast + ESLint
  compatibility), Electron `node --check` syntax gate, actionlint (verified
  docker tag), explicit parallel stress lane.

---

## 2. Final verification matrix — measured evidence

| Gate                                       | Evidence                                                                                                                                                                                                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bun run typecheck`                        | **0 errors**                                                                                                                                                                                                                                                 |
| `bun run lint:ox` (Oxlint fast lane)       | **exit 0** (unused-import error found in `saveLoad.ts` and fixed during the matrix)                                                                                                                                                                          |
| `bun run lint:eslint` (compatibility lane) | **exit 0**                                                                                                                                                                                                                                                   |
| `bun run format:check`                     | **exit 0** (drift eliminated; CI-gated)                                                                                                                                                                                                                      |
| `bun run test` (full unit suite)           | **297/297 files, 2,144/2,144 tests** — plus 1 regression pin added in the final batch (§3)                                                                                                                                                                   |
| `bun run test:stress`                      | determinism 52-week bit-identical **green**, save/reload checkpoints green, state-growth invariants 5/5, simulation parity green — with the §3 fix in place                                                                                                  |
| Benchmarks                                 | weekAdvance bench rebuilt (was silently broken — pre-entities fixture) and passing; authoritative steady-state evidence in `.consolidation-evidence/benchmarks/week-performance-final.json`. Bench coverage remains thin overall — **standing debt BUG-010** |
| `bun run build` + bundle inspection        | green; zero `autoStart`/`devAutoInit`-auto-invocation/`BYPASS` in production assets; CSP `font-src 'self' data:` — no external font hosts                                                                                                                    |
| `bunx playwright test` (e2e)               | **4/4 green** on a fresh dev server. Note: one false failure was traced to HMR-stale module instances in a long-lived dev server — CI always uses fresh servers and is unaffected                                                                            |
| Web smoke screenshots                      | dashboard, pipeline, talent hub, trades, finance visually verified — honest labels throughout                                                                                                                                                                |
| Persistence matrix                         | parity fixtures 9/9 across OPFS/Electron-IPC semantics; packaged-app save/load roundtrip verified in smoke                                                                                                                                                   |
| Electron dev smoke                         | **4/4 green** (`smoke:electron:dev`)                                                                                                                                                                                                                         |
| Electron packaged smoke                    | **10/10 green** on the final codebase — protocol security (foreign host/traversal rejected), window boot, persistence roundtrip                                                                                                                              |
| `bun audit --audit-level=high`             | **zero high/critical**. 4 moderate advisories remain, all in dev/build tooling chains (electron-builder/eslint/semver/minimax ReDoS class) — no production runtime exposure; documented disposition, not silently ignored                                    |
| `typos`                                    | clean (one typo in a Phase 8 comment found by the matrix and fixed)                                                                                                                                                                                          |
| `actionlint`                               | clean — including the extended workflow                                                                                                                                                                                                                      |
| `node --check electron/*.cjs`              | clean                                                                                                                                                                                                                                                        |
| Dependency usage scan                      | infra suite green (2/2); `@testing-library/user-event` confirmed genuinely used                                                                                                                                                                              |
| Secret scan                                | regex scan of tracked source: no hardcoded secrets. Consolidation range (40 commits): no new secrets introduced. `.env` (untracked) holds the stale Gemini key — see BUG-001                                                                                 |

---

## 3. Regression found and fixed during the final matrix

**TV-recommendation volume regression.** The final performance measurement
(week-30 state 9.24MB vs Phase 7's week-60 5.86MB) exposed that every
quad-weekly generation pass minted up to 3 fresh recommendations per eligible
talent regardless of outstanding ones. Measured equilibrium: ~10,300 concurrent
recs (5.41MB of state). Root cause archaeology: Phase 7's size measurement
predated that phase's own tier-inversion correction, so the expanded volume was
never re-measured against documented intent.

- **Fix:** `maxRecommendationsPerTalent` enforced as the documented **concurrent**
  cap — a single census of active (unexpired, unaccepted) recs per talent feeds
  capacity and family+role uniqueness in generation. Accepted recs are consumed
  and no longer occupy capacity.
- **Measured effect:** week-31 state 9.24MB → **5.97MB** (35% reduction);
  rec equilibrium 10,302 → **~3,510**; plateau behavior preserved (the talent
  pool itself equilibrates at ~2,500 — there is no unbounded growth).
- **Regression pin:** `tvRecommendationLoop` concurrent-cap test added;
  52-week bit-identical determinism re-verified with the fix in place.

Also in the final batch: long-form prose de-shouted across 11 components
(uppercase is the editorial identity for labels, never for prose — three
hardcoded all-caps prose literals rewritten to sentence case); "EXCHANGE
PROTOCOL // MARKET" cyber-chrome corrected to "MARKET BASE RATE"; `TrendBoard`
empty state made honest; one oxlint error (unused Phase 8 import) fixed; the
typo caught by the matrix fixed; `.playwright-mcp` scratch excluded from
format/git; `smoke:electron:dev` wired into package scripts.

---

## 4. Open items (honest inventory — nothing hidden)

| Item                                      | Status                                                                                                                                                                                                                                  | Owner                 |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| **BUG-001: Gemini API key rotation**      | **OPEN — user action required.** The key is unused by the application (zero references in code) but recoverable from git history. Rotate at the provider; an optional history purge is a separate explicit decision requiring approval. | user                  |
| BUG-008: object-allocation standing debt  | Open — measured standing debt, not a regression                                                                                                                                                                                         | future perf work      |
| BUG-009: `secureRandom` cosmetic rename   | Open — cosmetic                                                                                                                                                                                                                         | opportunistic         |
| BUG-010: bench coverage thin              | Open — weekAdvance bench rebuilt and green; broader coverage is future work                                                                                                                                                             | future perf work      |
| BUG-012: optional save-schema fields      | Open — standing debt; deeper validation hardening                                                                                                                                                                                       | future hardening      |
| Dependabot breaking majors (#941–#945)    | Deferred by the prior program — re-evaluate deliberately, not by accident                                                                                                                                                               | next dependency cycle |
| Repository security-settings verification | Requires GitHub admin — part of the checkpoint conversation                                                                                                                                                                             | user                  |

Everything else in `docs/BUG-AUDIT.md` is resolved with measured evidence.

## 5. Checkpoint items — require explicit user approval

None of the following have been performed. Each is a separate decision:

1. **Push** local `main` (40+ commits ahead) to origin.
2. **Gemini key rotation** (user-side, provider console) — prerequisite to any
   optional history purge.
3. **History rewrite/purge** of the leaked key — destructive, requires its own
   approval independent of the push decision.
4. **Repository security settings** changes (secret scanning, push protection).
5. **Branch/PR cleanup** — the prior program already closed/deleted the remote
   PR branches; verify current remote state before assuming anything further.

Rollback path if anything goes wrong after push: the pre-consolidation state is
preserved at `backup/pre-consolidation-8f32f735` (tip SHA recorded above);
every phase is an independent commit series with measured green gates at each
boundary, so revert granularity is per-phase, not all-or-nothing.
