import { describe, it, expect } from "vitest";
import { GameState, StateImpact, Contract, Project } from "@/engine/types";
import { applySingleImpact } from "@/engine/core/impactHandlers";

function makeMockState(): GameState {
  return {
    week: 1,
    gameSeed: 1,
    tickCount: 0,
    projects: { active: [] },
    game: { currentWeek: 1 },
    finance: { cash: 1_000_000, ledger: [] },
    news: { headlines: [] },
    ip: { vault: [], franchises: {} },
    entities: {
      projects: {},
      talents: {},
      contracts: {},
      contractsByProjectId: {},
      contractsByTalentId: {},
      rivals: {},
    },
    studio: {
      name: "Test Studio",
      id: "PLAYER",
      archetype: "major",
      prestige: 50,
      cash: 1_000_000,
      internal: {
        projects: {},
        contracts: [],
      },
    },
    market: { opportunities: [], buyers: [] },
    industry: {
      rivals: [],
      families: [],
      agencies: [],
      agents: [],
    },
    culture: { genrePopularity: {} },
    history: [],
  } as unknown as GameState;
}

describe("RIVAL_UPDATED deltas", () => {
  it("accumulates stat deltas across multiple impacts to the same rival", () => {
    const state = makeMockState();
    state.entities.rivals["r1"] = {
      id: "r1",
      name: "Rival",
      prestige: 40,
      strength: 50,
      cash: 10_000_000,
    } as GameState["entities"]["rivals"][string];

    let next = applySingleImpact(state, {
      type: "RIVAL_UPDATED",
      payload: { rivalId: "r1", update: {}, deltas: { prestige: -5 } },
    } as StateImpact);
    next = applySingleImpact(next, {
      type: "RIVAL_UPDATED",
      payload: { rivalId: "r1", update: {}, deltas: { prestige: -10, strength: -2 } },
    } as StateImpact);

    expect(next.entities.rivals["r1"].prestige).toBe(25);
    expect(next.entities.rivals["r1"].strength).toBe(48);
  });

  it("applies deltas after update merge and clamps to field bounds", () => {
    const state = makeMockState();
    state.entities.rivals["r1"] = {
      id: "r1",
      name: "Rival",
      prestige: 3,
      strength: 98,
    } as GameState["entities"]["rivals"][string];

    const next = applySingleImpact(state, {
      type: "RIVAL_UPDATED",
      payload: {
        rivalId: "r1",
        update: { prestige: 50 },
        deltas: { prestige: -60, strength: 10 },
      },
    } as StateImpact);

    expect(next.entities.rivals["r1"].prestige).toBe(0);
    expect(next.entities.rivals["r1"].strength).toBe(100);
  });
});

describe("typed handler: CONTRACT_ADDED", () => {
  it("adds contracts to entities.contracts and contractsByProjectId", () => {
    const state = makeMockState();
    const contract: Contract = {
      id: "c1",
      projectId: "p1",
      talentId: "t1",
      fee: 100000,
      role: "actor",
      backendPercent: 0,
    } as Contract;

    const impact = { type: "CONTRACT_ADDED", payload: { contract } } as StateImpact;
    const result = applySingleImpact(state, impact);

    expect(result.entities.contracts["c1"]).toBeDefined();
    expect(result.entities.contracts["c1"].id).toBe("c1");
    expect(result.entities.contractsByProjectId["p1"]).toContain("c1");
    expect(result.entities.contractsByTalentId["t1"]).toContain("c1");
  });
});

describe("typed handler: PROJECT_CREATED", () => {
  it("adds projects to entities.projects", () => {
    const state = makeMockState();
    const project: Project = {
      id: "p1",
      title: "Test Project",
      state: "development",
      budget: 5000000,
    } as Project;

    const impact = { type: "PROJECT_CREATED", payload: { project } } as StateImpact;
    const result = applySingleImpact(state, impact);

    expect(result.entities.projects["p1"]).toBeDefined();
    expect(result.entities.projects["p1"].id).toBe("p1");
  });
});

describe("typed handler: CONTRACT_REMOVED", () => {
  const seedContract = (state: ReturnType<typeof makeMockState>) => {
    const contract: Contract = {
      id: "c1",
      projectId: "p1",
      talentId: "t1",
      fee: 100000,
      role: "actor",
      backendPercent: 0,
    } as Contract;
    state.entities.contracts["c1"] = contract;
    state.entities.contractsByProjectId = { p1: ["c1"] };
    state.entities.contractsByTalentId = { t1: ["c1"] };
    return contract;
  };

  it("removes the contract and keeps both indexes synchronized", () => {
    const state = makeMockState();
    seedContract(state);

    const impact = {
      type: "CONTRACT_REMOVED",
      payload: { projectId: "p1", talentId: "t1" },
    } as StateImpact;
    const result = applySingleImpact(state, impact);

    expect(result.entities.contracts["c1"]).toBeUndefined();
    expect(result.entities.contractsByProjectId["p1"]).toBeUndefined();
    expect(result.entities.contractsByTalentId["t1"]).toBeUndefined();
  });

  it("leaves state unchanged for a non-matching talent", () => {
    const state = makeMockState();
    seedContract(state);

    const impact = {
      type: "CONTRACT_REMOVED",
      payload: { projectId: "p1", talentId: "t99" },
    } as StateImpact;
    const result = applySingleImpact(state, impact);

    expect(result.entities.contracts["c1"]).toBeDefined();
    expect(result.entities.contractsByProjectId["p1"]).toContain("c1");
    expect(result.entities.contractsByTalentId["t1"]).toContain("c1");
  });

  it("does not remove the replacement contract in a swap sequence", () => {
    // Regression pin for the casting-replacement flow: CONTRACT_REMOVED keyed
    // by the OLD talent must not touch the replacement contract keyed by the
    // new talent on the same project.
    const state = makeMockState();
    seedContract(state);

    const replacement: Contract = {
      id: "c2",
      projectId: "p1",
      talentId: "t2",
      fee: 90000,
      role: "actor",
      backendPercent: 0,
    } as Contract;

    const result = applySingleImpact(
      applySingleImpact(state, {
        type: "CONTRACT_REMOVED",
        payload: { projectId: "p1", talentId: "t1" },
      } as StateImpact),
      { type: "CONTRACT_ADDED", payload: { contract: replacement } } as StateImpact
    );

    expect(result.entities.contracts["c1"]).toBeUndefined();
    expect(result.entities.contracts["c2"]).toBeDefined();
    expect(result.entities.contractsByProjectId["p1"]).toEqual(["c2"]);
    expect(result.entities.contractsByTalentId["t2"]).toContain("c2");
  });
});


