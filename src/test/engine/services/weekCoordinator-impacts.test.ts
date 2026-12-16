import { describe, it, expect } from "vitest";
import { WeekCoordinator } from "../../../engine/services/WeekCoordinator";
import { createMockGameState, createMockProject } from "@/test/factories";
import type { StateImpact } from "../../../engine/types";

function findImpacts(impacts: StateImpact[], type: string): StateImpact[] {
  return impacts.filter((i) => i.type === type);
}

describe("WeekCoordinator impact types", () => {
  it("emits no MODAL_TRIGGERED — the summary modal is the store adapter's job", () => {
    const state = createMockGameState();
    const { impacts } = WeekCoordinator.execute(state);
    expect(impacts.some((i) => (i.type as string) === "MODAL_TRIGGERED")).toBe(false);
  });

  it("produces DECISION_CREATED GREENLIGHT_DECISION when a project needs greenlight", () => {
    const project = createMockProject({
      id: "proj-gl",
      state: "needs_greenlight" as any,
      ownerId: "player-studio",
    });
    const state = createMockGameState({
      entities: {
        projects: { "proj-gl": project },
        releasedProjectIds: [],
        talents: {},
        contracts: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
        rivals: {},
      },
    });
    const { impacts } = WeekCoordinator.execute(state);
    const decisions = findImpacts(impacts, "DECISION_CREATED");
    const greenlight = decisions.find(
      (i) => (i.payload as { decision: { type: string } }).decision.type === "GREENLIGHT_DECISION"
    );
    expect(greenlight).toBeDefined();
    const decision = (
      greenlight!.payload as { decision: { id: string; payload: { projectId: string } } }
    ).decision;
    expect(decision.payload.projectId).toBe("proj-gl");
    // stable id — weekly re-emission dedupes canonically instead of piling up
    expect(decision.id).toBe("greenlight-proj-gl");
  });

  it("produces PROJECT_UPDATED when a development project has script evolution", () => {
    const project = createMockProject({
      id: "proj-dev",
      state: "development",
      ownerId: "player-studio",
    });
    const state = createMockGameState({
      entities: {
        projects: { "proj-dev": project },
        releasedProjectIds: [],
        talents: {},
        contracts: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
        rivals: {},
      },
    });
    const { impacts } = WeekCoordinator.execute(state);
    const projectUpdates = findImpacts(impacts, "PROJECT_UPDATED");
    const devUpdate = projectUpdates.find(
      (i) => (i.payload as { projectId: string }).projectId === "proj-dev"
    );
    expect(devUpdate).toBeDefined();
  });

  it("produces STUDIO_UPDATED with loans when loans are active", () => {
    const state = createMockGameState({
      studio: {
        id: "player-studio",
        name: "Test Studio",
        archetype: "major",
        prestige: 50,
        ownedPlatforms: [],
        internal: { projectHistory: [], projects: {}, contracts: [] },
        snapshotHistory: [],
        activeCampaigns: {},
        loans: [
          {
            id: "loan-1",
            principal: 100_000_000,
            weeklyPayment: 1_000_000,
            weeksRemaining: 10,
            interestRate: 0.05,
            takenWeek: 1,
          } as any,
        ],
      } as any,
    });
    const { impacts } = WeekCoordinator.execute(state);
    const studioImpacts = findImpacts(impacts, "STUDIO_UPDATED");
    const loansImpact = studioImpacts.find((i) => {
      const update = (i.payload as { update?: Record<string, unknown> }).update;
      return update && update["loans"] !== undefined;
    });
    expect(loansImpact).toBeDefined();
    const loans = (loansImpact!.payload as { update: { loans: unknown[] } }).update["loans"];
    expect(Array.isArray(loans)).toBe(true);
    // The loan with 10 weeks remaining should become 9 after decrement
    expect((loans as { weeksRemaining: number }[]).length).toBe(1);
    expect((loans as { weeksRemaining: number }[])[0].weeksRemaining).toBe(9);
  });
});
