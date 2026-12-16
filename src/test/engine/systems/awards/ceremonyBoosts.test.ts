import { describe, it, expect } from "vitest";
import { runAwardsCeremony } from "@/engine/systems/awards/CeremonyRunner";
import { GameState, Project } from "@/engine/types";
import { createMockGameState, createMockTalent, createMockContract } from "@/test/factories";
import { RandomGenerator } from "@/engine/utils/rng";

const makeWinningShow = (id: string): Project =>
  ({
    id,
    title: `${id} Show`,
    type: "SERIES",
    format: "tv",
    tvFormat: "prestige_drama",
    genre: "Drama",
    state: "released",
    releaseWeek: 10,
    budget: 1_000_000,
    revenue: 0,
    buzz: 50,
    weeksInPhase: 5,
    reviewScore: 95,
    awardsProfile: {
      criticScore: 95,
      prestigeScore: 95,
      craftScore: 95,
      culturalHeat: 50,
      campaignStrength: 0,
      academyAppeal: 0,
      guildAppeal: 0,
      populistAppeal: 0,
      indieCredibility: 0,
      industryNarrativeScore: 0,
    },
    reception: {
      metaScore: 95,
      audienceScore: 95,
      status: "Acclaimed",
      reviews: [],
      isCultPotential: false,
    },
    awards: [],
  }) as unknown as Project;

describe("CeremonyRunner talent award boosts", () => {
  it("emits TALENT_UPDATED boosts for talent attached to award-winning projects", () => {
    const state = createMockGameState({ week: 37 });
    const show = makeWinningShow("drama_1");
    const talent = createMockTalent({
      id: "tal-lead",
      prestige: 40,
      draw: 40,
      fee: 1_000_000,
      roles: ["actor"],
    });
    const contract = createMockContract({
      id: "con-1",
      talentId: "tal-lead",
      projectId: "drama_1",
    });

    state.entities.projects = { drama_1: show };
    state.entities.releasedProjectIds = ["drama_1"];
    state.entities.talents = { "tal-lead": talent };
    state.entities.contracts = { "con-1": contract };
    state.entities.contractsByProjectId = { drama_1: ["con-1"] };
    state.entities.contractsByTalentId = { "tal-lead": ["con-1"] };

    const impacts = runAwardsCeremony(state as GameState, 37, 2026, new RandomGenerator(12345));
    const boost = impacts.find(
      (i) =>
        i.type === "TALENT_UPDATED" && (i.payload as { talentId?: string })?.talentId === "tal-lead"
    );
    expect(boost).toBeDefined();
    const update = (boost?.payload as { update: { prestige?: number; fee?: number } })?.update;
    expect(update?.prestige).toBeGreaterThan(40);
    expect(update?.fee).toBeGreaterThan(1_000_000);
  });

  it("does not boost talent attached to losing or un-awarded projects", () => {
    const state = createMockGameState({ week: 37 });
    const show = makeWinningShow("drama_1");
    const outsider = createMockTalent({ id: "tal-outsider", prestige: 40, roles: ["actor"] });

    state.entities.projects = { drama_1: show };
    state.entities.releasedProjectIds = ["drama_1"];
    state.entities.talents = { "tal-outsider": outsider };
    state.entities.contracts = {};
    state.entities.contractsByProjectId = {};
    state.entities.contractsByTalentId = {};

    const impacts = runAwardsCeremony(state as GameState, 37, 2026, new RandomGenerator(12345));
    expect(
      impacts.some(
        (i) =>
          i.type === "TALENT_UPDATED" &&
          (i.payload as { talentId?: string })?.talentId === "tal-outsider"
      )
    ).toBe(false);
  });
});
