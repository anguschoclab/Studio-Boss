import { describe, it, expect } from "vitest";
import { GameState, StateImpact, Project, Contract } from "@/engine/types";
import { applySingleImpact } from "@/engine/core/impactHandlers";

function makeMockState(): GameState {
  return {
    week: 1,
    gameSeed: 1,
    tickCount: 0,
    projects: { active: [] },
    game: { currentWeek: 1 },
    finance: { cash: 10_000_000, ledger: [] },
    news: { headlines: [] },
    ip: { vault: [], franchises: {} },
    entities: {
      projects: {},
      talents: {},
      contracts: {},
      contractsByProjectId: {},
      rivals: {},
    },
    studio: {
      name: "Test Studio",
      id: "PLAYER",
      archetype: "major",
      prestige: 50,
      cash: 10_000_000,
      internal: { projects: {}, contracts: [] },
    },
    market: { opportunities: [], buyers: [] },
    industry: { rivals: [], families: [], agencies: [], agents: [] },
    culture: { genrePopularity: {} },
    history: [],
  } as unknown as GameState;
}

function makeProject(id: string): Project {
  return {
    id,
    title: `Project ${id}`,
    state: "development",
    budget: 5000000,
  } as Project;
}

function makeContract(id: string, projectId: string, talentId: string): Contract {
  return {
    id,
    projectId,
    talentId,
    fee: 100000,
    role: "actor",
    backendPercent: 0,
  } as Contract;
}

describe("OpportunitySystem impact processing", () => {
  it("typed CONTRACT_ADDED + PROJECT_CREATED sequence materializes an auction win", () => {
    // The engine emits this sequence when a bid resolves — applying it must
    // insert both the project and its contracts with indexes synchronized.
    const state = makeMockState();
    const contract = makeContract("c1", "p1", "t1");
    const project = makeProject("p1");
    const result = applySingleImpact(
      applySingleImpact(state, {
        type: "PROJECT_CREATED",
        payload: { project },
      } as StateImpact),
      { type: "CONTRACT_ADDED", payload: { contract } } as StateImpact
    );
    expect(result.entities.projects["p1"]).toBeDefined();
    expect(result.entities.contracts["c1"]).toBeDefined();
    expect(result.entities.contractsByProjectId["p1"]).toContain("c1");
    expect(result.entities.contractsByTalentId["t1"]).toContain("c1");
  });
});

