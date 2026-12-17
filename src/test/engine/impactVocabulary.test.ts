import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

const ROOT = join(__dirname, "../..");

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) files.push(full);
  }
  return files;
}

/**
 * T4 (item 7) — impact vocabulary contract.
 *
 * Every registered impact type must justify its existence: emitted by live
 * production code, or deliberately retained as a player-action/API command
 * type for scheduled wiring. Everything else is deleted. The retain list is
 * exhaustive and documented — adding to it requires editing this test, which
 * is the point.
 */
describe("impact vocabulary discipline", () => {
  // Deliberate retentions — command types for scheduled phase wiring:
  // - TV_RECOMMENDATION_STATE_UPDATED: canonical TV-recommendation record
  //   replace (Phase 10 end-to-end TV wiring)
  // (DEAL_UPDATED graduated in Phase 6 item 8 — the pact-acceptance write
  // paths in talentSlice now emit it through the typed reducer.)
  const RETAINED_COMMAND_TYPES = new Set<string>([
    // (TV_RECOMMENDATION_STATE_UPDATED graduated in Phase 7 — the retention
    // system emits it for pruning/compaction. TV_RECOMMENDATION_CREATED was
    // deleted — creation is always batched.)
  ]);

  const typesSource = readFileSync(join(ROOT, "engine/types/state.types.ts"), "utf8");
  const unionMatch = typesSource.match(/export type ImpactType =\s*\n((?:\s*\|[^\n]*\n)+)/);
  const vocabulary = unionMatch ? [...unionMatch[1].matchAll(/"([A-Z_]+)"/g)].map((m) => m[1]) : [];

  it("parses a non-empty vocabulary from the ImpactType union", () => {
    expect(vocabulary.length).toBeGreaterThan(40);
  });

  it("every registered type is emitted in production or deliberately retained", () => {
    const prodFiles = [...walk(join(ROOT, "engine")), ...walk(join(ROOT, "store"))].filter(
      (f) => !f.includes("/types/") && !f.includes("impactHandlers/index.ts")
    );
    const prodSource = prodFiles.map((f) => readFileSync(f, "utf8")).join("\n");

    const dead: string[] = [];
    for (const type of vocabulary) {
      if (RETAINED_COMMAND_TYPES.has(type)) continue;
      // Emission surfaces: object literals (`type: "X"`) and constructor
      // references (the bare string anywhere in production source).
      if (!prodSource.includes(`"${type}"`) && !prodSource.includes(`'${type}'`)) {
        dead.push(type);
      }
    }
    expect(dead).toEqual([]);
  });

  it("deleted vocabulary stays deleted", () => {
    // Verdict executed: these were never emitted and carry no wiring intent.
    for (const deleted of [
      // Creation is always batched (batch conversion in the BUG-008 perf
      // work) — singular types carry no remaining wiring intent.
      "TALK_SHOW_APPEARANCE_CREATED",
      "PHOTOSHOOT_CREATED",
      "FORMAT_LICENSED",
      "SYNC_M_A_FUNDS",
      "AWARD_WON",
      "SYSTEM_TICK",
      "MODAL_TRIGGERED",
      "INDUSTRY_UPDATE",
    ]) {
      expect(vocabulary).not.toContain(deleted);
    }
  });

  it("the retain list is minimal — every entry is genuinely unemitted", () => {
    const prodFiles = [...walk(join(ROOT, "engine")), ...walk(join(ROOT, "store"))].filter(
      (f) => !f.includes("/types/")
    );
    const prodSource = prodFiles.map((f) => readFileSync(f, "utf8")).join("\n");
    for (const retained of RETAINED_COMMAND_TYPES) {
      // If a retained type ever gains a live emitter, it should leave the
      // retain list (it is then justified by emission, not intent).
      const emitted = prodSource.includes(`type: "${retained}"`);
      expect({ type: retained, emitted }).toEqual({ type: retained, emitted: false });
    }
  });
});
