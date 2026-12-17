# Studio Boss — Consolidation Verdict

**Authoritative close-out record for the multi-phase consolidation (Phases 1–12).**
Written 2026-12-16. Supersedes the historical root `CONSOLIDATION-VERDICT.md`
(rounds 1–5 of the earlier PR-consolidation program), which was removed from the
root after extraction — every still-valid unresolved item it contained is tracked
here or in `docs/BUG-AUDIT.md`. Git history preserves all predecessor documents.

- **SHA caveat:** SHAs cited in this document predate the approved history
  rewrite (§5 item 2, executed 2026-12-17) — they are pre-rewrite identifiers.
  `.git/filter-repo/commit-map` (local, uncommitted) maps old → new:
  consolidation head `dee09dcb…` → `b28f8385…`; pre-consolidation tip
  `8f32f735…` → `de9f514f…` (verified ancestor of rewritten `main`).
- **Consolidation head (pre-rewrite identifier):**
  `dee09dcb7c2fed040e931c8cc074be1262d6d859`
  (Phase 12 part 4 — the final batch described in §3, containing this document)
- **Backup branch:** `backup/pre-consolidation-8f32f735` — **deleted
  2026-12-17 after user acceptance.** Post-rewrite it pointed at `de9f514f`
  (the rewritten pre-consolidation content), not the literal `8f32f735` its
  name claimed, making it misleading as a label. The content itself is
  unaffected: it remains a permanent ancestor of `main`.
- **Remote state (2026-12-17):** rewritten history live on `origin/main`;
  secret scanning + push protection enabled; zero non-main branches, zero open
  PRs. See §5 for the full checkpoint record.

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

---

## Appendix A — before/after against the Phase 0 freeze baseline

Measured at freeze (2026-12-14, `8f32f735`) vs measured at close (2026-12-16, `ad33ddca`):

| Dimension                       | Freeze baseline                                 | Final                                                      | Evidence                              |
| ------------------------------- | ----------------------------------------------- | ---------------------------------------------------------- | ------------------------------------- |
| Unit tests                      | 272 files / 2,032 tests passing                 | **297 files / 2,145 tests**                                | vitest run, both dates                |
| `bun audit`                     | **66 vulns (2 critical, 15 high)** — failing    | **0 high/critical**; 4 moderate in dev-tooling chains only | audit output, both dates              |
| `format:check`                  | failing (45+ files, 108 pre-Phase-11)           | **exit 0**, CI-gated                                       | prettier --check                      |
| e2e                             | script did not exist                            | **4/4 green**                                              | playwright                            |
| Electron packaging              | none                                            | unsigned artifact, smoke **10/10**                         | electron-builder + CDP harness        |
| Steady-state tick               | mean 1,337ms at week 30 (unbounded growth)      | ~33–90ms uniform, spiking eliminated                       | `.consolidation-evidence/benchmarks/` |
| State size trajectory           | linear growth ~230KB/week                       | plateau ~6.2MB at equilibrium                              | growth invariant + probes             |
| Typecheck                       | pass with caveats (`tsconfig.node` failing)     | **0 errors both configs**                                  | tsc                                   |
| Dead reserved impact vocabulary | present                                         | removed with handlers                                      | Phase 6 adjudication                  |
| Persistence migration chain     | legacy `PersistenceService` + migrations module | deleted; single schema gate, rejection not migration       | Phase 8                               |
| Gemini integration              | documented as required — actually zero usage    | documentation corrected; `.env.example` deleted            | Phase 12                              |

## Appendix B — PR disposition record

### Rounds 1–5 (prior program, PRs #820–#945)

