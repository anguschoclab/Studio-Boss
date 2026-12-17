import { describe, it, expect } from "vitest";
import { generateScandals, advanceScandals } from "@/engine/systems/scandals";
import { RandomGenerator } from "@/engine/utils/rng";
import {
  createMockGameState,
  createMockTalent,
  createMockContract,
  createMockProject,
} from "@/test/factories";
import { GameState, Scandal } from "@/engine/types";

function stateWithScandalFuel(
  projectOverrides: { ownerId?: string } | undefined,
  scandalRisk = 95
): GameState {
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
    ...projectOverrides,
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

// Scan seeds for one that actually triggers a scandal for TAL-1.
function seedWithScandal(state: GameState): {
  seed: number;
  impacts: ReturnType<typeof generateScandals>;
} {
  for (let seed = 1; seed < 2000; seed++) {
    const impacts = generateScandals(state, new RandomGenerator(seed));
    if (impacts.some((i) => i.type === "SCANDAL_ADDED")) {
      return { seed, impacts };
    }
  }
  throw new Error("no seed produced a scandal — generation may be broken");
}

describe("canonical generateScandals", () => {
  it("is deterministic for the same seed and state", () => {
    const state = stateWithScandalFuel(undefined);
    const a = generateScandals(state, new RandomGenerator(7));
    const b = generateScandals(state, new RandomGenerator(7));
    expect(a).toEqual(b);
  });

  it("emits typed SCANDAL_ADDED with a non-empty bard headline", () => {
    const state = stateWithScandalFuel(undefined);
    const { impacts } = seedWithScandal(state);
    const added = impacts.find((i) => i.type === "SCANDAL_ADDED");
    expect(added).toBeDefined();
    expect(added?.payload?.scandal?.talentId).toBe("TAL-1");

    const news = impacts.find((i) => i.type === "NEWS_ADDED");
    expect(news).toBeDefined();
    expect(typeof news?.payload?.headline).toBe("string");
    expect(news?.payload?.headline?.length).toBeGreaterThan(0);
  });

  it("triggers a crisis modal for talent attached to a player project", () => {
    const state = stateWithScandalFuel(undefined); // no ownerId -> legacy player project
    const { impacts } = seedWithScandal(state);
    const modal = impacts.find((i) => i.type === "DECISION_CREATED");
    expect(modal).toBeDefined();

    const update = impacts.find((i) => i.type === "PROJECT_UPDATED");
    expect(update?.payload?.projectId).toBe("PRJ-1");
  });

  it("does NOT trigger player-facing crises for rival-owned projects", () => {
    const state = stateWithScandalFuel({ ownerId: "rival-99" });
    for (let seed = 1; seed < 300; seed++) {
      const impacts = generateScandals(state, new RandomGenerator(seed));
      expect(impacts.some((i) => i.type === "DECISION_CREATED")).toBe(false);
      expect(impacts.some((i) => i.type === "PROJECT_UPDATED")).toBe(false);
    }
  });
});

describe("canonical advanceScandals", () => {
  const makeState = (scandals: Scandal[], extra: Partial<GameState> = {}): GameState =>
    createMockGameState({
      industry: { ...createMockGameState().industry, scandals },
      ...extra,
    } as Partial<GameState>);

  const scandal: Scandal = {
    id: "s1",
    talentId: "t1",
    severity: 50,
    type: "legal",
    weeksRemaining: 3,
  };

  it("decrements weeksRemaining through a batched SCANDAL_UPDATED impact", () => {
    const impacts = advanceScandals(makeState([scandal]));
    const update = impacts.find((i) => i.type === "SCANDAL_UPDATED");
    expect((update?.payload as { scandalUpdates: unknown[] })?.scandalUpdates?.[0]).toEqual({
      scandalId: "s1",
      update: { weeksRemaining: 2 },
    });
  });

  it("removes scandals expiring this week", () => {
    const impacts = advanceScandals(makeState([{ ...scandal, weeksRemaining: 1 }]));
    expect(impacts.some((i) => i.type === "SCANDAL_REMOVED" && i.payload?.scandalId === "s1")).toBe(
      true
    );
  });

  it("penalizes player-project buzz while a scandal is active, including its final week", () => {
    const talent = createMockTalent({ id: "t1" });
    const contract = createMockContract({ id: "c1", talentId: "t1", projectId: "p1" });
    const project = createMockProject({ id: "p1", buzz: 50 });
    const state = makeState([{ ...scandal, weeksRemaining: 1 }], {
      entities: {
        ...createMockGameState().entities,
        talents: { t1: talent },
        contracts: { c1: contract },
        contractsByTalentId: { t1: ["c1"] },
        projects: { p1: project },
      },
    } as Partial<GameState>);
    const impacts = advanceScandals(state);
    const buzzHit = impacts.find(
      (i) => i.type === "PROJECT_UPDATED" && i.payload?.projectId === "p1"
    );
    expect(buzzHit).toBeDefined();
    expect((buzzHit?.payload as { update: { buzz: number } })?.update?.buzz).toBe(48);
  });

  it("does not penalize rival-owned projects", () => {
    const talent = createMockTalent({ id: "t1" });
    const contract = createMockContract({ id: "c1", talentId: "t1", projectId: "p1" });
    const project = createMockProject({ id: "p1", buzz: 50, ownerId: "rival-1" });
    const state = makeState([scandal], {
      entities: {
        ...createMockGameState().entities,
        talents: { t1: talent },
        contracts: { c1: contract },
        contractsByTalentId: { t1: ["c1"] },
        projects: { p1: project },
      },
    } as Partial<GameState>);
    const impacts = advanceScandals(state);
    expect(impacts.some((i) => i.type === "PROJECT_UPDATED")).toBe(false);
  });
});
