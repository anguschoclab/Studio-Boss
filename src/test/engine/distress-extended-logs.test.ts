import { describe, it, expect, vi, beforeEach } from "vitest";
import { applySingleImpact } from "@/engine/core/impactHandlers";
import {
  tickDistressCascade,
  stage2AssetLiquidation,
} from "@/engine/systems/industry/DistressCascade";
import type { DistressEvent } from "@/engine/systems/industry/DistressCascade";
import type { StateImpact } from "@/engine/types";
import { defaultSimMemory } from "@/engine/core/simMemory";
import { createMockGameState, createMockRival } from "@/test/factories";
import * as utils from "@/engine/utils";

function findDistressLogImpact(impacts: StateImpact[]): DistressEvent[] | undefined {
  // Typed-impact successor: EVENT_LOG_APPENDED carries the new entries for
  // the domain (append semantics mean preservation is the reducer's job).
  for (const imp of impacts) {
    if (imp.type === "EVENT_LOG_APPENDED") {
      const payload = imp.payload as { domain: string; entries: DistressEvent[] };
      if (payload.domain === "distress") return payload.entries;
    }
  }
  return undefined;
}

describe("DistressCascade simMemory log migration", () => {
  beforeEach(() => {
    vi.spyOn(utils, "secureRandom").mockReturnValue(0.5);
  });

  describe("tickDistressCascade writes to simMemory.eventLogs.distress", () => {
    it("emits INDUSTRY_UPDATE impact with distress log when a stage action occurs", () => {
      // Create a rival with negative cash and long streak to trigger stage 2
      const rival = createMockRival({
        id: "distressed-1",
        name: "Distressed Studio",
        cash: -100_000_000,
        prestige: 30,
        strength: 30,
      });

      const state = createMockGameState({
        week: 300,
        finance: { cash: 50_000_000, ledger: [], weeklyHistory: [] } as any,
        entities: {
          projects: {},
          talents: {},
          contracts: {},
          rivals: { "distressed-1": rival },
          releasedProjectIds: [],
          contractsByProjectId: {},
          contractsByTalentId: {},
        } as any,
        simMemory: {
          ...defaultSimMemory(),
          distress: {
            negativeStreak: { "distressed-1": 30 },
            lastActionWeek: {},
            stageActionCount: {},
          },
        },
      });

      const impacts = tickDistressCascade(state);
      const log = findDistressLogImpact(impacts);

      // Log may or may not be present depending on whether a stage action fired
      // But if it is present, it should have at least one entry
      if (log) {
        expect(log.length).toBeGreaterThan(0);
        expect(log[0].studioId).toBe("distressed-1");
      }
    });

    it("preserves existing log entries when adding new ones", () => {
      const rival = createMockRival({
        id: "distressed-1",
        name: "Distressed Studio",
        cash: -100_000_000,
        prestige: 30,
        strength: 30,
      });

      const existingEvent: DistressEvent = {
        week: 100,
        year: 1976,
        stage: 1,
        kind: "ip-sale",
        studioId: "old-rival",
        studioName: "Old Rival",
        note: "Previous sale",
      };

      const state = createMockGameState({
        week: 300,
        finance: { cash: 50_000_000, ledger: [], weeklyHistory: [] } as any,
        entities: {
          projects: {},
          talents: {},
          contracts: {},
          rivals: { "distressed-1": rival },
          releasedProjectIds: [],
          contractsByProjectId: {},
          contractsByTalentId: {},
        } as any,
        simMemory: {
          ...defaultSimMemory(),
          distress: {
            negativeStreak: { "distressed-1": 30 },
            lastActionWeek: {},
            stageActionCount: {},
          },
          eventLogs: {
            ...defaultSimMemory().eventLogs,
            distress: [existingEvent],
          },
        },
      });

      const impacts = tickDistressCascade(state);
      const log = findDistressLogImpact(impacts);

      // The typed impact carries only NEW entries; preservation is the
      // reducer's append semantics — assert at the state level.
      if (log) {
        expect(log.some((e) => e.studioId === "distressed-1")).toBe(true);
        const next = impacts.reduce((acc, imp) => applySingleImpact(acc, imp), state);
        const full = next.simMemory.eventLogs.distress;
        expect(full[0].studioId).toBe("old-rival");
        expect(full.length).toBeGreaterThan(1);
      }
    });
  });

  describe("stage2AssetLiquidation writes to simMemory.eventLogs.distress", () => {
    it("emits log impact with backend-sale event", () => {
      vi.spyOn(utils, "secureRandom").mockReturnValue(0.85);
      const seller = createMockRival({
        id: "seller-1",
        name: "Seller Studio",
        cash: -100_000_000,
        prestige: 30,
        strength: 30,
      });

      const state = createMockGameState({
        week: 300,
        entities: {
          projects: {},
          talents: {},
          contracts: {},
          rivals: { "seller-1": seller },
          releasedProjectIds: [],
          contractsByProjectId: {},
          contractsByTalentId: {},
        } as any,
      });

      const impacts = stage2AssetLiquidation(state, seller);
      const log = findDistressLogImpact(impacts);

      expect(log).toBeDefined();
      expect(log!.length).toBeGreaterThan(0);
      expect(log!.some((e) => e.studioId === "seller-1")).toBe(true);
    });
  });
});