Adjudicated in the predecessor consolidation rounds; totals across rounds:
**55+ integrated (several adapted/cherry-picked), 70+ superseded/rejected/moot,
0 unresolved.** Per-PR tables are preserved in git history — the root
`CONSOLIDATION-VERDICT.md` blob at commit `9dd43c2f` is the authoritative
record (`git show 9dd43c2f:CONSOLIDATION-VERDICT.md`). Notable corrections
recorded there: the sentinel navigation cluster was reimplemented as an
extracted unit-testable module rather than picking any single variant; the
news-refactor breakage was proven production-side, not test-side.

### This consolidation (PRs #946–#968)

| PR(s)                                                                                                                         | Verdict                                         | Evidence                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| #949, #961, #965 (bolt micro-opts)                                                                                            | **Integrated**                                  | `45ce924d` — winning intents landed after characterization tests pinned rendered aggregates, bookmark resolution order, slate counting, inherited-key behavior                                         |
| #952, #954, #955 (bolt slate counting)                                                                                        | **Reimplemented**                               | same commit — intent folded into the existing memoized active-project selector rather than a third divergent counting loop                                                                             |
| #962 (bolt archetype generation)                                                                                              | **Integrated**                                  | `f42cfd0e`                                                                                                                                                                                             |
| #963, #964 (palette aria)                                                                                                     | **Superseded**                                  | Phase 11's systematic sweep — lucide v1.91 hides decorative icons by default; library-level resolution                                                                                                 |
| #946–#948, #950, #951, #953, #955-residual (bolt/palette dupes)                                                               | **Superseded/rejected**                         | duplicate-intent clusters adjudicated in the batch commits; per-PR diffs archived in `.consolidation-evidence/closed-pr-diffs-excerpt.txt`                                                             |
| #956 sonner, #957/#967 react-resizable-panels, #958/#966 globals, #959/#968 framer-motion, #960 plugin-react-swc (dependabot) | **Superseded by the Phase 4 toolchain program** | the grouped dependency migration (`8d078b56`, `c9bf7a9a`, `8edc36b0`, `35fed147`) subsumed each bump with peer-compatibility evidence — see `.consolidation-evidence/dependency-disposition-ledger.md` |
| #941–#945 (dependabot breaking majors: vite 5→8, electron 33→45, @types/node, etc.)                                           | **Subsumed or deferred**                        | vite/electron/types landed in the Phase 4 program; residual majors recorded as deliberate deferral                                                                                                     |

### Late automation PR (accounted for explicitly per plan)

| PR                                  | Verdict    | Evidence                                                                                                                                                                                                                                                      |
| ----------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **#969 — typescript 6.0.3 → 7.0.2** | **REJECT** | typescript-eslint 8.75.0 peers `typescript >=4.8.4 <6.1.0` — TS7 is outside the retained lane's supported range, exactly the ceiling the plan and the dependency ledger pin. The PR's own CI `test` job **fails in 13s**. Closure awaits checkpoint approval. |

## Appendix C — architecture verdicts

- **Deterministic simulation orchestration:** approved — `WeekCoordinator` pipe-and-filter with domain-separated derived seeds; 52-week bit-identical determinism green; simulation parity bit-identical.
- **State retention:** approved-with-fix — expiry/windowing/compaction enforced once per week; equilibrium plateau verified (~6.2MB, talent pool saturates ~2,500); the TV concurrent-cap regression found by the final matrix and fixed with measurements.
- **RNG discipline:** approved — canonical seeded streams; `secureRandom` remains only as a cosmetic-debt alias (BUG-009).
- **Impact union/dispatcher:** approved — exhaustive typed registry, shared constructors, zero casts in slices, boundary enforcement non-vacuous.
- **Store write path:** approved — reducer-style `applyImpacts` everywhere; exactly-once batching pinned by tests.
- **Persistence:** approved — single schema gate, two honest transports, rejection-not-migration, slot ownership, parity fixtures.
- **Electron:** approved — protocol on correct partition, navigation/permission guards deny-all, packaging smoke-verified end to end.
- **UI/engine boundary:** approved — `@/engine/public` facade enforced by eslint zones and ratchet tests.
- **UI honesty:** approved — matrix-verified labels trace to state; fabricated chrome removed; prose/label typography per the design bible; a11y largely resolved at the lucide library level.
- **CI/release policy:** approved — format/typecheck/dual-lint/stress/actionlint/electron-syntax/audit gates; SHA-pinned actions; dependabot cooldowns.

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

