import { describe, it, expect } from "vitest";
import {} from "@/engine/types";
import { advanceWeek } from "@/engine/core/weekAdvance";
import { applyImpacts } from "@/engine/core/impactReducer";
import { initializeGame } from "@/engine/core/gameInit";
import { createMockGameState } from "@/test/factories";

function deepFreeze<T>(obj: T, seen = new WeakSet()): T {
  if (obj && typeof obj === "object" && !seen.has(obj)) {
    seen.add(obj);
    for (const key of Object.keys(obj)) {
      deepFreeze((obj as Record<string, unknown>)[key], seen);
    }
    Object.freeze(obj);
  }
  return obj;
}

describe("Week Advance Pipeline (Target A4)", () => {
  const mockState = createMockGameState({
    week: 1,
  });

  it("should process the week and return a summarized result", () => {
    const { newState, summary } = advanceWeek(mockState);

    expect(newState.week).toBe(2);
    expect(summary.fromWeek).toBe(1);
    expect(summary.toWeek).toBe(2);
    expect(newState).not.toBe(mockState);

    // Ensure entities partition exists in new state
    expect(newState.entities).toBeDefined();
    expect(newState.entities.rivals).toBeDefined();
  });

  it("handles extreme edge case: advancing weeks with an empty pipeline", () => {
    const emptyState = createMockGameState({
      week: 1,
      entities: {
        projects: {},
        releasedProjectIds: [],
        talents: {},
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
    });

    const { newState, summary } = advanceWeek(emptyState);

    expect(newState.week).toBe(2);
    expect(summary.fromWeek).toBe(1);
    expect(summary.toWeek).toBe(2);
    expect(newState.entities.projects).toEqual({});
  });
});

describe("week pipeline purity (T4)", () => {
  it(
    "a representative advanceWeek does not mutate the input GameState",
    { timeout: 120000 },
    () => {
      const state = initializeGame("Purity Studios", "mid-tier", 314159);
      const snapshot = JSON.parse(JSON.stringify(state));
      deepFreeze(state);

      // Any mutation of input state or nested entities throws in strict mode
      // (vitest modules are strict) or silently fails — the JSON comparison
      // after the fact catches either form.
      const result = advanceWeek(state);
      expect(result.newState.week).toBe(state.week + 1);
      expect(JSON.parse(JSON.stringify(state))).toEqual(snapshot);
    }
  );

  it("reducer application does not mutate impact payloads", () => {
    const state = initializeGame("Payload Purity", "mid-tier", 271828);
    const impacts = [
      {
        type: "TALENTS_BATCH_UPDATED" as const,
        payload: {
          updates: Object.keys(state.entities.talents)
            .slice(0, 3)
            .map((talentId) => ({ talentId, update: { prestige: 88 } })),
        },
      },
    ];
    const payloadSnapshot = JSON.parse(JSON.stringify(impacts));
    deepFreeze(impacts);

    const next = applyImpacts(state, impacts as never);
    expect(next).not.toBe(state);
    expect(JSON.parse(JSON.stringify(impacts))).toEqual(payloadSnapshot);
  });

  it("reducer returns fresh objects only along changed paths", () => {
    const state = initializeGame("Fresh Paths", "mid-tier", 161803);
    const rivalBefore = state.entities.rivals;
    const contractsBefore = state.entities.contracts;

    // A prestige-only change must not rebuild unrelated entity maps.
    const next = applyImpacts(state, [
      { type: "PRESTIGE_CHANGED", payload: { amount: 1 } } as never,
    ]);
    expect(next).not.toBe(state);
    expect(next.entities.rivals).toBe(rivalBefore);
    expect(next.entities.contracts).toBe(contractsBefore);
  });
});
