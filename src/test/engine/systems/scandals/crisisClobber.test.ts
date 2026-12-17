import { describe, it, expect } from "vitest";
import { generateScandals } from "@/engine/systems/scandals";
import { checkAndTriggerCrisis, resolveCrisis } from "@/engine/systems/crises";
import { RandomGenerator } from "@/engine/utils/rng";
import {
  createMockGameState,
  createMockTalent,
  createMockContract,
  createMockProject,
} from "@/test/factories";
import { GameState, ActiveCrisis } from "@/engine/types";

/**
 * Crisis-clobber invariants.
 *
 * resolveCrisis and CrisisModal both read the LIVE project.activeCrisis.
 * If a second crisis overwrites the first while it is still unresolved, the
 * first crisis's pending decision resolves the wrong crisis's options and
 * the first crisis never receives a player decision at all. New-crisis
 * writes must therefore be suppressed while a project carries an unresolved
 * crisis — the triggering scandal/news events still emit.
 */

const existingCrisis: ActiveCrisis = {
  crisisId: "CRS-existing",
  triggeredWeek: 1,
  haltedProduction: false,
  description: "Pre-existing unresolved crisis",
  resolved: false,
  severity: "medium",
  options: [
    { text: "Endure", effectDescription: "no-op" },
    { text: "Pay", effectDescription: "pay", cashPenalty: 1000 },
  ],
} as ActiveCrisis;

function stateWithCrisisFuel(scandalRisk = 100): GameState {
  const talent = createMockTalent({
    id: "TAL-1",
    name: "Troubled Star",
    starMeter: 100,
    draw: 100,
    psychology: { ego: 80, mood: 50, scandalRisk, synergyAffinities: [], synergyConflicts: [] },
  });
  const contract = createMockContract({ id: "CON-1", talentId: "TAL-1", projectId: "PRJ-1" });
  const project = createMockProject({
    id: "PRJ-1",
    title: "Big Movie",
    state: "production",
    activeCrisis: existingCrisis,
  });
  return createMockGameState({
    entities: {
      projects: { "PRJ-1": project },
      releasedProjectIds: [],
      talents: { "TAL-1": talent },
      contracts: { "CON-1": contract },
      contractsByProjectId: { "PRJ-1": ["CON-1"] },
      contractsByTalentId: { "TAL-1": ["CON-1"] },
      rivals: {},
    },
  } as Partial<GameState>);
}

function seedWithScandal(state: GameState) {
  for (let seed = 1; seed < 2000; seed++) {
    const impacts = generateScandals(state, new RandomGenerator(seed));
    if (impacts.some((i) => i.type === "SCANDAL_ADDED")) {
      return { seed, impacts };
    }
  }
  throw new Error("no seed produced a scandal — generation may be broken");
}

describe("scandal-crisis clobber guard", () => {
  it("suppresses the activeCrisis write and decision when the project already has an unresolved crisis", () => {
    const state = stateWithCrisisFuel();
    const { impacts } = seedWithScandal(state);

    // the scandal and its press coverage still emit — only the clobber is suppressed
    expect(impacts.some((i) => i.type === "SCANDAL_ADDED")).toBe(true);
    expect(impacts.some((i) => i.type === "NEWS_ADDED")).toBe(true);

    const crisisWrite = impacts.find(
      (i) =>
        i.type === "PROJECT_UPDATED" &&
        i.payload?.projectId === "PRJ-1" &&
        (i.payload?.update as { activeCrisis?: ActiveCrisis })?.activeCrisis
    );
    expect(crisisWrite).toBeUndefined();
    expect(impacts.some((i) => i.type === "DECISION_CREATED")).toBe(false);
  });

  it("still creates the crisis + decision when the existing crisis is already resolved", () => {
    const state = stateWithCrisisFuel();
    const project = state.entities.projects["PRJ-1"];
    state.entities.projects["PRJ-1"] = {
      ...project,
      activeCrisis: { ...existingCrisis, resolved: true },
    };
    const { impacts } = seedWithScandal(state);
    expect(impacts.some((i) => i.type === "DECISION_CREATED")).toBe(true);
  });
});

describe("production-crisis clobber guard (checkAndTriggerCrisis)", () => {
  it("never generates a new crisis while the project carries an unresolved one", () => {
    const project = createMockProject({
      id: "PRJ-1",
      state: "production",
      activeCrisis: existingCrisis,
    });
    // 500 rolls at a 3% base rate would produce ~15 crises unguarded — a
    // correct guard suppresses every one of them (the project is already in
    // crisis; nothing new happens).
    for (let i = 0; i < 500; i++) {
      expect(checkAndTriggerCrisis(project)).toBeNull();
    }
  });

  it("control: still fires within 500 rolls for a project with no active crisis", () => {
    const project = createMockProject({ id: "PRJ-1", state: "production" });
    let fired = false;
    for (let i = 0; i < 500; i++) {
      if (checkAndTriggerCrisis(project)) {
        fired = true;
        break;
      }
    }
    expect(fired).toBe(true);
  });
});

describe("resolveCrisis end-to-end on the surviving crisis", () => {
  it("resolves the live unresolved crisis and applies the chosen option", () => {
    const project = createMockProject({
      id: "PRJ-1",
      state: "production",
      buzz: 50,
      activeCrisis: existingCrisis,
    });
    const state = createMockGameState({
      entities: {
        ...createMockGameState().entities,
        projects: { "PRJ-1": project },
      },
    } as Partial<GameState>);

    const impacts = resolveCrisis(state, "PRJ-1", 1); // "Pay" — cashPenalty 1000
    expect(impacts.some((i) => i.type === "FUNDS_CHANGED")).toBe(true);
    const update = impacts.find((i) => i.type === "PROJECT_UPDATED");
    expect(
      (update?.payload?.update as { activeCrisis?: ActiveCrisis })?.activeCrisis?.resolved
    ).toBe(true);
  });
});