## 4a. Branch tip SHAs recorded before approved push/deletion

- `main` (pre-rewrite local tip): `df6731a21936d6d0d957d495a835ff91011c618b`
- `dependabot/bun/build-b7ceb5d816` (PR #969, pre-deletion): `1bbf51f191ccb854d9e17e161179b84adcfe2ed0`
- `backup/pre-consolidation-8f32f735` (local, pre-rewrite tip): `8f32f7354e88f212c4eebf17fe049bf53a2da9a4`
  — post-rewrite the branch pointed at `de9f514f…`; **branch deleted 2026-12-17**
  after user acceptance (content remains an ancestor of `main`)

## 5. Checkpoint record — executed 2026-12-16/17 with explicit user approval

1. **Gemini key rotation:** user confirmed **already rotated** — the leaked key
   is dead at the provider. BUG-001 resolution path cleared.
2. **History rewrite — executed.** `git filter-repo --replace-text` replaced
   the key value with `GEMINI_API_KEY_REDACTED` across all 2,539 commits
   (commit structure preserved; only the key bytes changed). First attempt
   silently no-op'd because the rule used `:` instead of filter-repo's `==>`
   separator — caught by the plan-required post-rewrite scan and redone.
   Post-rewrite scan: **zero occurrences of the key pattern in all rewritten
   history**. The pre-rewrite mirror backup at
   `/tmp/studio-boss-prerewrite-backup.git` was **deleted 2026-12-17 after user
   acceptance** — with it went the last local copy of the unredacted key, the
   security-positive end state given the key is already dead at the provider.
   Post-rewrite integrity: typecheck 0 errors, infra+TV suites green.
3. **Force-push executed:** `git push origin main --force-with-lease` —
   remote main `df6731a2` → `40742cbb` (rewritten). Notably, the push succeeded
   _with push protection enabled_ — live validation that the rewritten history
   no longer contains a scannable secret.
   Honest limitation: GitHub retains `refs/pull/*` objects and cached views for
   closed PRs outside any force-push's reach; since the key is already rotated
   this is cosmetic hygiene, but a GitHub support purge request is the only way
   to fully expunge dangling objects. Recorded, not hidden.
4. **Security settings:** secret scanning **enabled**, push protection
   **enabled**, dependabot security updates enabled. `validity_checks` and
   `non_provider_patterns` could not be enabled — the API accepts the PATCH but
   the fields remain `disabled` on this plan; the refusal is recorded here per
   the plan, not laundered as success.
5. **PR #969 closed** with the evidence-based rejection (typescript-eslint
   peers `<6.1.0`; PR's own CI failed in 13s) and its branch
   `dependabot/bun/build-b7ceb5d816` deleted (pre-deletion tip
   `1bbf51f191ccb854d9e17e161179b84adcfe2ed0`, recorded in §4a).
   Zero reviewed non-main branches remain — verified `git ls-remote --heads
origin` = `main` only.
6. **Post-rewrite head:** `40742cbb` at execution time; the verdict-update
   commit documenting this record follows as the final push.

Rollback reality after the 2026-12-17 cleanup: the rewrite is now irreversible
in the literal sense — the mirror backup is deleted — which is safe because the
rewrite changed only the key bytes, scan-verified. Revert granularity for the
consolidation work itself is unchanged: every phase is an independent commit
series in the rewritten history with measured green gates at each boundary, and
the pre-consolidation content remains reachable at `de9f514f…` (verified
ancestor of `main`; the `backup/pre-consolidation-8f32f735` label was deleted
as misleading post-rewrite).
