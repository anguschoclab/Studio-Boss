import { describe, it, expect } from "vitest";
import { initializeGame } from "@/engine/core/gameInit";
import { deriveSeed } from "@/engine/utils/rng";

/**
 * T3 — Canonical GameState shape contract.
 *
 * initializeGame must produce exactly one canonical representation of every
 * fact: one week field, required containers initialized empty rather than
 * load-bearing-optional, no dead mirror fields, and no persistence metadata
 * inside runtime state.
 */
describe("canonical game state shape", () => {
  const state = initializeGame("Canonical Studios", "mid-tier", 4242);

  it("has one canonical week field and no game.currentWeek mirror", () => {
    expect(state.week).toBe(1);
    expect((state as unknown as Record<string, unknown>).game).toBeUndefined();
  });

  it("has no dead studio mirror fields", () => {
    const studio = state.studio as Record<string, unknown>;
    expect(studio.internal).toBeUndefined();
    expect(studio.snapshotHistory).toBeUndefined();
    expect(studio.identity).toBeUndefined();
  });

  it("carries no persistence metadata in runtime state", () => {
    // saveVersion/savedAt belong to the persistence envelope, not the sim.
    expect((state as unknown as Record<string, unknown>).saveVersion).toBeUndefined();
    expect((state as unknown as Record<string, unknown>).savedAt).toBeUndefined();
  });

  it("initializes required canonical containers with empty defaults", () => {
    expect(state.simMemory).toBeDefined();
    expect(state.simMemory.rivalRelations).toEqual({});
    expect(state.relationships).toBeDefined();
    expect(state.relationships.relationships).toEqual({});
    expect(state.talentAgentRelationships).toEqual({});
    expect(state.deals).toBeDefined();
    expect(state.deals.activeDeals).toEqual([]);
    expect(state.deals.expiredDeals).toEqual([]);
    expect(state.tvRecommendations).toBeDefined();
    expect(state.tvRecommendations.recommendations).toEqual({});
    expect(state.pendingDecisions).toEqual([]);
  });

  it("initializes nested relationship subsections explicitly", () => {
    // Live systems read these directly; they must not be load-bearing-optional.
    expect(state.relationships.cliques).toBeDefined();
    expect(state.relationships.cliques.cliques).toEqual({});
    expect(state.relationships.cliques.memberCliqueMap).toEqual({});
    expect(state.relationships.productionEnhancements).toBeDefined();
    expect(state.relationships.productionEnhancements.screenplayNotes).toEqual({});
    expect(state.relationships.marketingPromotions).toBeDefined();
    expect(state.relationships.marketingPromotions.talkShowAppearances).toEqual({});
    expect(state.relationships.discovery).toBeDefined();
    expect(state.relationships.discovery.breakoutStars).toEqual({});
    expect(state.relationships.discovery.discoveryLog).toEqual([]);
  });

  it("requires rngState, domain-separated from the raw game seed", () => {
    expect(typeof state.rngState).toBe("number");
    expect(state.rngState).toBe(deriveSeed(state.gameSeed, "player-actions"));
    expect(state.rngState).not.toBe(state.gameSeed);
  });

  it("has no loose unknown bags in deals", () => {
    // The legacy pendingOffers unknown[] carried no real data and is gone.
    expect((state.deals as unknown as Record<string, unknown>).pendingOffers).toBeUndefined();
  });
});
