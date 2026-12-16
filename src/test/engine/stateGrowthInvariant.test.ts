import { describe, it, expect } from "vitest";
import { initializeGame } from "@/engine/core/gameInit";
import { WeekCoordinator } from "@/engine/services/WeekCoordinator";
import {
  PROMOTION_MEMORY_WEEKS,
  WEEK_SUMMARIES_RETAINED,
} from "@/engine/systems/lifecycle/retentionPolicy";

/**
 * T4 — state growth invariant (Phase 7 item 2).
 *
 * Long-lived generated records must be bounded by the explicit retention
 * policy: marketing promotions expire after their buzz window, expired TV
 * recommendations are pruned, and week summaries compact to a rolling
 * game-year. Unbounded growth is a save-size and tick-cost leak.
 *
 * This test is expensive (multiple simulated years) — it lives in the stress
 * lane rather than the normal unit suite.
 */
describe("state growth invariant", () => {
  it("retention policy constants are sane", () => {
    expect(PROMOTION_MEMORY_WEEKS).toBeGreaterThanOrEqual(4);
    expect(PROMOTION_MEMORY_WEEKS).toBeLessThanOrEqual(16);
    expect(WEEK_SUMMARIES_RETAINED).toBeGreaterThanOrEqual(26);
    expect(WEEK_SUMMARIES_RETAINED).toBeLessThanOrEqual(104);
  });

  it("marketing promotions are bounded across two simulated years", () => {
    let state = initializeGame("GrowthInvariant", "major", 12345);
    for (let week = 1; week <= 60; week++) {
      state = WeekCoordinator.execute(state).newState;
    }
    const marketing = state.relationships.marketingPromotions;
    const appearances = Object.values(marketing.talkShowAppearances);
    const shoots = Object.values(marketing.photoshoots);

    // every retained record is inside the memory window
    for (const a of appearances) {
      expect(state.week - a.week).toBeLessThanOrEqual(PROMOTION_MEMORY_WEEKS);
    }
    for (const p of shoots) {
      expect(state.week - p.week).toBeLessThanOrEqual(PROMOTION_MEMORY_WEEKS);
    }

    // hard ceiling: even at maximum churn the window bounds the count.
    // (week-30 measured churn was ~209+138/week across the pool — the window
    // makes steady-state volume a function of the window, not of game length.)
    expect(appearances.length).toBeLessThan(3000);
    expect(shoots.length).toBeLessThan(2500);
  }, 120_000);

  it("expired unaccepted TV recommendations are pruned", () => {
    let state = initializeGame("GrowthInvariant", "major", 12345);
    for (let week = 1; week <= 40; week++) {
      state = WeekCoordinator.execute(state).newState;
    }
    const recs = Object.values(state.tvRecommendations.recommendations);
    const expiredUnaccepted = recs.filter(
      (r) => state.week > r.expiresWeek && !r.accepted
    );
    expect(expiredUnaccepted).toEqual([]);
  }, 120_000);

  it("week summaries compact to the rolling retention window", () => {
    let state = initializeGame("GrowthInvariant", "major", 12345);
    for (let week = 1; week <= 70; week++) {
      state = WeekCoordinator.execute(state).newState;
    }
    expect(state.weekSummaries.length).toBeLessThanOrEqual(WEEK_SUMMARIES_RETAINED);
    // the retained window is the MOST RECENT summaries — no gaps, no drops of recent history
    if (state.weekSummaries.length > 0) {
      const latest = state.weekSummaries[state.weekSummaries.length - 1];
      expect(latest.toWeek).toBeGreaterThanOrEqual(state.week - 2);
    }
  }, 120_000);

  it("total serialized state plateaus instead of growing linearly", () => {
    let state = initializeGame("GrowthInvariant", "major", 12345);
    const sizeAt = (w: number) => {
      while (state.week < w) {
        state = WeekCoordinator.execute(state).newState;
      }
      return Buffer.byteLength(JSON.stringify(state));
    };
    const week40 = sizeAt(40);
    const week60 = sizeAt(60);
    // twenty additional weeks must not grow the state by more than 25% —
    // pre-retention growth was linear (~230KB/week). Bounded history means
    // steady-state size is a function of the pool, not the calendar.
    expect(week60).toBeLessThan(week40 * 1.25);
  }, 240_000);
});
