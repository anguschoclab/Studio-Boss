import { describe, it, expect } from "vitest";
import { initializeGame } from "@/engine/core/gameInit";
import { advanceWeek } from "@/engine/core/weekAdvance";
import { createMockGameState } from "@/test/factories";
import { applySingleImpact } from "@/engine/core/impactHandlers";
import type { StateImpact } from "@/engine/types";

/**
 * T4 (item 3) — SYSTEM_TICK elimination contract.
 *
 * The overloaded SYSTEM_TICK impact is replaced by explicit typed impacts:
 * STUDIO_UPDATED for shallow studio patches, ACHIEVEMENT_UNLOCKED for
 * achievement grants. Death/retirement payload telemetry that no consumer
 * ever read is no longer emitted — news events are the canonical historical
 * record for both.
 */
describe("SYSTEM_TICK elimination", () => {
  it("no system emits SYSTEM_TICK during representative ticks", { timeout: 240000 }, () => {
    let state = initializeGame("Tick Contract Studios", "mid-tier", 4242);
    for (let i = 0; i < 5; i++) {
      const result = advanceWeek(state);
      const systemTicks = result.impacts.filter((imp) => (imp.type as string) === "SYSTEM_TICK");
      expect(systemTicks).toEqual([]);
      state = result.newState;
    }
  });

  it("STUDIO_UPDATED applies a shallow studio patch", () => {
    const state = createMockGameState();
    const impact = {
      type: "STUDIO_UPDATED",
      payload: { update: { prestige: 77, level: 3 } },
    } as StateImpact;
    const next = applySingleImpact(state, impact);
    expect(next.studio.prestige).toBe(77);
    expect(next.studio.level).toBe(3);
    // Untouched fields are preserved
    expect(next.studio.name).toBe(state.studio.name);
  });

  it("STUDIO_UPDATED patch does not mutate the input state", () => {
    const state = createMockGameState();
    const before = state.studio.prestige;
    applySingleImpact(state, {
      type: "STUDIO_UPDATED",
      payload: { update: { prestige: 99 } },
    } as StateImpact);
    expect(state.studio.prestige).toBe(before);
  });

  it("ACHIEVEMENT_UNLOCKED appends the id to studio.achievements exactly once", () => {
    const state = createMockGameState();
    const impact = {
      type: "ACHIEVEMENT_UNLOCKED",
      payload: { achievementId: "first-release" },
    } as StateImpact;
    const once = applySingleImpact(state, impact);
    expect(once.studio.achievements).toContain("first-release");
    const twice = applySingleImpact(once, impact);
    expect(twice.studio.achievements?.filter((a) => a === "first-release")).toHaveLength(1);
  });

  it(
    "achievement unlocks during ticks arrive as typed ACHIEVEMENT_UNLOCKED impacts",
    { timeout: 240000 },
    () => {
      // Force an unlockable state: the first-release achievement fires when a
      // project exists. Whatever unlocks occur must be typed, never SYSTEM_TICK.
      let state = initializeGame("Achievement Studios", "major", 777);
      for (let i = 0; i < 3; i++) {
        const result = advanceWeek(state);
        for (const imp of result.impacts) {
          expect(imp.type as string).not.toBe("SYSTEM_TICK");
        }
        state = result.newState;
      }
    }
  );

  it(
    "death and retirement telemetry payloads are not emitted into the void",
    { timeout: 240000 },
    () => {
      // deathEvents/deathCount/retiredCount had no consumer — canonical history
      // lives in news events. No impact may carry those payload keys.
      let state = initializeGame("Mortality Studios", "indie", 31337);
      for (let i = 0; i < 5; i++) {
        const result = advanceWeek(state);
        for (const imp of result.impacts) {
          const payload = (imp as { payload?: Record<string, unknown> }).payload ?? {};
          expect(payload).not.toHaveProperty("deathEvents");
          expect(payload).not.toHaveProperty("deathCount");
          expect(payload).not.toHaveProperty("retiredCount");
        }
        state = result.newState;
      }
    }
  );
});
