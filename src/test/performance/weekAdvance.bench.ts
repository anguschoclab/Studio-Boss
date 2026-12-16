import { describe, test } from "vitest";
import { initializeGame } from "@/engine/core/gameInit";
import { WeekCoordinator } from "@/engine/services/WeekCoordinator";
import { GameState } from "@/engine/types";

/**
 * Steady-state week-advance benchmark.
 *
 * Rebuilt in Phase 12: the original fixture hand-constructed a pre-entities
 * state shape (studio.internal.projects) that no longer exists, so the bench
 * silently broke instead of measuring. The fixture is now a REAL bootstrapped
 * game advanced 20 weeks into representative entity density.
 *
 * Measurement design: each bench iteration clones the snapshot once and runs
 * 10 sequential week advances, so the clone cost amortizes to ~10% of the
 * iteration and the measured cost is week-over-week steady-state advance —
 * the number the regression budget actually cares about. Reported ops/sec is
 * iterations (batches of 10 ticks); per-tick cost ≈ 1000ms / (ops × 10).
 */

const SEED = 67890;
const WARMUP_WEEKS = 20;
const TICKS_PER_ITERATION = 10;

function buildSteadyState(): GameState {
  let state = initializeGame("Bench Studios", "major", SEED);
  for (let w = 0; w < WARMUP_WEEKS; w++) {
    state = WeekCoordinator.execute(state).newState;
  }
  return state;
}

const steadyState = buildSteadyState();
const serialized = JSON.stringify(steadyState);

describe("advanceWeek Performance", () => {
  test(`steady-state week advance after ${WARMUP_WEEKS} weeks of buildup (batches of ${TICKS_PER_ITERATION})`, async ({
    bench,
  }) => {
    await bench(
      `WeekCoordinator.execute — steady state ×${TICKS_PER_ITERATION}`,
      // Bounded sample count — unbounded tinybench sampling at ~2s per
      // iteration overran the test timeout instead of reporting. The field
      // exists at runtime in tinybench but vitest's re-exported BenchFnOptions
      // type omits it — narrow justified cast, test infrastructure only.
      { iterations: 12 } as never,
      () => {
        let state = JSON.parse(serialized) as GameState;
        for (let i = 0; i < TICKS_PER_ITERATION; i++) {
          state = WeekCoordinator.execute(state).newState;
        }
      }
    ).run();
  }, 120_000);
});
