import { describe, it, expect, vi, beforeEach } from "vitest";
import { applySingleImpact } from "@/engine/core/impactHandlers";
import { tickConsolidation } from "@/engine/systems/industry/ConsolidationEngine";
import type { ConsolidationEvent } from "@/engine/systems/industry/ConsolidationEngine";
import { RegulatorSystem } from "@/engine/systems/industry/RegulatorSystem";
import type { StateImpact } from "@/engine/types";
import { defaultSimMemory } from "@/engine/core/simMemory";
import { createMockGameState, createMockRival } from "@/test/factories";
import * as utils from "@/engine/utils";

function findConsolidationLogImpact(impacts: StateImpact[]): ConsolidationEvent[] | undefined {
  // Typed-impact successor: EVENT_LOG_APPENDED carries the new entries for
  // the domain (append semantics mean preservation is the reducer's job).
  for (const imp of impacts) {
    if (imp.type === "EVENT_LOG_APPENDED") {
      const payload = imp.payload as { domain: string; entries: ConsolidationEvent[] };
      if (payload.domain === "consolidation") return payload.entries;
    }
  }
  return undefined;
}

describe("ConsolidationEngine simMemory log migration", () => {
  beforeEach(() => {
    // Single ambient stream post-consolidation: 0.3 both passes the 0.2
    // skip-check and selects the strategic path (roll < 0.5) — reproducing
    // the original split-mock semantics exactly.
    vi.spyOn(utils, "rand").mockReturnValue(0.3);
    vi.spyOn(RegulatorSystem, "isBlocked").mockReturnValue({ blocked: false, sharePreview: 0 });
  });

  it("writes simMemory.eventLogs.consolidation via INDUSTRY_UPDATE impact on strategic M&A", () => {
    const acquirer = createMockRival({
      id: "major-1",
      name: "Mega Major",
      cash: 2_000_000_000,
      strength: 80,
      archetype: "major",
    });
    const target = createMockRival({
      id: "mid-1",
      name: "Mid Tier Studio",
      cash: 100_000_000,
      strength: 50,
      archetype: "mid-tier",
    });

    const state = createMockGameState({
      week: 300,
      entities: {
        projects: {},
        talents: {},
        contracts: {},
        rivals: { "major-1": acquirer, "mid-1": target },
        releasedProjectIds: [],
        contractsByProjectId: {},
        contractsByTalentId: {},
      } as any,
    });

    // roll 0.3 < 0.5 → strategic M&A path
    const impacts = tickConsolidation(state);
    const log = findConsolidationLogImpact(impacts);

    const logEntries = findConsolidationLogImpact(impacts);

    expect(logEntries).toBeDefined();
    // The typed impact carries only the NEW entries; preservation of prior
    // entries is the reducer's append semantics — assert at the state level.
    expect(logEntries!.length).toBe(1);

    const next = impacts.reduce((acc, imp) => applySingleImpact(acc, imp), state);
    const fullLog = next.simMemory.eventLogs.consolidation as unknown[] as typeof logEntries;
    expect(fullLog!.length).toBe(1);
    expect(log![0].acquirerId).toBe("major-1");
    expect(log![0].targetId).toBe("mid-1");
    expect(log![0].motive).toBe("strategic");
  });

  it("preserves existing log entries when adding new ones", () => {
    const acquirer = createMockRival({
      id: "major-1",
      name: "Mega Major",
      cash: 2_000_000_000,
      strength: 80,
      archetype: "major",
    });
    const target = createMockRival({
      id: "mid-1",
      name: "Mid Tier Studio",
      cash: 100_000_000,
      strength: 50,
      archetype: "mid-tier",
    });

    const existingEvent: ConsolidationEvent = {
      week: 100,
      year: 1976,
      motive: "platform",
      acquirerId: "old-major",
      acquirerName: "Old Major",
      targetId: "old-platform",
      targetName: "Old Platform",
      cost: 500_000_000,
    };

    const state = createMockGameState({
      week: 300,
      entities: {
        projects: {},
        talents: {},
        contracts: {},
        rivals: { "major-1": acquirer, "mid-1": target },
        releasedProjectIds: [],
        contractsByProjectId: {},
        contractsByTalentId: {},
      } as any,
      simMemory: {
        ...defaultSimMemory(),
        eventLogs: {
          ...defaultSimMemory().eventLogs,
          consolidation: [existingEvent],
        },
      },
    });

    const impacts = tickConsolidation(state);
    const log = findConsolidationLogImpact(impacts);

    // The typed impact carries only the NEW entry; preservation of existing
    // entries is the reducer's append semantics — assert at the state level.
    expect(log).toBeDefined();
    expect(log!.length).toBe(1);
    expect(log![0].acquirerId).toBe("major-1");

    const next = impacts.reduce((acc, imp) => applySingleImpact(acc, imp), state);
    expect(next.simMemory.eventLogs.consolidation).toHaveLength(2);
    expect(next.simMemory.eventLogs.consolidation[0].acquirerId).toBe("old-major");
    expect(next.simMemory.eventLogs.consolidation[1].acquirerId).toBe("major-1");
  });
});
