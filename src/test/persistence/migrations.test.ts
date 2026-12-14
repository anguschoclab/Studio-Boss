import { describe, it, expect } from "vitest";
import { migrateSave } from "@/engine/migrations";
import type { GameState } from "@/engine/types";

describe("migrateSave (defensive normalization)", () => {
  // Format-version enforcement lives at the persistence-envelope boundary
  // (saveSchema), not here — see saveSchema.canonical.test.ts for the
  // wrong-version rejection contract.

  it("returns a save with simMemory unchanged (idempotent)", () => {
    const save = {
      week: 1,
      simMemory: { antitrust: { lastActionWeek: 7 } },
    } as unknown as GameState;
    expect(migrateSave(save)).toBe(save);
  });

  it("backfills simMemory on a save missing it", () => {
    const save = { week: 5 } as unknown as GameState;
    const normalized = migrateSave(save);
    expect(normalized.simMemory?.antitrust.lastActionWeek).toBe(-9999);
    expect(normalized.simMemory?.headlessCashStreaks).toEqual({});
    expect(normalized.week).toBe(5);
  });
});
