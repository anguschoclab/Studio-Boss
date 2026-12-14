import { describe, it, expect, beforeEach } from "vitest";
import { WeekCoordinator } from "@/engine/services/WeekCoordinator";
import { GameState } from "@/engine/types";

import { createMockGameState, createMockTalent } from "@/test/factories";

describe("WeekCoordinator", () => {
  let state: GameState;

  beforeEach(() => {
    state = createMockGameState();
  });

  it("should execute all filters and return new state", () => {
    const result = WeekCoordinator.execute(state);

    expect(result).toHaveProperty("newState");
    expect(result).toHaveProperty("summary");
    expect(result).toHaveProperty("impacts");
    expect(result.impacts).toBeInstanceOf(Array);
  });

  it("should increment week and tick count", () => {
    const initialWeek = state.week;
    const initialTickCount = state.tickCount || 0;

    const result = WeekCoordinator.execute(state);

    expect(result.newState.week).toBe(initialWeek + 1);
    expect(result.newState.tickCount).toBe(initialTickCount + 1);
  });

  it("should generate impacts from all filters", () => {
    const result = WeekCoordinator.execute(state);

    // Should have impacts from at least some filters
    expect(result.impacts.length).toBeGreaterThan(0);
  });

  it("should include summary modal trigger in impacts", () => {
    const result = WeekCoordinator.execute(state);

    const summaryImpact = result.impacts.find((i) => i.type === "MODAL_TRIGGERED");
    expect(summaryImpact).toBeDefined();
    expect(summaryImpact?.payload.modalType).toBe("SUMMARY");
  });

  it("should update market state based on RNG", () => {
    const result = WeekCoordinator.execute(state);

    expect(result.newState.finance.marketState).toBeDefined();
    expect(result.newState.finance.marketState?.cycle).toBeDefined();
  });

  it("should maintain RNG state", () => {
    const result = WeekCoordinator.execute(state);

    expect(result.newState.rngState).toBeDefined();
    expect(typeof result.newState.rngState).toBe("number");
  });

  it("should preserve event history", () => {
    state.eventHistory = [
      {
        id: "test-event",
        week: 1,
        type: "GENERAL" as const,
        title: "Test Event",
        description: "Test event",
        data: undefined,
      },
    ];

    const result = WeekCoordinator.execute(state);

    expect(result.newState.eventHistory).toBeDefined();
    expect(result.newState.eventHistory?.length).toBeGreaterThan(0);
  });

  it("should produce a valid week summary", () => {
    const result = WeekCoordinator.execute(state);

    expect(result.summary).toBeDefined();
    expect(typeof result.summary).toBe("object");
  });

  it("progresses career stats of talent contracted on projects released this week", () => {
    state.week = 50;
    const project = {
      id: "proj-release",
      title: "Big Hit",
      type: "FILM",
      format: "film",
      state: "released",
      releaseWeek: 51, // the week execute() advances into
      budget: 50_000_000,
      marketingBudget: 0,
      revenue: 250_000_000,
      buzz: 80,
      genre: "Drama",
      weeksInPhase: 1,
    } as unknown as import("@/engine/types").Project;
    const talent = createMockTalent({
      id: "tal-star",
      name: "Star",
      prestige: 40,
      draw: 40,
      fee: 1_000_000,
      momentum: 50,
    });
    const contract = {
      id: "con-1",
      talentId: "tal-star",
      projectId: "proj-release",
    } as unknown as import("@/engine/types").Contract;

    state.entities.projects = { "proj-release": project };
    state.entities.talents = { "tal-star": talent };
    state.entities.contracts = { "con-1": contract };
    state.entities.contractsByProjectId = { "proj-release": ["con-1"] };
    state.entities.contractsByTalentId = { "tal-star": ["con-1"] };

    const result = WeekCoordinator.execute(state);
    const progressed = result.newState.entities.talents["tal-star"];
    expect(progressed.prestige).toBeGreaterThan(40);
    expect(progressed.draw).toBeGreaterThan(40);
    expect(progressed.lastReleaseWeek).toBe(51);
  });

});
