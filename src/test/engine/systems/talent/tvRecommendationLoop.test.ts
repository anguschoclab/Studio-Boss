import { describe, it, expect, beforeEach } from "vitest";
import {
  validateTVRecommendationAcceptance,
  mapRecommendationRole,
} from "@/engine/systems/talent/tvRecommendationAcceptance";
import { generateTVRecommendationsForTalent } from "@/engine/systems/talent/TVRecommendationSystem";
import { TV_FORMATS, TV_FORMAT_TAXONOMY } from "@/engine/data/tvFormats";
import { createMockGameState, createMockTalent } from "@/test/factories";
import { RandomGenerator } from "@/engine/utils/rng";
import { GameState } from "@/engine/types";
import type { TVShowRecommendation } from "@/engine/types/tv-recommendations.types";

/**
 * Phase 10 end-to-end coverage — the acceptance loop's validation honesty,
 * canonical vocabulary, role mapping, and typed-impact discipline.
 * (Store integration coverage lives in src/test/store/tvAcceptance.test.ts.)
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
    suggestedShowTitles: ["Test Series"],
    estimatedFee: 100_000,
    prestigeBoost: 5,
    starMeterBoost: 5,
    generatedWeek: 1,
    expiresWeek: 13,
    ...overrides,
  };
}

function stateWithRec(state: GameState, rec: TVShowRecommendation): GameState {
  return {
    ...state,
    tvRecommendations: { recommendations: { [rec.id]: rec } },
  };
}

describe("validateTVRecommendationAcceptance", () => {
  let state: GameState;

  beforeEach(() => {
    state = createMockGameState();
    state.week = 5;
    state.entities.talents = {
      t1: createMockTalent({ id: "t1", fee: 50_000, roles: ["actor"] }),
    };
    state.finance.cash = 1_000_000;
  });

  it("accepts a valid recommendation and reports the real cost and honest role", () => {
    const v = validateTVRecommendationAcceptance(stateWithRec(state, makeRec()), "rec-1");
    expect(v.ok).toBe(true);
    expect(v.cost).toBe(50_000); // the talent's real fee, not the 100k estimate
    expect(v.role).toBe("actor");
  });

  it("rejects missing recommendations", () => {
    const v = validateTVRecommendationAcceptance(state, "nope");
    expect(v.ok).toBe(false);
    expect(v.blocker).toBe("not-found");
  });

  it("rejects expired recommendations", () => {
    const v = validateTVRecommendationAcceptance(
      stateWithRec(state, makeRec({ expiresWeek: 5 })),
      "rec-1"
    );
    expect(v.ok).toBe(false);
    expect(v.blocker).toBe("expired");
  });

  it("rejects already-accepted recommendations", () => {
    const v = validateTVRecommendationAcceptance(
      stateWithRec(state, makeRec({ accepted: true })),
      "rec-1"
    );
    expect(v.ok).toBe(false);
    expect(v.blocker).toBe("already-accepted");
  });

  it("rejects retired talent", () => {
    state.entities.talents.t1 = createMockTalent({ id: "t1", retired: true, roles: ["actor"] });
    const v = validateTVRecommendationAcceptance(stateWithRec(state, makeRec()), "rec-1");
    expect(v.blocker).toBe("talent-retired");
  });

  it("rejects talent on medical leave", () => {
    state.entities.talents.t1 = createMockTalent({
      id: "t1",
      onMedicalLeave: true,
      roles: ["actor"],
    });
    const v = validateTVRecommendationAcceptance(stateWithRec(state, makeRec()), "rec-1");
    expect(v.blocker).toBe("talent-medical-leave");
  });

  it("rejects insufficient cash against the REAL fee", () => {
    state.finance.cash = 49_999;
    const v = validateTVRecommendationAcceptance(stateWithRec(state, makeRec()), "rec-1");
    expect(v.blocker).toBe("insufficient-cash");
    expect(v.cost).toBe(50_000);
  });

  it("rejects acting roles for non-actors — honest craft mapping", () => {
    state.entities.talents.t1 = createMockTalent({ id: "t1", roles: ["director"] });
    const v = validateTVRecommendationAcceptance(stateWithRec(state, makeRec()), "rec-1");
    expect(v.blocker).toBe("role-mismatch");
  });

  it("maps showrunner to writer for writers, producer for producers, mismatch otherwise", () => {
    expect(mapRecommendationRole("showrunner", ["writer"])).toBe("writer");
    expect(mapRecommendationRole("creator", ["producer"])).toBe("producer");
    expect(mapRecommendationRole("showrunner", ["actor"])).toBeNull();
    expect(mapRecommendationRole("lead", ["actor"])).toBe("actor");
    expect(mapRecommendationRole("guest_star", ["writer"])).toBeNull();
  });

  it("rejects talent currently in production — contract conflict honesty", () => {
    state.entities.projects = {
      p1: {
        id: "p1",
        state: "production",
      } as never,
    };
    state.entities.contracts = {
      c1: { id: "c1", talentId: "t1", projectId: "p1", fee: 1, backendPercent: 0 },
    };
    const v = validateTVRecommendationAcceptance(stateWithRec(state, makeRec()), "rec-1");
    expect(v.blocker).toBe("talent-in-production");
  });

  it("allows talent whose contracts are all in non-production states", () => {
    state.entities.projects = {
      p1: { id: "p1", state: "development" } as never,
    };
    state.entities.contracts = {
      c1: { id: "c1", talentId: "t1", projectId: "p1", fee: 1, backendPercent: 0 },
    };
    const v = validateTVRecommendationAcceptance(stateWithRec(state, makeRec()), "rec-1");
    expect(v.ok).toBe(true);
  });
});

describe("generation canonical vocabulary (item 2)", () => {
  it("generated recommendations speak only canonical family/format/releaseModel", () => {
    const state = createMockGameState();
    state.week = 4;
    const talent = createMockTalent({ id: "t1", tier: "A_LIST", prestige: 80 });
    const rng = new RandomGenerator(42);

    const recs = generateTVRecommendationsForTalent(talent, state, undefined as never, rng);
    expect(recs.length).toBeGreaterThan(0);
    for (const rec of recs) {
      // concrete format must exist in the canonical TV_FORMATS table
      expect(TV_FORMATS[rec.format], `format ${rec.format}`).toBeDefined();
      // family must be a real taxonomy family containing that format
      const family = TV_FORMAT_TAXONOMY.find((f) => f.id === rec.family);
      expect(family, `family ${rec.family}`).toBeDefined();
      expect(family!.formats).toContain(rec.format);
      // release model is canonical
      expect(["weekly", "split", "binge"]).toContain(rec.releaseModel);
      // the dead parallel vocabulary is gone from the shape
      expect(rec).not.toHaveProperty("genre");
      expect(rec).not.toHaveProperty("platform");
    }
  });

  it("concurrent cap: active recommendations consume documented capacity", () => {
    // Regression pin (Phase 12): maxRecommendationsPerTalent is a CONCURRENT
    // cap. Before the fix, every quad-weekly pass minted up to 3 fresh recs
    // per talent regardless of outstanding ones — measured equilibrium was
    // ~10,300 recs (5.4MB of state) vs the documented-intent ~3,500.
    const state = createMockGameState();
    state.week = 4;
    const talent = createMockTalent({ id: "t1", tier: "A_LIST", prestige: 80 });

    const existing = generateTVRecommendationsForTalent(
      talent,
      state,
      undefined as never,
      new RandomGenerator(7)
    );
    expect(existing.length).toBeGreaterThan(0);

    // A talent already at capacity generates nothing further.
    const atCapacity = generateTVRecommendationsForTalent(
      talent,
      state,
      undefined as never,
      new RandomGenerator(8),
      existing
    );
    expect(atCapacity).toEqual([]);

    // A talent with partial capacity generates at most the remainder, and
    // never duplicates an outstanding family+role combination.
    const partial = existing.slice(0, 1);
    const refill = generateTVRecommendationsForTalent(
      talent,
      state,
      undefined as never,
      new RandomGenerator(9),
      partial
    );
    expect(refill.length).toBeLessThanOrEqual(3 - partial.length);
    for (const rec of refill) {
      expect(partial.some((r) => r.family === rec.family && r.roleType === rec.roleType)).toBe(
        false
      );
    }
  });

  it("generation is deterministic for a fixed seed", () => {
    const state = createMockGameState();
    state.week = 4;
    const talent = createMockTalent({ id: "t1", tier: "A_LIST", prestige: 80 });
    const a = generateTVRecommendationsForTalent(
      talent,
      state,
      undefined as never,
      new RandomGenerator(7)
    );
    const b = generateTVRecommendationsForTalent(
      talent,
      state,
      undefined as never,
      new RandomGenerator(7)
    );
    expect(a).toEqual(b);
  });
});
