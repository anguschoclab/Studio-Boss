import { describe, it, expect } from "vitest";
import { emptyRelationshipsState } from "@/engine/types/relationship.types";
import { tickBiographyGenerator } from "../../../../engine/systems/talent/BiographyGenerator";
import { RandomGenerator } from "../../../../engine/utils/rng";
import { GameState, Talent } from "../../../../engine/types";

function createMockState(overrides: Partial<GameState> = {}): GameState {
  const base: GameState = {
    week: 10,
    gameSeed: 1,
    tickCount: 0,
    finance: { cash: 1_000_000, ledger: [] },
    news: { headlines: [] },
    ip: { vault: [], franchises: {} },
    entities: {
      projects: {},
      releasedProjectIds: [],
      talents: {},
      contracts: {},
      rivals: {},
      contractsByProjectId: {},
      contractsByTalentId: {},
    },
    studio: {
      name: "Test Studio",
      id: "PLAYER",
      archetype: "major",
      prestige: 50,
      cash: 1_000_000,
      internal: { projects: {}, contracts: [] },
    },
    market: { opportunities: [], buyers: [] },
    industry: {
      families: [],
      agencies: [],
      agents: [],
    },
    culture: { genrePopularity: {} },
    history: [],
    eventHistory: [],
  } as unknown as GameState;

  return { ...base, ...overrides } as unknown as GameState;
}

function createMockTalent(
  id: string,
  overrides: Partial<Talent> & Record<string, any> = {}
): Talent {
  return {
    id,
    name: `Talent ${id}`,
    role: "actor",
    roles: ["actor"],
    tier: "C_LIST",
    bio: "This Tier 3 talent is a rising star.",
    starMeter: 50,
    prestige: 50,
    demographics: { age: 30, gender: "MALE", ethnicity: "White", country: "USA" },
    psychology: { ego: 50, mood: 100, scandalRisk: 0, synergyAffinities: [], synergyConflicts: [] },
    ...overrides,
  } as unknown as Talent;
}

const rng = () => new RandomGenerator(42);

