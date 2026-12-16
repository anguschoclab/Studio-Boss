import { expect, test, describe } from "vitest";
import { initializeGame } from "../../engine/core/gameInit";
import { WeekCoordinator } from "../../engine/services/WeekCoordinator";
import { validateSaveData } from "../../persistence/saveSchema";

const SEED = 67890;
const STUDIO_NAME = "Stress Test Studios";
const ARCHETYPE = "major";

/**
 * T4 — save/reload determinism checkpoints (Phase 7 item 8).
 *
 * The 52-week bit-identical stress test proves the tick pipeline is
 * deterministic in-memory. That is not sufficient for a game whose primary
 * session continuity mechanism is save/reload: any state that fails schema
 * validation, fails to round-trip through JSON serialization, or loses
 * information in transit silently breaks long campaigns.
 *
 * This test simulates 52 weeks while periodically routing the state through
 * the full save/reload boundary — JSON serialize/deserialize plus canonical
 * schema validation — and continues the simulation from the reloaded state.
 * An uninterrupted reference run provides the bit-identical comparison. Any
 * drift means the persistence boundary loses gameplay state.
 */
describe("save/reload determinism checkpoints", () => {
  test(
    "52-week simulation is bit-identical across periodic save/reload cycles",
    { timeout: 600_000 },
    async () => {
      const CHECKPOINT_WEEKS = new Set([4, 13, 26, 39, 50]);

      const roundTrip = (state: unknown, week: number): Record<string, unknown> => {
        // Wrap in the same envelope the persistence layer writes, validate the
        // envelope through the canonical schema, then unwrap — the full
        // save/reload boundary.
        const envelope = { format: "studio-boss-save", saveVersion: 4, savedAt: Date.now(), state };
        const serialized = JSON.parse(JSON.stringify(envelope)) as {
          state: Record<string, unknown>;
        };
        const validation = validateSaveData(serialized);
        if (!validation.success) {
          throw new Error(
            `Save schema rejected live state at week ${week}: ${String(validation.error).slice(0, 400)}`
          );
        }
        return serialized.state;
      };

      // Reference run — uninterrupted
      let reference = initializeGame(STUDIO_NAME, ARCHETYPE, SEED) as unknown as Record<
        string,
        unknown
      >;
      // Checkpointed run — routed through the save boundary at intervals
      let checkpointed = initializeGame(STUDIO_NAME, ARCHETYPE, SEED) as unknown as Record<
        string,
        unknown
      >;

      for (let week = 1; week <= 52; week++) {
        reference = WeekCoordinator.execute(reference as never).newState as unknown as Record<
          string,
          unknown
        >;
        checkpointed = WeekCoordinator.execute(checkpointed as never).newState as unknown as Record<
          string,
          unknown
        >;

        if (CHECKPOINT_WEEKS.has(week)) {
          checkpointed = roundTrip(checkpointed, week);
        }

        await new Promise((r) => setImmediate(r));
      }

      expect(checkpointed).toEqual(reference);
    }
  );
});
