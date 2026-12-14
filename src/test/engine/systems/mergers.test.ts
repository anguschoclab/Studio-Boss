import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { RandomGenerator } from "@/engine/utils/rng";
import {
  evaluateAcquisitionTarget,
  executeAcquisition,
  executeSabotage,
  executePoach,
} from "../../../engine/systems/mergers";
import { GameState, RivalStudio } from "../../../engine/types";
import { createMockGameState, createMockRival } from "@/test/factories";
import { RegulatorSystem } from "../../../engine/systems/industry/RegulatorSystem";

describe("Mergers and Sabotage System", () => {
  let mockState: GameState;
  let mockTarget: RivalStudio;

  beforeEach(() => {
    mockTarget = createMockRival({
      id: "RIV-1",
      name: "Test Indie Studio",
      archetype: "indie",
      cash: 5_000_000,
      prestige: 20,
      strength: 10,
      isAcquirable: true,
    });

    mockState = createMockGameState({
      week: 10,
      studio: {
        id: "PLR-1",
        name: "Player Studio",
        archetype: "major",
        prestige: 50,
      },
      entities: {
        projects: {},
        talents: {},
        contracts: {},
        rivals: { [mockTarget.id]: mockTarget },
        releasedProjectIds: [],
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
    });

    vi.spyOn(RegulatorSystem, "isBlocked").mockReturnValue({
      blocked: false,
      sharePreview: 10,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("evaluateAcquisitionTarget", () => {
    it("calculates viable acquisition for indie target", () => {
      const result = evaluateAcquisitionTarget(mockTarget, 100_000_000);
      expect(result.viable).toBe(true);
      expect(result.price).toBe(30_000_000);
    });

    it("calculates viable acquisition for major target", () => {
      const majorTarget = createMockRival({ ...mockTarget, archetype: "major" });
      const result = evaluateAcquisitionTarget(majorTarget, 100_000_000);
      expect(result.viable).toBe(true);
      expect(result.price).toBe(50_000_000);
    });

    it("returns not viable if buyer cash is insufficient", () => {
      const result = evaluateAcquisitionTarget(mockTarget, 10_000_000);
      expect(result.viable).toBe(false);
      expect(result.price).toBe(30_000_000);
    });
  });

  describe("executeAcquisition", () => {
    it("returns unmodified state if target ID is invalid", () => {
      const result = executeAcquisition(mockState, "invalid-id", new RandomGenerator(12345));
      expect(result.state).toBe(mockState);
    });

    it("successfully executes acquisition and updates game state", () => {
      const result = executeAcquisition(mockState, mockTarget.id, new RandomGenerator(12345));
      const newState = result.state;

      expect(newState.finance.cash).toBe(100_000_000 - 30_000_000 + 5_000_000);
      expect(Object.keys(newState.entities.rivals)).not.toContain(mockTarget.id);
      expect(newState.studio.prestige).toBe(52);

      expect(result.newsEvents).toHaveLength(1);
      expect(result.newsEvents[0].headline).toContain("absorbs Test Indie Studio");
    });
  });

  describe("executeSabotage", () => {
    it("successfully executes sabotage and generates a rumor", () => {
      const newState = executeSabotage(mockState, mockTarget.id, new RandomGenerator(12345));
      expect(newState.finance.cash).toBe(99_000_000);
      expect(newState.industry.rumors).toHaveLength(1);
    });
  });

  describe("executePoach", () => {
    it("successfully executes poach, stealing strength and boosting prestige", () => {
      const result = executePoach(mockState, mockTarget.id, new RandomGenerator(12345));
      const newState = result.state;
      expect(newState.finance.cash).toBe(97_000_000);
      expect(newState.entities.rivals[mockTarget.id].strength).toBe(5);
      expect(newState.studio.prestige).toBe(55);
      expect(result.newsEvents).toHaveLength(1);
    });
  });
});
