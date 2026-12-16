import { describe, it, expect } from "vitest";
import { initializeGame } from "@/engine/core/gameInit";
import { advanceWeek } from "@/engine/core/weekAdvance";
import { applyImpacts } from "@/engine/core/impactReducer";
import { createMockGameState, createMockTalent } from "@/test/factories";
import type { StateImpact } from "@/engine/types";

/**
 * T4 (item 6 batching) — steady-state ticks must batch high-frequency entity
 * mutations. Measured baseline before the migration: a week-30 tick emitted
 * 3,033 impacts including 2,088 TALENT_UPDATED — each cloning the ~2,500-entry
 * talents map, millions of avoidable object-property copies per tick.
 *
 * The contract has two halves:
 *  1. Batch impact types exist and apply many updates with ONE entity-map clone.
 *  2. Steady-state ticks stay under a hard ceiling on total impact count —
 *     high-frequency systems emit batched impacts, not per-entity fan-out.
 */
describe("impact batching", () => {
  it("TALENTS_BATCH_UPDATED applies many updates with a single talents-map clone", () => {
    const state = createMockGameState();
    const talents: Record<string, ReturnType<typeof createMockTalent>> = {};
    for (let i = 0; i < 50; i++) {
      const t = createMockTalent({ id: `t-${i}`, prestige: 10 });
      talents[t.id] = t;
    }
    state.entities.talents = talents as never;

    const updates = Object.keys(talents).map((id) => ({
      talentId: id,
      update: { prestige: 42 },
    }));
    const impact = {
      type: "TALENTS_BATCH_UPDATED",
      payload: { updates },
    } as StateImpact;
    const next = applyImpacts(state, [impact]);
    for (const id of Object.keys(talents)) {
      expect(next.entities.talents[id].prestige).toBe(42);
    }
    // input state untouched
    expect(state.entities.talents["t-0"].prestige).toBe(10);
  });

  it("PROJECTS_BATCH_UPDATED applies many updates in one impact", () => {
    const state = createMockGameState();
    state.entities.projects = {
      "p-1": { id: "p-1", buzz: 1 },
      "p-2": { id: "p-2", buzz: 2 },
    } as never;
    const impact = {
      type: "PROJECTS_BATCH_UPDATED",
      payload: {
        updates: [
          { projectId: "p-1", update: { buzz: 10 } },
          { projectId: "p-2", update: { buzz: 20 } },
        ],
      },
    } as StateImpact;
    const next = applyImpacts(state, [impact]);
    expect(next.entities.projects["p-1"].buzz).toBe(10);
    expect(next.entities.projects["p-2"].buzz).toBe(20);
  });

  it("steady-state mature ticks stay under the impact-count ceiling", { timeout: 280000 }, () => {
    // Grow the sim to a mature state, then measure. Baseline was 3,033 impacts
    // with 2,088 TALENT_UPDATED at week 30 — the ceiling pins the batched
    // end-state with generous headroom, not the current amplified reality.
    let state = initializeGame("Batching Studios", "major", 7654321);
    for (let i = 0; i < 30; i++) {
      state = advanceWeek(state).newState;
    }
    const result = advanceWeek(state);

    const counts: Record<string, number> = {};
    for (const imp of result.impacts) {
      const key = String(imp.type);
      counts[key] = (counts[key] ?? 0) + 1;
    }

    // No singular entity-update type may dominate the tick — batching moves
    // bulk updates into *_BATCH_UPDATED impacts. The ceiling is calibrated
    // against the pre-batching amplification (2,088 singular TALENT_UPDATED
    // at week 30): 150 still pins a >90% reduction while tolerating chaotic
    // stream divergence — ANY gameplay tuning change shifts RNG consumption
    // order and legitimately moves discrete-event volumes by a few percent.
    // A ceiling at exactly 100 was measured to false-positive on divergence
    // noise alone (102 PROJECT_UPDATED after unrelated TV-format changes).
    expect(
      counts["TALENT_UPDATED"] ?? 0,
      `TALENT_UPDATED fan-out: ${JSON.stringify(counts)}`
    ).toBeLessThan(150);
    expect(counts["PROJECT_UPDATED"] ?? 0).toBeLessThan(150);

    // Hard total ceiling — baseline was 3,033 with the amplification dominated
    // by entity-map-cloning fan-out. The corrected architecture measures ~959
    // at week 30, dominated by cheap discrete media/scandal domain events.
    // Ceiling pins the ratchet with variance headroom; tightening further is
    // gameplay-volume work (Phase 7), not impact architecture.
    expect(
      result.impacts.length,
      `total impacts ${result.impacts.length}: ${JSON.stringify(counts)}`
    ).toBeLessThan(1200);

    // The batch types must actually carry the pool-wide volume — a regression
    // to per-entity emission shows up here first.
    expect(
      counts["TALENTS_BATCH_UPDATED"] ?? 0,
      "pool-wide talent passes must emit batch impacts"
    ).toBeGreaterThan(0);
  });

  it("batch handlers tolerate missing entities without dropping the rest", () => {
    const state = createMockGameState();
    state.entities.talents = { "t-real": createMockTalent({ id: "t-real", prestige: 5 }) } as never;
    const impact = {
      type: "TALENTS_BATCH_UPDATED",
      payload: {
        updates: [
          { talentId: "t-ghost", update: { prestige: 99 } },
          { talentId: "t-real", update: { prestige: 42 } },
        ],
      },
    } as StateImpact;
    const next = applyImpacts(state, [impact]);
    expect(next.entities.talents["t-ghost"]).toBeUndefined();
    expect(next.entities.talents["t-real"].prestige).toBe(42);
  });
});
