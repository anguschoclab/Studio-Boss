import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  calculateReviewScore,
  simulateWeeklyBoxOffice,
  calculateBoxOfficeRanks,
  BoxOfficeEntry,
  calculateOpeningWeekend,
} from "../../../engine/systems/releaseSimulation";
import { Project, Talent, ActiveCrisis } from "../../../engine/types";
import * as utils from "../../../engine/utils";

const mockProject: Project = {
  id: "proj-1",
  title: "Simulated Project",
  type: "FILM",
  format: "film",
  genre: "Drama",
  budgetTier: "mid",
  budget: 50_000_000,
  weeklyCost: 100_000,
  targetAudience: "General",
  flavor: "Dramatic stuff",
  state: "released",
  buzz: 50,
  weeksInPhase: 1,
  developmentWeeks: 10,
  productionWeeks: 10,
  revenue: 0,
  weeklyRevenue: 0,
  releaseWeek: null,
  accumulatedCost: 0,
  momentum: 50,
  progress: 0,
  activeCrisis: null,
} as Project;

const mockTalent: Talent = {
  id: "t1",
  name: "Star",
  role: "actor",
  roles: ["actor"],
  tier: "A_LIST",
  prestige: 50,
  fee: 1_000_000,
  draw: 50,
  accessLevel: "outsider",
  momentum: 50,
  demographics: { age: 30, gender: "MALE", ethnicity: "White", country: "USA" },
  psychology: { ego: 50, mood: 100, scandalRisk: 0, synergyAffinities: [], synergyConflicts: [] },
} as Talent;

describe("releaseSimulation system", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("calculateReviewScore", () => {
    it("calculates base score clamped between 1 and 100", () => {
      vi.spyOn(utils, "randRange").mockReturnValue(55);
      const score = calculateReviewScore(mockProject, [], undefined);
      expect(score).toBeGreaterThanOrEqual(1);
      expect(score).toBeLessThanOrEqual(100);
    });

    it("applies penalty for active, unresolved crises", () => {
      vi.spyOn(utils, "randRange").mockImplementation((min, max) => (min + max) / 2);
      const crisis: ActiveCrisis = {
        crisisId: "c1",
        triggeredWeek: 1,
        description: "Bad",
        options: [],
        resolved: false,
        severity: "medium",
        haltedProduction: false,
      };

      const baseScore = calculateReviewScore(mockProject, [], undefined);
      const penaltyScore = calculateReviewScore(mockProject, [], crisis);

      expect(penaltyScore).toBeLessThan(baseScore);
    });

    it("ignores absent crises", () => {
      vi.spyOn(utils, "randRange").mockImplementation((min, max) => (min + max) / 2);
      const scoreNoCrisis = calculateReviewScore(mockProject, [], undefined);
      const scoreNullCrisis = calculateReviewScore(mockProject, [], null);

      expect(scoreNoCrisis).toBe(scoreNullCrisis);
    });
  });

  describe("calculateOpeningWeekend", () => {
    it("returns updated project and feedback", () => {
      const { project, feedback } = calculateOpeningWeekend(mockProject, [mockTalent], 50);
      expect(project.revenue).toBeGreaterThan(0);
      expect(feedback).toBeDefined();
    });
  });


  describe("rating economics", () => {
    it("severely restricts theatrical revenue for NC-17 releases", () => {
      vi.spyOn(utils, "randRange").mockReturnValue(1.0);
      const pg13 = { ...mockProject, rating: "PG-13", contentFlags: [] } as Project;
      const nc17 = { ...mockProject, rating: "NC-17", contentFlags: [] } as Project;

      const pg13Result = calculateOpeningWeekend(pg13, [mockTalent], 50);
      const nc17Result = calculateOpeningWeekend(nc17, [mockTalent], 50);

      // NC-17: theaterAccess 0.3 × audienceReach 0.65 → ~19.5% of the PG-13 gross.
      const ratio = (nc17Result.project.revenue || 1) / (pg13Result.project.revenue || 1);
      expect(ratio).toBeLessThan(0.35);
    });

    it("applies regional penalties for content banned in major markets", () => {
      vi.spyOn(utils, "randRange").mockReturnValue(1.0);
      const clean = { ...mockProject, rating: "PG-13", contentFlags: [] } as Project;
      const banned = {
        ...mockProject,
        rating: "R",
        contentFlags: ["lgbtq_themes", "political"],
      } as Project;

      const cleanResult = calculateOpeningWeekend(clean, [mockTalent], 50);
      const bannedResult = calculateOpeningWeekend(banned, [mockTalent], 50);

      const ratio = (bannedResult.project.revenue || 1) / (cleanResult.project.revenue || 1);
      // R rating reach penalty (0.85×0.85) plus lost banned-market share.
      expect(ratio).toBeLessThan(0.65);
    });

    it("falls back to evaluating content flags when no rating is assigned", () => {
      vi.spyOn(utils, "randRange").mockReturnValue(1.0);
      const unrated = { ...mockProject, contentFlags: [] } as Project;
      delete (unrated as Partial<Project>).rating;
      const explicitG = { ...mockProject, rating: "G", contentFlags: [] } as Project;

      const gResult = calculateOpeningWeekend(explicitG, [mockTalent], 50);
      const fallbackResult = calculateOpeningWeekend(unrated, [mockTalent], 50);

      // Empty flags evaluate to G, so the fallback must match explicit G economics.
      expect(fallbackResult.project.revenue).toBeCloseTo(gResult.project.revenue || 0, 0);
    });
  });

  describe("simulateWeeklyBoxOffice", () => {
    it("applies decay based on review score legs", () => {
      // Excellent legs (score > 80) -> 0.8
      const excellentRevenue = simulateWeeklyBoxOffice(mockProject, 2, 90, 1_000_000, 0);
      expect(excellentRevenue).toBe(800_000);

      // Average legs (score > 60) -> 0.7
      const averageRevenue = simulateWeeklyBoxOffice(mockProject, 2, 70, 1_000_000, 0);
      expect(averageRevenue).toBe(700_000);

      // Bad legs (score < 40) -> 0.4
      const badRevenue = simulateWeeklyBoxOffice(mockProject, 2, 30, 100_000, 0);
      expect(badRevenue).toBe(40_000);
    });
  });

  describe("calculateBoxOfficeRanks", () => {
    it("returns correctly sorted ranks map", () => {
      const entries: BoxOfficeEntry[] = [
        { projectId: "p1", studioName: "A", weeklyRevenue: 500 },
        { projectId: "p2", studioName: "B", weeklyRevenue: 1000 },
        { projectId: "p3", studioName: "C", weeklyRevenue: 100 },
      ];

      const ranks = calculateBoxOfficeRanks(entries);
      expect(ranks.get("p2")).toBe(1);
      expect(ranks.get("p1")).toBe(2);
      expect(ranks.get("p3")).toBe(3);
    });
  });
});
