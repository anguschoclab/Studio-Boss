import { describe, it, expect, beforeEach } from "vitest";
import { evaluateFranchiseHubs } from "@/engine/systems/ip/franchiseCoordinator";
import { applyImpacts } from "@/engine/core/impactReducer";
import { createMockGameState, createMockProject, createMockIPAsset } from "@/test/factories";
import { GameState, Franchise, StateImpact } from "@/engine/types";
import { RandomGenerator } from "@/engine/utils/rng";

function apply(state: GameState, impacts: StateImpact[]): GameState {
  return applyImpacts(state, impacts);
}

describe("canonical evaluateFranchiseHubs (impact-based, seeded)", () => {
  let state: GameState;

  beforeEach(() => {
    state = createMockGameState({ week: 100 });
    state.ip.franchises = {};
    state.ip.vault = [];
  });

  const breakout = (overrides: Record<string, unknown> = {}) =>
    createMockProject({
      id: "proj-breakout",
      title: "Breakout Hit",
      state: "released",
      revenue: 100_000_000,
      budget: 50_000_000,
      franchiseId: undefined,
      releaseWeek: 100,
      ...overrides,
    });

  it("returns no impacts for empty projects array", () => {
    expect(evaluateFranchiseHubs(state, [], new RandomGenerator(1))).toEqual([]);
  });

  it("is deterministic for the same seed", () => {
    const p = breakout();
    state.entities.projects = { [p.id]: p };
    const a = evaluateFranchiseHubs(state, [p], new RandomGenerator(42));
    const b = evaluateFranchiseHubs(state, [p], new RandomGenerator(42));
    expect(a).toEqual(b);
  });

  it("creates a franchise through typed impacts for breakout projects", () => {
    const p = breakout();
    state.entities.projects = { [p.id]: p };

    const impacts = evaluateFranchiseHubs(state, [p], new RandomGenerator(42));
    const franchiseImpact = impacts.find((i) => i.type === "FRANCHISE_UPDATED");
    expect(franchiseImpact).toBeDefined();

    const next = apply(state, impacts);
    const franchises = Object.values(next.ip.franchises);
    expect(franchises.length).toBe(1);
    expect(franchises[0].name).toBe("Breakout Hit");
    expect(franchises[0].audienceLoyalty).toBe(50);
    expect(franchises[0].relevanceScore).toBe(100);
    expect(franchises[0].assetIds).toContain("ip-proj-breakout");

    // Project is linked back to its new franchise.
    expect(next.entities.projects[p.id].franchiseId).toBe(franchises[0].id);
  });

  it("does not create franchises for non-breakout projects", () => {
    const p = breakout({ revenue: 10_000_000 });
    state.entities.projects = { [p.id]: p };
    const impacts = evaluateFranchiseHubs(state, [p], new RandomGenerator(42));
    expect(impacts).toEqual([]);
  });

  const existingFranchise = (overrides: Partial<Franchise> = {}): Franchise => ({
    id: "hub-existing",
    name: "Existing Universe",
    relevanceScore: 80,
    fatigueLevel: 0.2,
    audienceLoyalty: 60,
    totalEquity: 5_000_000,
    synergyMultiplier: 1.2,
    assetIds: ["ip-proj-old"],
    activeProjectIds: [],
    lastReleaseWeeks: [50],
    creationWeek: 10,
    ...overrides,
  });

  it("maintains existing franchises: links asset, raises synergy, recomputes equity", () => {
    const franchise = existingFranchise();
    const newProject = createMockProject({
      id: "proj-new",
      title: "New Sequel",
      state: "released",
      revenue: 80_000_000,
      budget: 50_000_000,
      franchiseId: "hub-existing",
      releaseWeek: 100,
    });
    state.ip.franchises = { "hub-existing": franchise };
    state.ip.vault = [
      createMockIPAsset({ id: "ip-proj-old", originalProjectId: "proj-old" }),
      createMockIPAsset({ id: "ip-proj-new", originalProjectId: "proj-new" }),
    ];
    state.entities.projects = { "proj-new": newProject };

    const impacts = evaluateFranchiseHubs(state, [newProject], new RandomGenerator(42));
    const next = apply(state, impacts);
    const updated = next.ip.franchises["hub-existing"];

    expect(updated.assetIds).toContain("ip-proj-new");
    expect(updated.assetIds).toContain("ip-proj-old");
    expect(updated.synergyMultiplier).toBeCloseTo(1.3, 5);
    expect(updated.totalEquity).toBeGreaterThan(0);
    expect(updated.lastReleaseWeeks).toContain(100);
  });

  it("skips duplicate asset links", () => {
    const franchise = existingFranchise({ id: "hub-dup", assetIds: ["ip-proj-dup"] });
    const project = createMockProject({
      id: "proj-dup",
      state: "released",
      revenue: 80_000_000,
      budget: 50_000_000,
      franchiseId: "hub-dup",
      releaseWeek: 100,
    });
    state.ip.franchises = { "hub-dup": franchise };
    state.ip.vault = [createMockIPAsset({ id: "ip-proj-dup", originalProjectId: "proj-dup" })];
    state.entities.projects = { "proj-dup": project };

    const impacts = evaluateFranchiseHubs(state, [project], new RandomGenerator(42));
    expect(impacts).toEqual([]);
  });

  it("boosts relevance on hits and cuts it on flops", () => {
    const franchise = existingFranchise();
    const hit = createMockProject({
      id: "proj-hit",
      state: "released",
      revenue: 200_000_000,
      budget: 50_000_000,
      franchiseId: "hub-existing",
      releaseWeek: 100,
    });
    state.ip.franchises = { "hub-existing": franchise };
    state.ip.vault = [createMockIPAsset({ id: "ip-proj-hit", originalProjectId: "proj-hit" })];
    state.entities.projects = { "proj-hit": hit };

    const nextHit = apply(state, evaluateFranchiseHubs(state, [hit], new RandomGenerator(42)));
    expect(nextHit.ip.franchises["hub-existing"].relevanceScore).toBe(90);

    // Flop: revenue < budget, no prestige
    const flopState = createMockGameState({ week: 100 });
    flopState.ip.franchises = { "hub-existing": existingFranchise() };
    const flop = createMockProject({
      id: "proj-flop",
      state: "released",
      revenue: 10_000_000,
      budget: 90_000_000,
      franchiseId: "hub-existing",
      releaseWeek: 100,
    });
    flopState.ip.vault = [
      createMockIPAsset({ id: "ip-proj-flop", originalProjectId: "proj-flop" }),
    ];
    flopState.entities.projects = { "proj-flop": flop };

    const nextFlop = apply(
      flopState,
      evaluateFranchiseHubs(flopState, [flop], new RandomGenerator(42))
    );
    expect(nextFlop.ip.franchises["hub-existing"].relevanceScore).toBe(70);
  });

  it("rewards long-dormant franchise revivals with loyalty gains", () => {
    // Last release 8 years ago (416 weeks), now a hit revives it.
    const franchise = existingFranchise({
      lastReleaseWeeks: [100 - 8 * 52],
      audienceLoyalty: 40,
    });
    const revival = createMockProject({
      id: "proj-revival",
      state: "released",
      revenue: 200_000_000,
      budget: 50_000_000,
      franchiseId: "hub-existing",
      releaseWeek: 100,
    });
    state.ip.franchises = { "hub-existing": franchise };
    state.ip.vault = [
      createMockIPAsset({ id: "ip-proj-revival", originalProjectId: "proj-revival" }),
    ];
    state.entities.projects = { "proj-revival": revival };

    const next = apply(state, evaluateFranchiseHubs(state, [revival], new RandomGenerator(42)));
    const updated = next.ip.franchises["hub-existing"];
    expect(updated.audienceLoyalty).toBeGreaterThan(40);
    expect(updated.synergyMultiplier).toBeGreaterThan(1.3); // temporal bonus beyond base +0.1
  });

  it("penalizes oversaturated franchises with loyalty loss", () => {
    const franchise = existingFranchise({
      activeProjectIds: ["a", "b", "c"],
      audienceLoyalty: 60,
      lastReleaseWeeks: [99], // recent — no temporal effects
    });
    const sequel = createMockProject({
      id: "proj-seq",
      state: "released",
      revenue: 60_000_000,
      budget: 50_000_000,
      franchiseId: "hub-existing",
      releaseWeek: 100,
    });
    state.ip.franchises = { "hub-existing": franchise };
    state.ip.vault = [createMockIPAsset({ id: "ip-proj-seq", originalProjectId: "proj-seq" })];
    state.entities.projects = { "proj-seq": sequel };

    const next = apply(state, evaluateFranchiseHubs(state, [sequel], new RandomGenerator(42)));
    expect(next.ip.franchises["hub-existing"].audienceLoyalty).toBeLessThan(60);
  });
});
