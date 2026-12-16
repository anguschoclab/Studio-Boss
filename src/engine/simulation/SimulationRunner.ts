import { GameState, ArchetypeKey } from "../types";
import { initializeGame } from "../core/gameInit";
import { WeekCoordinator } from "../services/WeekCoordinator";
import { HeadlessController } from "./HeadlessController";
import { MetricsCollector } from "./MetricsCollector";
import { RandomGenerator } from "../utils/rng";
import { applyImpacts } from "../core/impactReducer";

export interface SimulationResult {
  finalState: GameState;
  metrics: MetricsCollector;
}

/**
 * Simulation Runner
 * Orchestrates the headless execution of the Studio Boss engine.
 */
export class SimulationRunner {
  static run(
    weeks: number,
    seed: number = 42,
    archetype: ArchetypeKey = "major",
    persona: string = "balanced",
    autoPilot: boolean = true
  ): SimulationResult {
    const metrics = new MetricsCollector();
    let state = initializeGame("Headless Studio", archetype, seed);
    // HeadlessController reads state.persona for bid-style overrides.
    state.persona = persona;

    // Initial record
    metrics.record(state, {
      fromWeek: 0,
      toWeek: 1,
      cashBefore: state.finance.cash,
      cashAfter: state.finance.cash,
      totalRevenue: 0,
      totalCosts: 0,
      projectUpdates: [],
      events: [],
      newsEvents: [],
    });

    let cashLast = state.finance.cash || 0;
    const CASH_DEBUG = process.env.CASH_DEBUG === "1";
    for (let i = 0; i < weeks; i++) {
      const rng = new RandomGenerator(state.gameSeed + state.week + (state.tickCount || 0));

      // 1. Core Engine Tick
      const { newState: steppedState, summary } = WeekCoordinator.execute(state);
      state = steppedState;

      // Rival production now runs INSIDE WeekCoordinator.execute (unified
      // pipeline: tickRivalPlans → tickRivalSlate) — no second automation pass.

      // 4. Headless Bidding/Buying for Player — the ONLY autopilot delta.
      // TalentLifecycleSystem already runs inside WeekCoordinator.execute
      // (unified pipeline): applying it here again double-applied aging,
      // retirement, and momentum decay in every simulated week — a live/headless
      // parity bug. The legacy ordering comment about decay stomping attribution
      // described the pre-unification architecture and no longer applies.
      const playerBidding = autoPilot ? HeadlessController.tick(state, rng) : [];
      state = applyImpacts(state, playerBidding);
      if (CASH_DEBUG) {
        const now = state.finance.cash || 0;
        const delta = now - cashLast;
        if (Math.abs(delta) > 5_000_000) {
          console.log(
            `[CASH] w${state.week} cash=${(now / 1e6).toFixed(1)}M Δ=${(delta / 1e6).toFixed(1)}M`
          );
        }
        cashLast = now;
      }

      // 7. Update Metrics (Inject summary data for reporting)
      metrics.record(state, summary);
    }

    return {
      finalState: state,
      metrics,
    };
  }
}
