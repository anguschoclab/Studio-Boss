import { describe, it, expect, vi, beforeEach } from "vitest";
import { tickAntitrust, isAcquirerBlockedByAntitrust } from "@/engine/systems/industry/Antitrust";
import { createMockGameState, createMockRival } from "@/test/factories";
import { defaultSimMemory } from "@/engine/core/simMemory";

import * as utils from "@/engine/utils";

const mockRng = {
  next: () => 0.001,
  uuid: (prefix: string) => `${prefix}-test`,
  pick: <T>(arr: T[]): T => arr[0],
} as never;

function makeRivalDict(count: number, cash: number): Record<string, any> {
  const dict: Record<string, any> = {};
  for (let i = 0; i < count; i++) {
    dict[`rival-${i}`] = createMockRival({
      id: `rival-${i}`,
      name: `Rival ${i}`,
      cash,
      strength: 50,
    });
  }
  return dict;
}

describe("Antitrust System", () => {
  beforeEach(() => {
  });

  describe("computeConcentration (via tickAntitrust)", () => {
    it("returns empty impacts when not dominant", () => {
      const state = createMockGameState({
        week: 300,
        finance: { cash: 50_000_000, ledger: [], weeklyHistory: [] } as any,
        entities: {
          projects: {},
          talents: {},
          contracts: {},
          rivals: makeRivalDict(6, 50_000_000),
        } as any,
      });

      const impacts = tickAntitrust(state, mockRng);
      expect(impacts).toHaveLength(0);
    });

    it("returns empty impacts when positiveCount < MIN_POSITIVE_COUNT (5)", () => {
      const rivals = makeRivalDict(3, 50_000_000);
      const state = createMockGameState({
        week: 300,
        finance: { cash: 500_000_000, ledger: [], weeklyHistory: [] } as any,
        entities: { projects: {}, talents: {}, contracts: {}, rivals } as any,
      });

      const impacts = tickAntitrust(state, mockRng);
      expect(impacts).toHaveLength(0);
    });

    it("returns empty impacts during cooldown period", () => {
      const rivals = makeRivalDict(6, 10_000_000);
      const state = createMockGameState({
        week: 300,
        finance: { cash: 500_000_000, ledger: [], weeklyHistory: [] } as any,
        entities: { projects: {}, talents: {}, contracts: {}, rivals } as any,
      });

      // First call triggers an action (secureRandom returns 0.001 ≤ 0.005)
      tickAntitrust(state, mockRng);
      // Second call should be blocked by cooldown (260 weeks) — simMemory carries lastActionWeek
      const impacts2 = tickAntitrust(
        {
          ...state,
          week: 301,
          simMemory: { ...defaultSimMemory(), antitrust: { lastActionWeek: 300 } },
        },
        mockRng
      );
      expect(impacts2).toHaveLength(0);
    });

    it("produces divestiture impacts when single entity is dominant", () => {
      const rivals = makeRivalDict(6, 10_000_000);
      const dominantRival = createMockRival({
        id: "dominant-1",
        name: "Mega Corp",
        cash: 2_000_000_000,
        strength: 90,
      });
      rivals["dominant-1"] = dominantRival;

      const state = createMockGameState({
        week: 300,
        finance: { cash: 50_000_000, ledger: [], weeklyHistory: [] } as any,
        entities: { projects: {}, talents: {}, contracts: {}, rivals } as any,
      });

      const impacts = tickAntitrust(state, mockRng);
      // The spinoff rival arrives as a typed RIVAL_ADDED impact.
      const hasRivalAdded = impacts.some((i) => i.type === "RIVAL_ADDED");
      const hasLeaderDebit = impacts.some(
        (i) =>
          i.type === "FINANCE_TRANSACTION" &&
          (i.payload as { targetId?: string }).targetId === "dominant-1"
      );
      const hasNews = impacts.some((i) => i.type === "NEWS_ADDED");
      expect(hasRivalAdded).toBe(true);
      expect(hasLeaderDebit).toBe(true);
      expect(hasNews).toBe(true);
    });

    it("produces fine impacts (FUNDS_CHANGED) when player is the dominant entity", () => {
      const rivals = makeRivalDict(6, 10_000_000);
      const state = createMockGameState({
        week: 300,
        finance: { cash: 2_000_000_000, ledger: [], weeklyHistory: [] } as any,
        studio: {
          id: "PLAYER",
          name: "Player",
          archetype: "major",
          prestige: 50,
          internal: { projectHistory: [], firstLookDeals: [] },
        } as any,
        entities: { projects: {}, talents: {}, contracts: {}, rivals } as any,
      });

      const impacts = tickAntitrust(state, mockRng);
      const hasFundsChanged = impacts.some((i) => i.type === "FUNDS_CHANGED");
      const hasNews = impacts.some((i) => i.type === "NEWS_ADDED");
      expect(hasFundsChanged).toBe(true);
      expect(hasNews).toBe(true);
    });

    it("handles empty rivals dict gracefully", () => {
      const state = createMockGameState({
        week: 300,
        finance: { cash: 50_000_000, ledger: [], weeklyHistory: [] } as any,
        entities: { projects: {}, talents: {}, contracts: {}, rivals: {} } as any,
      });

      const impacts = tickAntitrust(state, mockRng);
      expect(impacts).toHaveLength(0);
    });

    it("handles null/undefined rivals gracefully", () => {
      const state = createMockGameState({
        week: 300,
        finance: { cash: 50_000_000, ledger: [], weeklyHistory: [] } as any,
        entities: { projects: {}, talents: {}, contracts: {}, rivals: undefined as any } as any,
      });

      expect(() => tickAntitrust(state, mockRng)).not.toThrow();
    });
  });

  describe("isAcquirerBlockedByAntitrust", () => {
    it("returns true when acquirer is on block list and week < untilWeek", () => {
      const state = createMockGameState({
        simMemory: {
          ...defaultSimMemory(),
          antitrustBlockList: [{ acquirerId: "rival-1", untilWeek: 200 }],
        },
      });
      expect(isAcquirerBlockedByAntitrust(state, "rival-1", 100)).toBe(true);
    });

    it("returns false when block has expired", () => {
      const state = createMockGameState({
        simMemory: {
          ...defaultSimMemory(),
          antitrustBlockList: [{ acquirerId: "rival-1", untilWeek: 200 }],
        },
      });
      expect(isAcquirerBlockedByAntitrust(state, "rival-1", 250)).toBe(false);
    });

    it("returns false when acquirer not on list", () => {
      const state = createMockGameState({
        simMemory: {
          ...defaultSimMemory(),
          antitrustBlockList: [{ acquirerId: "rival-1", untilWeek: 200 }],
        },
      });
      expect(isAcquirerBlockedByAntitrust(state, "rival-2", 100)).toBe(false);
    });
  });
});