describe("tickBiographyGenerator", () => {
  it("returns empty impacts when no talents exist", () => {
    const state = createMockState();
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts).toEqual([]);
  });

  it("updates bio for talent with default bio", () => {
    const talent = createMockTalent("t1", {
      bio: "This Tier 3 talent is a rising star.",
    });
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts.length).toBe(1);
    expect(impacts[0].type).toBe("TALENTS_BATCH_UPDATED");
  });

  it("does not update bio when bio is custom and no triggers", () => {
    const talent = createMockTalent("t1", {
      bio: "A completely custom bio that doesn't match the default pattern.",
      isBreakout: false,
    } as any);
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts).toEqual([]);
  });

  it("updates bio for breakout talent", () => {
    const talent = createMockTalent("t1", {
      bio: "A completely custom bio that doesn't match default.",
      isBreakout: true,
    } as any);
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts.length).toBe(1);
    expect(impacts[0].type).toBe("TALENTS_BATCH_UPDATED");
  });

  it("updates bio for talent with recent relationship", () => {
    const talentA = createMockTalent("t1", {
      bio: "Custom bio no default markers here.",
    });
    const talentB = createMockTalent("t2", {
      bio: "Custom bio no default markers here.",
    });
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talentA, t2: talentB },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
      relationships: {
        ...emptyRelationshipsState(),
        relationships: {
          "t1-t2": {
            id: "t1-t2",
            talentAId: "t1",
            talentBId: "t2",
            type: "friend",
            strength: 50,
            isPublic: true,
            history: [],
            formedWeek: 8,
            lastUpdatedWeek: 8,
          },
        },
      },
    });
    // week 10: t1 is slice-eligible ((hash("t1")+10)%4===0), t2 is not —
    // time-slicing (Phase 7) spreads regenerations across weeks by design.
    state.week = 10;
    const impacts = tickBiographyGenerator(state, rng());
    const updatedIds = impacts.flatMap((i) =>
      ((i as any).payload?.updates ?? []).map((u: any) => u.talentId)
    );
    expect(updatedIds).toContain("t1");
    expect(updatedIds).not.toContain("t2"); // different slice — regenerates in its own week
  });

  it("slice-ineligible triggered talent regenerates in its own slice week", () => {
    // t2 is eligible when (hash("t2")+week)%4===0 → week%4===1. week 13 with
    // formedWeek 10 keeps the relationship inside the 4-week trigger window.
    const talentA = createMockTalent("t1", { bio: "Custom bio no default markers here." });
    const talentB = createMockTalent("t2", { bio: "Custom bio no default markers here." });
    const state = createMockState({
      week: 13,
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talentA, t2: talentB },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
      relationships: {
        ...emptyRelationshipsState(),
        relationships: {
          "t1-t2": {
            id: "t1-t2",
            talentAId: "t1",
            talentBId: "t2",
            type: "friend",
            strength: 50,
            isPublic: true,
            history: [],
            formedWeek: 10,
            lastUpdatedWeek: 10,
          },
        },
      },
    });
    const impacts = tickBiographyGenerator(state, rng());
    const updatedIds = impacts.flatMap((i) =>
      ((i as any).payload?.updates ?? []).map((u: any) => u.talentId)
    );
    expect(updatedIds).toContain("t2");
    expect(updatedIds).not.toContain("t1");
  });

  it("does not update bio for old relationship", () => {
    const talent = createMockTalent("t1", {
      bio: "Custom bio no default markers here.",
    });
    const state = createMockState({
      week: 20,
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
      relationships: {
        ...emptyRelationshipsState(),
        relationships: {
          "t1-t2": {
            id: "t1-t2",
            talentAId: "t1",
            talentBId: "t2",
            type: "friend",
            strength: 50,
            isPublic: true,
            history: [],
            formedWeek: 5,
            lastUpdatedWeek: 5,
          },
        },
      },
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts).toEqual([]);
  });

  it("updates bio for talent in recently formed clique", () => {
    const talent = createMockTalent("t1", {
      bio: "Custom bio no default markers here.",
    });
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
      relationships: {
        ...emptyRelationshipsState(),
        relationships: {},
        cliques: {
          cliques: {
            clq1: {
              id: "clq1",
              name: "The Cool Kids",
              members: ["t1"],
              formedWeek: 8,
              status: "active",
              fameBonus: 10,
              reputation: "cool",
              exclusivity: 50,
              combinedStarPower: 100,
              reunionPotential: 30,
              internalConflicts: [],
            },
          },
          memberCliqueMap: { t1: ["clq1"] },
        },
      } as any,
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts.length).toBe(1);
    expect((impacts[0] as any).payload?.updates[0].talentId).toBe("t1");
  });

  it("does not update bio for old clique", () => {
    const talent = createMockTalent("t1", {
      bio: "Custom bio no default markers here.",
    });
    const state = createMockState({
      week: 20,
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
      relationships: {
        ...emptyRelationshipsState(),
        relationships: {},
        cliques: {
          cliques: {
            clq1: {
              id: "clq1",
              name: "The Old Kids",
              members: ["t1"],
              formedWeek: 5,
              status: "active",
              fameBonus: 10,
              reputation: "cool",
              exclusivity: 50,
              combinedStarPower: 100,
              reunionPotential: 30,
              internalConflicts: [],
            },
          },
          memberCliqueMap: { t1: ["clq1"] },
        },
      } as any,
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts).toEqual([]);
  });

  it("updates bio for talent with active scandal", () => {
    const talent = createMockTalent("t1", {
      bio: "Custom bio no default markers here.",
    });
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
      industry: {
        families: [],
        agencies: [],
        agents: [],
        scandals: [
          {
            id: "sc1",
            talentId: "t1",
            severity: 60,
            type: "personal",
            weeksRemaining: 3,
          },
        ],
      },
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts.length).toBe(1);
    expect((impacts[0] as any).payload?.updates[0].talentId).toBe("t1");
  });

  it("does not regenerate when bio already reflects the active scandal", () => {
    // Content-driven trigger: a bio carrying the scandal prose needs no
    // regeneration for the scandal's remaining duration — the interior
    // regenerations were byte-identical prose at measured dominant cost.
    const talent = createMockTalent("t1", {
      bio: "Award winner. Recently navigated through personal challenges that captured public attention.",
    });
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
      industry: {
        families: [],
        agencies: [],
        agents: [],
        scandals: [
          {
            id: "sc1",
            talentId: "t1",
            severity: 60,
            type: "personal",
            weeksRemaining: 3,
          },
        ],
      },
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts).toEqual([]);
  });

  it("regenerates to clear stale scandal prose after the scandal resolves", () => {
    const talent = createMockTalent("t1", {
      bio: "Award winner. Recently navigated through personal challenges that captured public attention.",
    });
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
      industry: {
        families: [],
        agencies: [],
        agents: [],
        scandals: [
          {
            id: "sc1",
            talentId: "t1",
            severity: 60,
            type: "personal",
            weeksRemaining: 0,
          },
        ],
      },
    });
    // week 10 default — check slice eligibility dependence: either regenerates
    // now or defers to its slice week; assert the trigger fired by probing a
    // slice-eligible week directly.
    const week10 = tickBiographyGenerator({ ...state, week: 10 } as never, rng());
    const week11 = tickBiographyGenerator({ ...state, week: 11 } as never, rng());
    const week12 = tickBiographyGenerator({ ...state, week: 12 } as never, rng());
    const week13 = tickBiographyGenerator({ ...state, week: 13 } as never, rng());
    const fired = [week10, week11, week12, week13].some((impacts) => impacts.length > 0);
    expect(fired).toBe(true);
  });

  it("does not update bio for resolved scandal", () => {
    const talent = createMockTalent("t1", {
      bio: "Custom bio no default markers here.",
    });
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
      industry: {
        families: [],
        agencies: [],
        agents: [],
        scandals: [
          {
            id: "sc1",
            talentId: "t1",
            severity: 60,
            type: "personal",
            weeksRemaining: 0,
          },
        ],
      },
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts).toEqual([]);
  });

  it("impact payload contains talentId and bio update", () => {
    const talent = createMockTalent("t1", {
      bio: "This Tier 3 talent is a rising star.",
    });
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts.length).toBe(1);
    const impact = impacts[0] as any;
    expect(impact.type).toBe("TALENTS_BATCH_UPDATED");
    expect(impact.payload.updates[0].talentId).toBe("t1");
    expect(typeof impact.payload.updates[0].update.bio).toBe("string");
    expect(impact.payload.updates[0].update.bio.length).toBeGreaterThan(0);
  });

  it("handles missing relationships gracefully", () => {
    const talent = createMockTalent("t1", {
      bio: "This Tier 3 talent is a rising star.",
    });
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts.length).toBe(1);
  });

  it("handles missing cliques gracefully", () => {
    const talent = createMockTalent("t1", {
      bio: "This Tier 3 talent is a rising star.",
    });
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
      relationships: {
        ...emptyRelationshipsState(),
        relationships: {},
      } as any,
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts.length).toBe(1);
  });

  it("handles missing scandals gracefully", () => {
    const talent = createMockTalent("t1", {
      bio: "This Tier 3 talent is a rising star.",
    });
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
      industry: {
        families: [],
        agencies: [],
        agents: [],
      },
    });
    const impacts = tickBiographyGenerator(state, rng());
    expect(impacts.length).toBe(1);
  });

  it("processes multiple talents with mixed triggers", () => {
    const talent1 = createMockTalent("t1", {
      bio: "This Tier 3 talent is a rising star.",
    });
    const talent2 = createMockTalent("t2", {
      bio: "Custom bio no default markers.",
    });
    const talent3 = createMockTalent("t3", {
      bio: "Another custom bio with no triggers.",
    });
    const state = createMockState({
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: { t1: talent1, t2: talent2, t3: talent3 },
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
      relationships: {
        ...emptyRelationshipsState(),
        relationships: {
          "t2-tX": {
            id: "t2-tX",
            talentAId: "t2",
            talentBId: "tX",
            type: "friend",
            strength: 50,
            isPublic: true,
            history: [],
            formedWeek: 9,
            lastUpdatedWeek: 9,
          },
        },
      },
    });
    const impacts = tickBiographyGenerator(state, rng());
    // Both updates ride a single batched impact — the amplification fix.
    expect(impacts.length).toBe(1);
    expect(impacts[0].type).toBe("TALENTS_BATCH_UPDATED");
    const updatedIds = ((impacts[0] as any).payload?.updates ?? []).map((u: any) => u.talentId);
    expect(updatedIds).toContain("t1");
    // t2 is triggered (recent relationship) but slice-ineligible at week 10 —
    // time-slicing defers its regeneration to its own slice week by design.
    expect(updatedIds).not.toContain("t2");
    expect(updatedIds).not.toContain("t3");
  });
});
