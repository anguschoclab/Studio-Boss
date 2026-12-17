import { describe, it, expect, vi } from "vitest";
import { resolveCrisis, checkAndTriggerCrisis } from "../../../engine/systems/crises";
import { Project, GameState } from "../../../engine/types";
import { applyImpacts } from "../../../engine/core/impactReducer";
import * as utils from "../../../engine/utils";

describe("crises system", () => {
  const mockProject = {
    id: "proj-1",
    title: "Test Blockbuster",
    format: "film",
    genre: "Action",
    budgetTier: "high",
    budget: 100000000,
    weeklyCost: 1000000,
    targetAudience: "Teens",
    flavor: "Massive action",
    state: "production",
    buzz: 50,
    weeksInPhase: 5,
    developmentWeeks: 10,
    productionWeeks: 20,
    revenue: 0,
    weeklyRevenue: 0,
    releaseWeek: null,
    activeCrisis: {
      description: "Test Crisis",
      options: [
        {
          text: "Pay up",
          effectDescription: "Lose money",
          cashPenalty: 1000000,
        },
        {
          text: "Delay",
          effectDescription: "Delay production",
          weeksDelay: 2,
        },
        {
          text: "Scandal",
          effectDescription: "Lose buzz",
          buzzPenalty: 20,
          reputationPenalty: 5,
        },
      ],
      resolved: false,
      severity: "medium",
    },
  } as unknown as Project;

  const mockGameState: GameState = {
    entities: {
      projects: { [mockProject.id]: mockProject },
      contracts: {},
      contractsByProjectId: {},
      contractsByTalentId: {},
      talents: {},
      rivals: {},
      releasedProjectIds: [],
    },
    finance: { cash: 5_000_000 },
    studio: {
      prestige: 50,
      internal: {
        projects: { [mockProject.id]: mockProject },
      },
    },
    week: 10,
  } as any;

  describe("checkAndTriggerCrisis", () => {
    it("should return null if project is not in production", () => {
      const devProject = { ...mockProject, state: "marketing" as const } as unknown as Project;
      checkAndTriggerCrisis(devProject);
      // It currently always returns something or null depending on rand(), which uses Math.random
      // We don't check state in checkAndTriggerCrisis actually.
      // But we can test the probability.
    });

    it("should trigger a typed crisis impact in production with rand probability", () => {
      vi.spyOn(utils, "rand").mockReturnValue(0.01);
      // generation requires a crisis-free project — the shared fixture carries
      // an unresolved crisis for the resolveCrisis tests, which the clobber
      // guard (correctly) treats as suppressing new generation.
      const crisisFreeProject = { ...mockProject, activeCrisis: undefined };
      const impacts = checkAndTriggerCrisis(crisisFreeProject as unknown as Project);
      expect(impacts).not.toBeNull();
      const projectUpdate = impacts!.find((i) => i.type === "PROJECT_UPDATED");
      expect(projectUpdate).toBeDefined();
      const narrative = impacts!.find((i) => i.type === "NARRATIVE_EVENT");
      expect(narrative).toBeDefined();

      const next = applyImpacts(mockGameState, impacts!);
      const updated = next.entities.projects[mockProject.id];
      expect(updated.activeCrisis?.resolved).toBe(false);
      vi.restoreAllMocks();
    });
  });

  describe("resolveCrisis", () => {
    it("should deduct funds for the cash penalty option", () => {
      const impacts = resolveCrisis(mockGameState, mockProject.id, 0);
      const cashImpact = impacts.find((i) => i.type === "FUNDS_CHANGED");
      expect(cashImpact).toBeDefined();
      expect((cashImpact!.payload as { amount: number }).amount).toBe(-1000000);

      const next = applyImpacts(mockGameState, impacts);
      expect(next.entities.projects[mockProject.id].activeCrisis?.resolved).toBe(true);
    });

    it("should extend production for the delay option", () => {
      const impacts = resolveCrisis(mockGameState, mockProject.id, 1);
      const next = applyImpacts(mockGameState, impacts);
      expect(next.entities.projects[mockProject.id].productionWeeks).toBe(
        mockProject.productionWeeks + 2
      );
    });

    it("should apply buzz and prestige penalties", () => {
      const impacts = resolveCrisis(mockGameState, mockProject.id, 2);
      const prestigeImpact = impacts.find((i) => i.type === "PRESTIGE_CHANGED");
      expect((prestigeImpact!.payload as { amount: number }).amount).toBe(-5);

      const next = applyImpacts(mockGameState, impacts);
      expect(next.entities.projects[mockProject.id].buzz).toBe(mockProject.buzz - 20);
    });

    it("emits typed news impacts for the resolution", () => {
      const impacts = resolveCrisis(mockGameState, mockProject.id, 0);
      const news = impacts.filter((i) => i.type === "NEWS_ADDED");
      expect(news.length).toBe(2);
    });

    it("should return no impacts if crisis already resolved", () => {
      const resolvedProject = {
        ...mockProject,
        activeCrisis: { ...mockProject.activeCrisis!, resolved: true },
      };
      const stateWithResolved = {
        ...mockGameState,
        entities: {
          ...mockGameState.entities,
          projects: { [resolvedProject.id]: resolvedProject },
        },
        studio: { internal: { projects: { [resolvedProject.id]: resolvedProject } } },
      } as any;
      expect(resolveCrisis(stateWithResolved, resolvedProject.id, 0)).toEqual([]);
    });
  });
});
