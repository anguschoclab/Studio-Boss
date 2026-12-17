import { describe, test } from "vitest";
import { initializeGame } from "@/engine/core/gameInit";
import { WeekCoordinator } from "@/engine/services/WeekCoordinator";
import { applyImpacts } from "@/engine/core/impactHandlers";
import { calculateNominationWeight } from "@/engine/systems/awards/NominationCalculator";
import { calculateWeeklyCosts } from "@/engine/systems/finance";
import type { GameState, Project, Talent, StateImpact } from "@/engine/types";

/**
 * BUG-010 bench breadth: kernel-level coverage for the hot computational
 * paths named in the audit. The audit's original names predate the
 * consolidation refactors; the modern equivalents benched here:
 *
 * - `applyImpacts` — the reducer core every tick funnels through. Fixture is
 *   a REAL impact array captured from a mature tick (week 20+), so the mix
 *   weights the reducer exactly the way production ticks do.
 * - `calculateNominationWeight` — the awards probability-selection kernel
 *   (audit: "selectAwardsProbability").
 * - `calculateWeeklyCosts` — the expense consolidation kernel (audit:
 *   "calculateConsolidatedExpenses").
 */

const SEED = 424242;
const WARMUP_WEEKS = 20;

function buildMatureTick(): { state: GameState; impacts: StateImpact[] } {
  let state = initializeGame("Kernel Bench", "major", SEED);
  let impacts: StateImpact[] = [];
  for (let w = 0; w < WARMUP_WEEKS; w++) {
    const result = WeekCoordinator.execute(state);
    state = result.newState;
    impacts = result.impacts;
  }
  return { state, impacts };
}

const mature = buildMatureTick();
const matureBase = mature.state;

function makeAwardsField(projects: number): { project: Project; talent: Talent[] }[] {
  const field: { project: Project; talent: Talent[] }[] = [];
  for (let i = 0; i < projects; i++) {
    field.push({
      project: {
        id: `ap${i}`,
        title: `Awards Contender ${i}`,
        reviewScore: 55 + (i % 45),
        genre: i % 3 === 0 ? "drama" : i % 3 === 1 ? "horror" : "comedy",
        state: "released",
      } as unknown as Project,
      talent: [
        { id: `at${i}a`, prestige: 40 + (i % 55) } as unknown as Talent,
        { id: `at${i}b`, prestige: 30 + (i % 60) } as unknown as Talent,
      ],
    });
  }
  return field;
}

function makeProjectSlate(count: number): Project[] {
  const slate: Project[] = [];
  for (let i = 0; i < count; i++) {
    slate.push({
      id: `ep${i}`,
      title: `Expense Project ${i}`,
      state: i % 4 === 0 ? "released" : "production",
      weeklyCost: 10_000 + i * 100,
      weeklyRevenue: 50_000,
      budget: 1_000_000,
    } as unknown as Project);
  }
  return slate;
}

const awardsField = makeAwardsField(100);
const expenseSlate = makeProjectSlate(200);

describe("kernel hot paths (BUG-010)", () => {
  test(`applyImpacts — real mature-tick impact mix (${mature.impacts.length} impacts)`, async ({
    bench,
  }) => {
    await bench(
      "applyImpacts — real mature-tick impact mix",
      // Bounded sampling per house convention — see weekAdvance.bench.ts.
      { iterations: 30 } as never,
      () => {
        // The reducer is pure (immutable handlers, verified by the
        // determinism stress lane), so reusing one base object across
        // iterations is safe and keeps the measurement free of clone cost.
        applyImpacts(matureBase, mature.impacts);
      }
    ).run();
  }, 60_000);

  test("calculateNominationWeight — 100-project awards field scan", async ({ bench }) => {
    await bench(
      "calculateNominationWeight — 100-project awards field scan",
      () => {
        let total = 0;
        for (const entry of awardsField) {
          total += calculateNominationWeight(entry.project, entry.talent, 10);
        }
        return total;
      }
    ).run();
  });

  test("calculateWeeklyCosts — 200-project slate consolidation", async ({ bench }) => {
    await bench("calculateWeeklyCosts — 200-project slate consolidation", () => {
      calculateWeeklyCosts(expenseSlate);
    }).run();
  });
});
