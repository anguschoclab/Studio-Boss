import { describe, it, expect, beforeEach } from "vitest";
import { useGameStore } from "@/store/gameStore";
import { createMockGameState, createMockTalent } from "@/test/factories";
import type { TVShowRecommendation } from "@/engine/types/tv-recommendations.types";
import { TV_FORMATS } from "@/engine/data/tvFormats";

/**
 * TV recommendation acceptance — store integration coverage (Phase 10 item 8).
 *
 * Exercises the REAL acceptance path end to end: validation → typed impacts →
 * reducer. Verifies the atomic batch semantics: project created, contract
 * added with honest role, fee deducted exactly once, recommendation accepted,
 * news published, RNG stream consumed deterministically.
 */

function makeRec(overrides: Partial<TVShowRecommendation> = {}): TVShowRecommendation {
  return {
    id: "rec-1",
    talentId: "t1",
    roleType: "lead",
    family: "drama",
    format: "prestige_drama",
    releaseModel: "binge",
    matchScore: 80,
    reasoning: ["test"],
    suggestedShowTitles: ["The Test Chronicles"],
    estimatedFee: 100_000,
    prestigeBoost: 5,
    starMeterBoost: 5,
    generatedWeek: 1,
    expiresWeek: 13,
    ...overrides,
  };
}

function seedStore(rec?: TVShowRecommendation) {
  const state = createMockGameState();
  state.week = 5;
  state.entities.talents = {
    t1: createMockTalent({
      id: "t1",
      name: "Test Star",
      fee: 50_000,
      roles: ["actor"],
      prestige: 60,
    }),
  };
  state.finance.cash = 10_000_000;
  if (rec) {
    state.tvRecommendations = { recommendations: { [rec.id]: rec } };
  }
  useGameStore.setState({ gameState: state });
  return state;
}

describe("acceptTVRecommendation store integration", () => {
  beforeEach(() => {
    useGameStore.setState({ gameState: null });
  });

  it("full loop: project + contract + fee + acceptance + news in one atomic batch", () => {
    seedStore(makeRec());
    const before = useGameStore.getState().gameState!;
    const cashBefore = before.finance.cash;
    const projectCountBefore = Object.keys(before.entities.projects ?? {}).length;

    const result = useGameStore.getState().acceptTVRecommendation("rec-1");
    expect(result.ok).toBe(true);
    expect(result.cost).toBe(50_000);

    const after = useGameStore.getState().gameState!;

    // 1. project created — a SERIES with the canonical format details
    const projects = Object.values(after.entities.projects ?? {});
    expect(projects.length).toBe(projectCountBefore + 1);
    const series = projects.find((p) => p.title === "The Test Chronicles") as unknown as {
      type: string;
      tvFormat?: string;
      releaseModel?: string;
    };
    expect(series).toBeDefined();
    expect(series.type).toBe("SERIES");
    expect(series.tvFormat).toBe("prestige_drama");
    expect(series.releaseModel).toBe("binge");

    // 2. contract added — honest actor role for a lead recommendation
    const contracts = Object.values(after.entities.contracts ?? {});
    const contract = contracts.find((c) => c.talentId === "t1");
    expect(contract).toBeDefined();
    expect((contract as { role?: string }).role).toBe("actor");

    // 3. fee deducted exactly once — the real fee, not the estimate
    expect(after.finance.cash).toBe(cashBefore - 50_000);

    // 4. recommendation marked accepted with week
    const rec = after.tvRecommendations.recommendations["rec-1"];
    expect(rec.accepted).toBe(true);
    expect(rec.acceptedWeek).toBe(after.week);

    // 5. news published — player-initiated actions append a mini-summary
    // carrying the newsEvent (the canonical visibility channel)
    const summaries = after.weekSummaries ?? [];
    const events = summaries.flatMap((sum) => sum.newsEvents ?? []);
    expect(events.some((e) => e.headline?.includes("The Test Chronicles"))).toBe(true);

    // RNG state advanced — the stream was consumed, not bypassed
    expect(after.rngState).not.toBe(before.rngState);
  });

  it("rejects invalid acceptance without mutating state", () => {
    seedStore(makeRec({ expiresWeek: 5 })); // expired at week 5
    const before = useGameStore.getState().gameState!;
    const result = useGameStore.getState().acceptTVRecommendation("rec-1");
    expect(result.ok).toBe(false);
    expect(result.blocker).toBe("expired");
    expect(useGameStore.getState().gameState).toBe(before); // zero mutation
  });

  it("rejects insufficient cash honestly — real fee governs, not the estimate", () => {
    const state = seedStore(makeRec());
    state.finance.cash = 49_999; // estimate was 100k, real fee 50k — still short
    useGameStore.setState({ gameState: state });
    const result = useGameStore.getState().acceptTVRecommendation("rec-1");
    expect(result.ok).toBe(false);
    expect(result.blocker).toBe("insufficient-cash");
  });

  it("acceptance is idempotent — second accept rejected as already-accepted", () => {
    seedStore(makeRec());
    const first = useGameStore.getState().acceptTVRecommendation("rec-1");
    expect(first.ok).toBe(true);
    const projectCount = Object.keys(useGameStore.getState().gameState!.entities.projects).length;
    const second = useGameStore.getState().acceptTVRecommendation("rec-1");
    expect(second.ok).toBe(false);
    expect(second.blocker).toBe("already-accepted");
    // no duplicate project
    expect(Object.keys(useGameStore.getState().gameState!.entities.projects).length).toBe(
      projectCount
    );
  });

  it("deterministic: identical seeds produce identical outcomes", () => {
    seedStore(makeRec());
    useGameStore.getState().acceptTVRecommendation("rec-1");
    const firstRun = useGameStore.getState().gameState!;

    seedStore(makeRec());
    useGameStore.getState().acceptTVRecommendation("rec-1");
    const secondRun = useGameStore.getState().gameState!;

    expect(Object.keys(secondRun.entities.projects)).toEqual(
      Object.keys(firstRun.entities.projects)
    );
    expect(Object.keys(secondRun.entities.contracts)).toEqual(
      Object.keys(firstRun.entities.contracts)
    );
  });

  it("episodes come from the canonical format data", () => {
    seedStore(makeRec());
    useGameStore.getState().acceptTVRecommendation("rec-1");
    const after = useGameStore.getState().gameState!;
    const series = Object.values(after.entities.projects).find(
      (p) => p.title === "The Test Chronicles"
    ) as { tvDetails?: { episodesOrdered: number } };
    expect(series.tvDetails?.episodesOrdered).toBe(TV_FORMATS.prestige_drama.defaultEpisodes);
  });
});
