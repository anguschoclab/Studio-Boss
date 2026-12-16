import { describe, it, expect } from "vitest";
import { initializeGame } from "@/engine/core/gameInit";
import { WeekCoordinator } from "@/engine/services/WeekCoordinator";
import { SimulationRunner } from "@/engine/simulation/SimulationRunner";

/**
 * T4 — live/headless pipeline parity (Phase 7 item 6).
 *
 * The architectural adjudication: WeekCoordinator.execute is the single tick
 * pipeline for BOTH live play and headless simulation. The only sanctioned
 * simulation delta is autopilot player-action emulation (HeadlessController),
 * which applies to the post-tick visible state — matching live semantics,
 * where the player acts on the state they see before advancing.
 *
 * The proof: with autopilot disabled, SimulationRunner must produce
 * bit-identical state to a manual WeekCoordinator loop over the same seed.
 * Any divergence means simulation-only engine logic leaked back in (the
 * pre-Phase-7 double-application of TalentLifecycleSystem was exactly such a
 * leak).
 */
describe("simulation parity invariant", () => {
  it("headless without autopilot is bit-identical to the live pipeline", () => {
    const weeks = 12;
    const sim = SimulationRunner.run(weeks, 777, "major", "balanced", false);

    let live = initializeGame("Headless Studio", "major", 777);
    for (let i = 0; i < weeks; i++) {
      live = WeekCoordinator.execute(live).newState;
    }

    // The persona field is a simulation-harness concern written onto state by
    // SimulationRunner — exclude it from the equality proof.
    const { persona: _simPersona, ...simState } = sim.finalState as unknown as Record<
      string,
      unknown
    >;
    const { persona: _livePersona, ...liveState } = live as unknown as Record<string, unknown>;
    expect(JSON.stringify(simState)).toBe(JSON.stringify(liveState));
  }, 120_000);
});
