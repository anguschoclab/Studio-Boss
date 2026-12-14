import { describe, it, expect, beforeEach } from "vitest";
import { useGameStore } from "@/store/gameStore";
import { initializeGame } from "@/engine/core/gameInit";
import { advanceWeek } from "@/engine/core/weekAdvance";
import type { GameState } from "@/engine/types";

/**
 * T3 — Player-action determinism contract.
 *
 * Player actions must draw randomness exclusively from the persisted,
 * domain-separated rngState — never the ambient engine stream and never the
 * raw world-generation seed. The same seed plus the same action sequence
 * must produce bit-identical ids, buzz, cash, and rngState, including after
 * a JSON save/load round trip with unrelated simulation in between.
 */
describe("player-action determinism", () => {
  const SEED = 31337;

  const PARAMS_A = {
    title: "Determinism Alpha",
    format: "film" as const,
    genre: "Action",
    budgetTier: "mid" as const,
    targetAudience: "General Audience",
    flavor: "test",
  };
  const PARAMS_B = {
    title: "Determinism Beta",
    format: "film" as const,
    genre: "Drama",
    budgetTier: "mid" as const,
    targetAudience: "General Audience",
    flavor: "test",
  };

  function seedStore(seed: number): void {
    useGameStore.setState({ gameState: initializeGame("Determinism Studios", "mid-tier", seed) });
  }

  function snapshot(state: GameState) {
    return {
      projectIds: Object.keys(state.entities.projects).sort(),
      contractIds: Object.keys(state.entities.contracts).sort(),
      buzz: Object.values(state.entities.projects).map((p) => p.buzz),
      cash: state.finance.cash,
      rngState: state.rngState,
    };
  }

  beforeEach(() => {
    useGameStore.setState({ gameState: null });
  });

  it("produces identical project ids, contract ids, buzz, and cash across identical runs", () => {
    seedStore(SEED);
    useGameStore.getState().createProject(PARAMS_A);
    useGameStore.getState().createProject(PARAMS_B);
    const runA = snapshot(useGameStore.getState().gameState!);

    seedStore(SEED);
    useGameStore.getState().createProject(PARAMS_A);
    useGameStore.getState().createProject(PARAMS_B);
    const runB = snapshot(useGameStore.getState().gameState!);

    expect(runA.projectIds).toEqual(runB.projectIds);
    expect(runA.contractIds).toEqual(runB.contractIds);
    expect(runA.buzz).toEqual(runB.buzz);
    expect(runA.cash).toBe(runB.cash);
    expect(runA.rngState).toBe(runB.rngState);
  });

  it("advances rngState with each action — never a no-op writeback", () => {
    seedStore(SEED);
    const initial = useGameStore.getState().gameState!.rngState;
    useGameStore.getState().createProject(PARAMS_A);
    const afterOne = useGameStore.getState().gameState!.rngState;
    useGameStore.getState().createProject(PARAMS_B);
    const afterTwo = useGameStore.getState().gameState!.rngState;

    expect(typeof initial).toBe("number");
    expect(afterOne).not.toBe(initial);
    expect(afterTwo).not.toBe(afterOne);
  });

  it("survives a save/load round trip with unrelated simulation in between", () => {
    // Run 1: act, serialize, then resume in a "fresh session" polluted by
    // unrelated world generation and ticks. If actions draw from the ambient
    // stream, the pollution shifts every subsequent output.
    seedStore(SEED);
    useGameStore.getState().createProject(PARAMS_A);
    const serialized = JSON.stringify(useGameStore.getState().gameState);

    // Pollute the ambient stream exactly as a fresh session would: a different
    // game initialization plus weekly ticks reseed and drain the shared stream.
    initializeGame("Unrelated Studios", "major", 999);
    let polluter = initializeGame("Ticking Studios", "indie", 555);
    for (let i = 0; i < 3; i++) polluter = advanceWeek(polluter).newState;

    // Run 2: load the serialized state and continue the action sequence.
    const restored = JSON.parse(serialized) as GameState;
    useGameStore.setState({ gameState: restored });
    useGameStore.getState().createProject(PARAMS_B);
    const resumedSnapshot = snapshot(useGameStore.getState().gameState!);

    // Reference: the identical sequence without any interruption.
    seedStore(SEED);
    useGameStore.getState().createProject(PARAMS_A);
    useGameStore.getState().createProject(PARAMS_B);
    const referenceSnapshot = snapshot(useGameStore.getState().gameState!);

    expect(resumedSnapshot.projectIds).toEqual(referenceSnapshot.projectIds);
    expect(resumedSnapshot.contractIds).toEqual(referenceSnapshot.contractIds);
    expect(resumedSnapshot.buzz).toEqual(referenceSnapshot.buzz);
    expect(resumedSnapshot.cash).toBe(referenceSnapshot.cash);
    expect(resumedSnapshot.rngState).toBe(referenceSnapshot.rngState);
  });

  it("never derives action randomness from the raw world-generation seed", () => {
    seedStore(SEED);
    const state = useGameStore.getState().gameState!;
    // rngState must be initialized at game creation and domain-separated.
    expect(typeof state.rngState).toBe("number");
    expect(state.rngState).not.toBe(state.gameSeed);
  });
});
