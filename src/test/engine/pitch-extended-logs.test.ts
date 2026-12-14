import { describe, it, expect } from "vitest";
import { applySingleImpact } from "@/engine/core/impactHandlers";
import { tickShinglePitchRouter } from "@/engine/systems/deals/ShinglePitchRouter";
import type { ShinglePitchOutcome } from "@/engine/systems/deals/ShinglePitchRouter";
import type { StateImpact } from "@/engine/types";
import { defaultSimMemory } from "@/engine/core/simMemory";
import { createMockGameState, createMockRival } from "@/test/factories";
import { RandomGenerator } from "@/engine/utils/rng";

function findPitchLogImpact(impacts: StateImpact[]): ShinglePitchOutcome[] | undefined {
  // Typed-impact successor: EVENT_LOG_APPENDED carries the new entries for
  // the domain (append semantics mean preservation is the reducer's job).
  for (const imp of impacts) {
    if (imp.type === "EVENT_LOG_APPENDED") {
      const payload = imp.payload as { domain: string; entries: ShinglePitchOutcome[] };
      if (payload.domain === "pitch") return payload.entries;
    }
  }
  return undefined;
}

describe("ShinglePitchRouter simMemory log migration", () => {
  it("appends pitch outcomes to the typed event log", () => {
    const rival = createMockRival({
      id: "rival-1",
      name: "Rival Studio",
      cash: 500_000_000,
    });

    const talent = {
      id: "talent-1",
      name: "JJ Abrams",
      role: "producer",
      roles: ["producer"],
      tier: "A_LIST",
      prestige: 85,
      fee: 10_000_000,
      draw: 90,
    };

    const shingle = {
      id: "shingle-1",
      name: "Bad Robot",
      ownerTalentId: "talent-1",
      baseStudioId: "rival-1",
      dealType: "OVERALL" as const,
      overheadPerYear: 20_000_000,
      termWeeksRemaining: 52,
      exclusivity: true,
      foundedWeek: 100,
      pitchesGenerated: 0,
      pitchesAccepted: 0,
      medium: "FILM" as const,
      historyTrail: [],
    };

    const state = createMockGameState({
      week: 200,
      entities: {
        projects: {},
        talents: { "talent-1": talent as any },
        contracts: {},
        rivals: { "rival-1": rival },
        shingles: { "shingle-1": shingle as any },
        releasedProjectIds: [],
        contractsByProjectId: {},
        contractsByTalentId: {},
      } as any,
    });

    // Use a rigged RNG that always triggers a pitch (rng.next() < rate)
    const riggedRng = {
      next: () => 0.001,
      pick: <T>(arr: T[]): T => arr[0],
      range: (min: number, _max: number) => min,
      rangeInt: (min: number, _max: number) => min,
      uuid: (prefix: string) => `${prefix}-1`,
      getState: () => 0,
    } as unknown as RandomGenerator;

    const impacts = tickShinglePitchRouter(state, riggedRng);
    const log = findPitchLogImpact(impacts);

    const logEntries = findPitchLogImpact(impacts);

    expect(logEntries).toBeDefined();
    // The typed impact carries only the NEW entries; preservation of prior
    // entries is the reducer's append semantics — assert at the state level.
    expect(logEntries!.length).toBe(1);
    expect(logEntries![0].shingleId).toBe("shingle-1");
    expect(logEntries![0].dealType).toBe("OVERALL");

    const next = impacts.reduce((acc, imp) => applySingleImpact(acc, imp), state);
    expect(next.simMemory.eventLogs.pitch).toHaveLength(1);
  });

  it("preserves existing pitch log entries when adding new ones", () => {
    const rival = createMockRival({
      id: "rival-1",
      name: "Rival Studio",
      cash: 500_000_000,
    });

    const talent = {
      id: "talent-1",
      name: "JJ Abrams",
      role: "producer",
      roles: ["producer"],
      tier: "A_LIST",
      prestige: 85,
      fee: 10_000_000,
      draw: 90,
    };

    const shingle = {
      id: "shingle-1",
      name: "Bad Robot",
      ownerTalentId: "talent-1",
      baseStudioId: "rival-1",
      dealType: "OVERALL" as const,
      overheadPerYear: 20_000_000,
      termWeeksRemaining: 52,
      exclusivity: true,
      foundedWeek: 100,
      pitchesGenerated: 0,
      pitchesAccepted: 0,
      medium: "FILM" as const,
      historyTrail: [],
    };

    const existingEntry: ShinglePitchOutcome = {
      week: 100,
      year: 1976,
      shingleId: "old-shingle",
      shingleName: "Old Shingle",
      ownerName: "Old Owner",
      originalStudioId: null,
      originalStudioName: "open market",
      finalStudioId: null,
      finalStudioName: "open market",
      accepted: false,
      passed: true,
      dealType: "HOUSEKEEPING",
    };

    const state = createMockGameState({
      week: 200,
      entities: {
        projects: {},
        talents: { "talent-1": talent as any },
        contracts: {},
        rivals: { "rival-1": rival },
        shingles: { "shingle-1": shingle as any },
        releasedProjectIds: [],
        contractsByProjectId: {},
        contractsByTalentId: {},
      } as any,
      simMemory: {
        ...defaultSimMemory(),
        eventLogs: {
          ...defaultSimMemory().eventLogs,
          pitch: [existingEntry],
        },
      },
    });

    const riggedRng = {
      next: () => 0.001,
      pick: <T>(arr: T[]): T => arr[0],
      range: (min: number, _max: number) => min,
      rangeInt: (min: number, _max: number) => min,
      uuid: (prefix: string) => `${prefix}-1`,
      getState: () => 0,
    } as unknown as RandomGenerator;

    const impacts = tickShinglePitchRouter(state, riggedRng);
    const log = findPitchLogImpact(impacts);

    // The typed impact carries only the NEW entry; preservation of existing
    // entries is the reducer's append semantics — assert at the state level.
    expect(log).toBeDefined();
    expect(log!.length).toBe(1);
    expect(log![0].shingleId).toBe("shingle-1");

    const next = impacts.reduce((acc, imp) => applySingleImpact(acc, imp), state);
    expect(next.simMemory.eventLogs.pitch).toHaveLength(2);
    expect(next.simMemory.eventLogs.pitch[0].shingleId).toBe("old-shingle");
    expect(next.simMemory.eventLogs.pitch[1].shingleId).toBe("shingle-1");
  });
});
