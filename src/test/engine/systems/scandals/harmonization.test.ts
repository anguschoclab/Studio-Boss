import { describe, it, expect } from "vitest";
import { generateScandals } from "@/engine/systems/scandals";
import { createScandal } from "@/engine/systems/scandals/createScandal";
import { generateRelationshipScandals } from "@/engine/systems/talent/OrganicEventEnhancer";
import { handleMarketingPhase } from "@/engine/systems/projectHandlers/MarketingHandler";
import { requestStudioEdit } from "@/engine/systems/ratings/ratingEditing";
import { RandomGenerator } from "@/engine/utils/rng";
import {
  createMockGameState,
  createMockTalent,
  createMockContract,
  createMockProject,
} from "@/test/factories";
import { GameState, Scandal, StateImpact } from "@/engine/types";

/**
 * Emitter harmonization invariants.
 *
 * Five independent SCANDAL_ADDED emitters exist. Every scandal they emit —
 * regardless of source — must be structurally complete: consistent id prefix,
 * weekDiscovered set to the emission week, defined isPublic, non-empty
 * description. The shared createScandal constructor is the single factory;
 * these tests pin both its contract and each emitter's conformance.
 */

function scandalsFrom(impacts: StateImpact[]): Scandal[] {
  return impacts
    .filter((i) => i.type === "SCANDAL_ADDED")
    .map((i) => (i.payload as { scandal: Scandal }).scandal);
}

function expectHarmonized(scandal: Scandal, week: number) {
  expect(scandal.id).toMatch(/^SND-/);
  expect(scandal.weekDiscovered).toBe(week);
  expect(scandal.isPublic).toBeDefined();
  expect(typeof scandal.description).toBe("string");
  expect((scandal.description as string).length).toBeGreaterThan(0);
}

describe("createScandal constructor contract", () => {
  it("produces structurally complete scandals from semantic inputs", () => {
    const rng = new RandomGenerator(42);
    const scandal = createScandal({
      rng,
      week: 12,
      talentId: "TAL-1",
      type: "financial",
      severity: 55,
      weeksRemaining: 6,
      description: "test scandal",
    });
    expectHarmonized(scandal, 12);
    expect(scandal.talentId).toBe("TAL-1");
    expect(scandal.type).toBe("financial");
    expect(scandal.severity).toBe(55);
    expect(scandal.weeksRemaining).toBe(6);
  });

  it("is deterministic for the same seed", () => {
    const a = createScandal({
      rng: new RandomGenerator(7),
      week: 1,
      talentId: "T",
      type: "legal",
      severity: 40,
      weeksRemaining: 4,
      description: "x",
    });
    const b = createScandal({
      rng: new RandomGenerator(7),
      week: 1,
      talentId: "T",
      type: "legal",
      severity: 40,
      weeksRemaining: 4,
      description: "x",
    });
    expect(a).toEqual(b);
  });
});

describe("emitter conformance — ambient GeneratorModule", () => {
  it("emits harmonized scandals", () => {
    const talent = createMockTalent({
      id: "TAL-1",
      starMeter: 100,
      draw: 100,
      psychology: {
        ego: 50,
        mood: 50,
        scandalRisk: 100,
        synergyAffinities: [],
        synergyConflicts: [],
      },
    });
    const state = createMockGameState({
      week: 9,
      entities: {
        ...createMockGameState().entities,
        talents: { "TAL-1": talent },
      },
    } as Partial<GameState>);
    for (let seed = 1; seed < 2000; seed++) {
      const scandals = scandalsFrom(generateScandals(state, new RandomGenerator(seed)));
      if (scandals.length > 0) {
        for (const s of scandals) expectHarmonized(s, 9);
        return;
      }
    }
    throw new Error("no seed produced a scandal — fixture cannot force generation");
  });
});

describe("emitter conformance — OrganicEventEnhancer affair scandals", () => {
  it("emits harmonized scandals", () => {
    const spouse = createMockTalent({ id: "TAL-spouse", name: "Spouse" });
    const talentA = createMockTalent({ id: "TAL-A", name: "A", spouseId: "TAL-spouse" });
    const talentB = createMockTalent({ id: "TAL-B", name: "B" });
    const state = createMockGameState({
      week: 14,
      entities: {
        ...createMockGameState().entities,
        talents: { "TAL-A": talentA, "TAL-B": talentB, "TAL-spouse": spouse },
      },
      relationships: {
        ...createMockGameState().relationships,
        relationships: {
          "rel-1": {
            id: "rel-1",
            talentAId: "TAL-A",
            talentBId: "TAL-B",
            type: "romantic",
            strength: 80,
            isPublic: false,
            history: [],
            formedWeek: 1,
            lastUpdatedWeek: 1,
          },
        },
      },
    } as Partial<GameState>);
    for (let seed = 1; seed < 500; seed++) {
      const scandals = scandalsFrom(generateRelationshipScandals(state, new RandomGenerator(seed)));
      if (scandals.length > 0) {
        for (const s of scandals) expectHarmonized(s, 14);
        return;
      }
    }
    throw new Error("no seed produced an affair scandal — fixture cannot force generation");
  });
});

describe("emitter conformance — MarketingHandler director disowning", () => {
  it("emits harmonized scandals", () => {
    const director = createMockTalent({
      id: "DIR-1",
      name: "Auteur",
      directorArchetype: "auteur",
    } as Partial<ReturnType<typeof createMockTalent>>);
    const contract = createMockContract({
      id: "CON-1",
      talentId: "DIR-1",
      projectId: "PRJ-1",
      role: "director",
    });
    const project = createMockProject({
      id: "PRJ-1",
      title: "Sanitized Film",
      activeCut: "sanitized",
    } as Parameters<typeof createMockProject>[0]);
    const state = createMockGameState({ week: 20 } as Partial<GameState>);
    const rngScan = () => {
      for (let seed = 1; seed < 200; seed++) {
        const impacts = handleMarketingPhase(
          project,
          { "DIR-1": director },
          [contract],
          new RandomGenerator(seed),
          state.week
        );
        const scandals = scandalsFrom(impacts);
        if (scandals.length > 0) return scandals;
      }
      return [];
    };
    const scandals = rngScan();
    expect(scandals.length).toBeGreaterThan(0);
    for (const s of scandals) expectHarmonized(s, state.week);
  });
});

describe("emitter conformance — ratingEditing director backlash", () => {
  it("emits harmonized scandals", () => {
    const director = createMockTalent({
      id: "DIR-1",
      name: "Auteur",
      psychology: {
        ego: 80,
        mood: 30,
        scandalRisk: 50,
        synergyAffinities: [],
        synergyConflicts: [],
      },
    });
    const project = createMockProject({ id: "PRJ-1", title: "Edited Film" });
    const state = createMockGameState({
      week: 33,
      entities: {
        ...createMockGameState().entities,
        talents: { "DIR-1": director },
        projects: { "PRJ-1": project },
      },
    } as Partial<GameState>);
    for (let seed = 1; seed < 200; seed++) {
      const impacts = requestStudioEdit(
        {
          projectId: "PRJ-1",
          flagToRemove: "violence",
          directorId: "DIR-1",
          directorHasFinalCut: false,
          directorArchetype: "auteur",
        },
        project,
        state,
        new RandomGenerator(seed)
      );
      const scandals = scandalsFrom(impacts);
      if (scandals.length > 0) {
        for (const s of scandals) expectHarmonized(s, 33);
        return;
      }
    }
    throw new Error("no seed produced a backlash scandal — fixture cannot force generation");
  });
});
