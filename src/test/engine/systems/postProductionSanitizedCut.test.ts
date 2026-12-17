import { describe, it, expect } from "vitest";
import { tickPostProduction } from "@/engine/systems/PostProductionSystem";
import { RandomGenerator } from "@/engine/utils/rng";
import {
  createMockGameState,
  createMockTalent,
  createMockContract,
  createMockProject,
} from "@/test/factories";
import { GameState, Project, StateImpact, Scandal } from "@/engine/types";

/**
 * BUG-019 wiring: the sanitized-cut consequence.
 *
 * When a project whose rating was sanitized (activeCut: "sanitized" via the
 * studio-edit flow) completes post-production and enters marketing, an auteur
 * director may publicly disown the film — the designed consequence that sat
 * dead in handleMarketingPhase (zero callers). Wired here at the real
 * marketing-transition point.
 */

function stateWithPostProject(opts: {
  activeCut?: string;
  directorArchetype?: string;
  weeksRemaining?: number;
}): { state: GameState; project: Project } {
  const director = createMockTalent({
    id: "DIR-1",
    name: "Auteur Director",
    directorArchetype: opts.directorArchetype,
  } as Parameters<typeof createMockTalent>[0]);
  const project = createMockProject({
    id: "PRJ-1",
    title: "Sanitized Film",
    state: "post_production",
    postProductionWeeksRemaining: opts.weeksRemaining ?? 1,
    buzz: 60,
    activeCut: opts.activeCut,
  } as Parameters<typeof createMockProject>[0]);
  const contract = createMockContract({
    id: "CON-1",
    talentId: "DIR-1",
    projectId: "PRJ-1",
    role: "director",
  });
  const state = createMockGameState({
    week: 15,
    entities: {
      ...createMockGameState().entities,
      projects: { "PRJ-1": project },
      talents: { "DIR-1": director },
      contracts: { "CON-1": contract },
      contractsByProjectId: { "PRJ-1": ["CON-1"] },
      contractsByTalentId: { "DIR-1": ["CON-1"] },
    },
  } as Partial<GameState>);
  return { state, project };
}

function scandalsFrom(impacts: StateImpact[]): Scandal[] {
  return impacts
    .filter((i) => i.type === "SCANDAL_ADDED")
    .map((i) => (i.payload as { scandal: Scandal }).scandal);
}

function scanSeeds(state: GameState, n = 40): StateImpact[][] {
  return Array.from({ length: n }, (_, i) => tickPostProduction(state, new RandomGenerator(i + 1)));
}

describe("sanitized-cut director disowning at marketing transition", () => {
  it("fires the disown scandal for an auteur director when post-production completes", () => {
    const { state } = stateWithPostProject({
      activeCut: "sanitized",
      directorArchetype: "auteur",
      weeksRemaining: 1, // completes this week — transition fires
    });
    const runs = scanSeeds(state);
    const firingRuns = runs.filter((impacts) =>
      impacts.some(
        (i) =>
          i.type === "SCANDAL_ADDED" &&
          (i.payload as { scandal: Scandal }).scandal.type === "director_speaks_out"
      )
    );
    // designed rate is 80% — across 40 seeded runs, expect many hits but not 100%
    expect(firingRuns.length).toBeGreaterThan(15);
  });

  it("applies the public-disowning buzz penalty alongside the scandal", () => {
    const { state } = stateWithPostProject({
      activeCut: "sanitized",
      directorArchetype: "auteur",
      weeksRemaining: 1,
    });
    for (const impacts of scanSeeds(state)) {
      const scandals = scandalsFrom(impacts);
      if (scandals.length === 0) continue;
      const buzzHit = impacts.find(
        (i) =>
          i.type === "PROJECT_UPDATED" &&
          typeof (i.payload?.update as { buzz?: number })?.buzz === "number" &&
          ((i.payload?.update as { buzz?: number })?.buzz as number) < 60
      );
      expect(buzzHit).toBeDefined();
      return;
    }
    throw new Error("no seeded run produced the scandal — cannot verify buzz penalty");
  });

  it("emits a structurally harmonized scandal", () => {
    const { state } = stateWithPostProject({
      activeCut: "sanitized",
      directorArchetype: "auteur",
      weeksRemaining: 1,
    });
    for (const impacts of scanSeeds(state)) {
      const scandals = scandalsFrom(impacts);
      if (scandals.length === 0) continue;
      for (const s of scandals) {
        expect(s.id).toMatch(/^SND-/);
        expect(s.weekDiscovered).toBe(15);
        expect(s.isPublic).toBeDefined();
        expect((s.description as string).length).toBeGreaterThan(0);
      }
      return;
    }
    throw new Error("no seeded run produced the scandal — fixture cannot force the consequence");
  });

  it("does NOT fire for a non-auteur director", () => {
    const { state } = stateWithPostProject({
      activeCut: "sanitized",
      directorArchetype: "journeyman",
      weeksRemaining: 1,
    });
    for (const impacts of scanSeeds(state)) {
      expect(scandalsFrom(impacts).length).toBe(0);
    }
  });

  it("does NOT fire for a non-sanitized cut", () => {
    const { state } = stateWithPostProject({
      activeCut: undefined,
      directorArchetype: "auteur",
      weeksRemaining: 1,
    });
    for (const impacts of scanSeeds(state)) {
      expect(scandalsFrom(impacts).length).toBe(0);
    }
  });

  it("does NOT fire while post-production is still in progress", () => {
    const { state } = stateWithPostProject({
      activeCut: "sanitized",
      directorArchetype: "auteur",
      weeksRemaining: 2, // not completing this week
    });
    for (const impacts of scanSeeds(state)) {
      expect(scandalsFrom(impacts).length).toBe(0);
    }
  });
});
