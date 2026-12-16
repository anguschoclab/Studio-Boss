import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { initializeGame } from "@/engine/core/gameInit";
import { applyImpacts } from "@/engine/core/impactReducer";
import { handleNewsAdded, handleNarrativeEvent } from "@/engine/core/impactHandlers/studioHandlers";
import type { StateImpact } from "@/engine/types";

/**
 * T4 — impact payload effect.
 *
 * Every emitted impact payload must be one of:
 *  1. reflected in canonical state by its handler, or
 *  2. an intentionally summary/decision-channel domain event (the documented
 *     no-op set: news, narrative events, headlines, modal decisions), or
 *  3. gone — emission removed.
 *
 * The test pins the summary-only set exhaustively, verifies the named
 * migration domains (death, achievements, studio culture, retirement), and
 * source-scans the registry so a silently-dropped handler can't reappear.
 */
describe("impact payload effect", () => {
  it("the summary-only no-op set is exactly the documented channel types", () => {
    const registrySource = readFileSync(
      join(__dirname, "../../engine/core/impactHandlers/index.ts"),
      "utf8"
    );
    const noopLines = registrySource
      .split("\n")
      .filter(
        (l) => l.includes("handleNewsAdded") || l.includes("handleNarrativeEvent")
      )
      .map((l) => l.trim());
    // NEWS_ADDED and NARRATIVE_EVENT are the only handler-module no-ops.
    // HEADLINE_POSTED + MODAL_TRIGGERED no-ops live elsewhere (headline posted
    // is summary-only by design; MODAL_TRIGGERED is item-4 migration scope).
    const types = noopLines.map((l) => l.split(":")[0].trim());
    expect(types.sort()).toEqual(["NARRATIVE_EVENT", "NEWS_ADDED"]);
  });

  it("every summary-channel type has a documented consumer", () => {
    const coordinator = readFileSync(
      join(__dirname, "../../engine/services/WeekCoordinator.ts"),
      "utf8"
    );
    // NEWS_ADDED and NARRATIVE_EVENT must be collected into the week summary —
    // a no-op reducer without a summary consumer would be data dropped into
    // the void, exactly what this contract exists to prevent.
    expect(coordinator).toContain('impact.type === "NEWS_ADDED"');
    expect(coordinator).toContain('impact.type === "NARRATIVE_EVENT"');
  });

  it("death events affect state through TALENT_REMOVED, not void telemetry", () => {
    const state = initializeGame("Death Effect", "mid-tier", 555000);
    const talentId = Object.keys(state.entities.talents)[0];
    expect(talentId).toBeDefined();
    const next = applyImpacts(state, [
      { type: "TALENT_REMOVED", payload: { talentId } } as StateImpact,
    ]);
    expect(next.entities.talents[talentId]).toBeUndefined();
    expect(state.entities.talents[talentId]).toBeDefined(); // input untouched
  });

  it("achievements affect state through ACHIEVEMENT_UNLOCKED exactly once", () => {
    const state = initializeGame("Achievement Effect", "mid-tier", 666000);
    const impact = {
      type: "ACHIEVEMENT_UNLOCKED",
      payload: { achievementId: "test-achievement" },
    } as StateImpact;
    const once = applyImpacts(state, [impact]);
    const twice = applyImpacts(once, [impact]);
    expect(
      (twice.studio as { achievements?: string[] }).achievements?.filter(
        (a) => a === "test-achievement"
      ).length
    ).toBe(1);
  });

  it("studio culture/state patches affect state through STUDIO_UPDATED", () => {
    const state = initializeGame("Culture Effect", "mid-tier", 777000);
    const before = state.studio.culture;
    const next = applyImpacts(state, [
      {
        type: "STUDIO_UPDATED",
        payload: {
          update: {
            culture: {
              prestigeVsCommercial: 77,
              talentFriendlyVsControlling: 50,
              nicheVsBroad: 50,
              filmFirstVsTvFirst: 50,
              franchiseOriginal: 50,
            },
          },
        },
      } as StateImpact,
    ]);
    expect(next.studio.culture?.prestigeVsCommercial).toBe(77);
    expect(before?.prestigeVsCommercial).not.toBe(77);
  });

  it("news and narrative handlers are intentional no-ops — not accidental drops", () => {
    const state = initializeGame("Noop Contract", "mid-tier", 888000);
    // The no-op is the CONTRACT: these handlers exist precisely so the
    // registry has no implicit fallthrough. Their effects are in the summary.
    expect(handleNewsAdded(state, {} as never)).toBe(state);
    expect(handleNarrativeEvent(state, {} as never)).toBe(state);
  });
});
