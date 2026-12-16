import { describe, it, expect, beforeEach } from "vitest";
import {
  evaluateFilmRating,
  evaluateTvRating,
  evaluateRating,
} from "@/engine/systems/ratings/ratingEvaluation";
import {
  calculateRegionalPenalties,
  evaluateRegionalRatings,
} from "@/engine/systems/ratings/regionalRatings";
import { editForRating } from "@/engine/systems/ratings/ratingEditing";
import { MARKET_CONFIGS } from "@/engine/data/ratingMarkets";
import { Project, GameState, ContentFlag } from "@/engine/types";
import { createMockGameState, createMockProject } from "@/test/factories";

describe("canonical ratingEvaluation", () => {
  it("returns G/TV-G for empty or undefined flags", () => {
    expect(evaluateFilmRating([])).toBe("G");
    expect(evaluateTvRating([])).toBe("TV-G");
    expect(evaluateRating(undefined)).toBe("G");
  });

  it("rates explicit adult content NC-17 / TV-MA", () => {
    expect(evaluateFilmRating(["gore"])).toBe("NC-17");
    expect(evaluateFilmRating(["nudity"])).toBe("NC-17");
    expect(evaluateFilmRating(["sexual_content"])).toBe("NC-17");
    expect(evaluateTvRating(["gore"])).toBe("TV-MA");
  });

  it("rates strong mature combinations R", () => {
    expect(evaluateFilmRating(["violence", "profanity"])).toBe("R");
    expect(evaluateFilmRating(["violence", "drug_use"])).toBe("R");
    expect(evaluateFilmRating(["political"])).toBe("R");
  });

  it("rates moderate content PG-13 / TV-14", () => {
    expect(evaluateFilmRating(["violence"])).toBe("PG-13");
    expect(evaluateFilmRating(["profanity"])).toBe("PG-13");
    expect(evaluateTvRating(["violence"])).toBe("TV-14");
  });

  it("rates mild thematic content PG / TV-PG", () => {
    expect(evaluateFilmRating(["supernatural"])).toBe("PG");
    expect(evaluateFilmRating(["religious"])).toBe("PG");
    expect(evaluateTvRating(["gambling"])).toBe("TV-PG");
  });
});

describe("canonical regionalRatings", () => {
  const projectWith = (flags: ContentFlag[]): Project =>
    ({ ...createMockProject(), contentFlags: flags }) as Project;

  it("returns 1.0 for projects with no content flags", () => {
    expect(calculateRegionalPenalties(projectWith([]))).toBe(1.0);
  });

  it("loses the full box-office share of markets that ban a flag", () => {
    const project = projectWith(["lgbtq_themes"]);
    const bannedShare = Object.values(MARKET_CONFIGS)
      .filter((m) => m.bannedFlags.includes("lgbtq_themes"))
      .reduce((sum, m) => sum + m.boxOfficeSharePct, 0);
    if (bannedShare > 0) {
      expect(calculateRegionalPenalties(project)).toBeCloseTo(1.0 - bannedShare, 5);
    }
  });

  it("applies restriction multipliers for restricted-but-not-banned markets", () => {
    const penalty = calculateRegionalPenalties(projectWith(["violence"]));
    expect(penalty).toBeLessThan(1.0);
    expect(penalty).toBeGreaterThan(0.1);
  });

  it("never returns less than 0.1 even for globally banned content", () => {
    const allFlags: ContentFlag[] = [
      "violence",
      "profanity",
      "nudity",
      "gore",
      "drug_use",
      "political",
      "lgbtq_themes",
      "sexual_content",
      "religious",
      "supernatural",
      "gambling",
    ];
    expect(calculateRegionalPenalties(projectWith(allFlags))).toBeGreaterThanOrEqual(0.1);
  });

  it("evaluates per-market regional ratings for all configured markets", () => {
    const ratings = evaluateRegionalRatings(["gore"], "NC-17");
    expect(ratings).toHaveLength(Object.keys(MARKET_CONFIGS).length);
    for (const r of ratings) {
      expect(r.rating).toBe("NC-17");
    }
  });
});

describe("canonical editForRating", () => {
  let state: GameState;
  beforeEach(() => {
    state = createMockGameState();
  });

  it("is a no-op success when the flag is absent", () => {
    const project = {
      ...createMockProject(),
      contentFlags: ["political" as ContentFlag],
    } as Project;
    const result = editForRating(project, state, "gore");
    expect(result.success).toBe(true);
    expect(result.data?.contentFlags).toEqual(["political"]);
  });

  it("removes the flag, re-evaluates rating, and charges the severity-scaled buzz cost", () => {
    const project = {
      ...createMockProject(),
      contentFlags: ["gore" as ContentFlag],
      rating: "NC-17",
      buzz: 50,
    } as Project;
    const result = editForRating(project, state, "gore");
    expect(result.success).toBe(true);
    expect(result.data?.contentFlags).not.toContain("gore");
    expect(result.data?.rating).toBe("G");
    expect(result.data?.buzz).toBe(50 - 12); // gore is the top severity tier
  });

  it("records a sanitized cut for major flags, enabling later director's cuts", () => {
    const project = {
      ...createMockProject(),
      contentFlags: ["violence" as ContentFlag],
      buzz: 50,
    } as Project;
    const result = editForRating(project, state, "violence");
    expect(result.data?.availableCuts?.some((c) => c.type === "sanitized")).toBe(true);
    expect(result.data?.activeCut).toBe("sanitized");
  });

  it("updates regional ratings after the edit", () => {
    const project = {
      ...createMockProject(),
      contentFlags: ["gore" as ContentFlag],
      buzz: 50,
    } as Project;
    const result = editForRating(project, state, "gore");
    expect(result.data?.regionalRatings).toBeDefined();
    expect(result.data?.regionalRatings?.every((r) => !r.isBanned)).toBe(true);
  });
});
