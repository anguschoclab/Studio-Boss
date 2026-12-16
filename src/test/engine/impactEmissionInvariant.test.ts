import { describe, it, expect } from "vitest";
import { initializeGame } from "@/engine/core/gameInit";
import { advanceWeek } from "@/engine/core/weekAdvance";
import { applyImpacts } from "@/engine/core/impactReducer";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * T4 (items 1+2) — impact emission invariant.
 *
 * Every impact emitted by a representative deterministic tick is a registered
 * discriminated type with a well-formed payload. The untyped "bag" dialect —
 * impacts with no `type` carrying side fields like newsEvents, projectUpdates,
 * talentUpdates, cashChange, prestigeChange, uiNotifications — is eliminated.
 */
const BAG_FIELDS = [
  "cashChange",
  "prestigeChange",
  "projectUpdates",
  "rivalUpdates",
  "talentUpdates",
  "buyerUpdates",
  "scandalUpdates",
  "newsEvents",
  "newRumors",
  "newFestivalSubmissions",
  "newScandals",
  "newOpportunities",
  "newTrends",
  "newMarketEvents",
  "cultClassicProjectIds",
  "razzieWinnerTalents",
  "newContracts",
  "newProjects",
  "newTalents",
  "removeContracts",
  "uiNotifications",
  "newBuyers",
];

describe("impact emission invariant", () => {
  it(
    "representative ticks emit only registered discriminated impact types",
    { timeout: 280000 },
    () => {
      let state = initializeGame("Invariant Studios", "mid-tier", 20240);
      for (let week = 0; week < 6; week++) {
        const result = advanceWeek(state);
        for (const imp of result.impacts) {
          expect(
            imp.type,
            `week ${week + 1}: impact missing discriminated type: ${JSON.stringify(imp).slice(0, 200)}`
          ).toBeDefined();
          expect(typeof imp.type).toBe("string");
        }
        state = result.newState;
      }
    }
  );

  it("every emitted impact is registered and reducible", { timeout: 280000 }, () => {
    // Unregistered types throw inside applySingleImpact outside production —
    // so applying the full emission stream proves registry membership, and
    // exercising the real payloads proves handlers tolerate what emitters
    // actually produce.
    let state = initializeGame("Reducible Studios", "mid-tier", 31415926);
    for (let week = 0; week < 3; week++) {
      const result = advanceWeek(state);
      expect(() => applyImpacts(state, result.impacts)).not.toThrow();
      state = result.newState;
    }
  });

  it("no emitted impact carries bag-dialect side fields", { timeout: 280000 }, () => {
    let state = initializeGame("Bagless Studios", "major", 5551212);
    const offenders: string[] = [];
    for (let week = 0; week < 6; week++) {
      const result = advanceWeek(state);
      for (const imp of result.impacts) {
        for (const field of BAG_FIELDS) {
          if (field in imp) {
            offenders.push(`week ${week + 1}: ${field} on type=${String(imp.type)}`);
          }
        }
      }
      state = result.newState;
    }
    expect(offenders).toEqual([]);
  });

  it("the bag adapter is gone from applySingleImpact", async () => {
    const src = readFileSync(join(__dirname, "../../engine/core/impactHandlers/index.ts"), "utf8");
    expect(src).not.toMatch(/if \(!impact\.type\)/);
    for (const field of BAG_FIELDS) {
      expect(src).not.toContain(`impact.${field}`);
    }
  });

  it("the StateImpact union has no untyped escape hatch", async () => {
    const src = readFileSync(join(__dirname, "../../engine/types/state.types.ts"), "utf8");
    expect(src).not.toMatch(/type\?:\s*undefined/);
  });
});
