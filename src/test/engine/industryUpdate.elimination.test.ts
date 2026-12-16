import { describe, it, expect } from "vitest";
import { initializeGame } from "@/engine/core/gameInit";
import { advanceWeek } from "@/engine/core/weekAdvance";
import { createMockGameState } from "@/test/factories";
import { applySingleImpact } from "@/engine/core/impactHandlers";
import type { StateImpact, Award } from "@/engine/types";

/**
 * T4 (item 5) — INDUSTRY_UPDATE elimination contract.
 *
 * The arbitrary deep-path update mechanism disappears. Typed impacts cover
 * every former deep-path concern: sim-memory writes, event-log appends,
 * distressed offers, festival submissions, awards recording, opportunities,
 * loans, and the rival lifecycle (spawn / merge / bankruptcy).
 */
describe("INDUSTRY_UPDATE elimination", () => {
  it("no production system or store slice emits INDUSTRY_UPDATE", async () => {
    const { readFileSync, readdirSync, statSync } = await import("fs");
    const { join } = await import("path");
    const root = join(__dirname, "../..");
    const walk = (dir: string, acc: string[] = []): string[] => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) walk(full, acc);
        else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) acc.push(full);
      }
      return acc;
    };
    const offenders: string[] = [];
    for (const f of [...walk(join(root, "engine")), ...walk(join(root, "store"))]) {
      if (f.includes("/types/") || f.includes("industryUpdate.elimination")) continue;
      const src = readFileSync(f, "utf8");
      if (src.includes('"INDUSTRY_UPDATE"')) offenders.push(f);
    }
    expect(offenders).toEqual([]);
  });

  it(
    "representative ticks never emit INDUSTRY_UPDATE or deep-path side fields",
    { timeout: 240000 },
    () => {
      let state = initializeGame("Industry Contract Studios", "mid-tier", 90210);
      for (let i = 0; i < 5; i++) {
        const result = advanceWeek(state);
        for (const imp of result.impacts) {
          expect(imp.type as string).not.toBe("INDUSTRY_UPDATE");
          const payload = (imp as { payload?: Record<string, unknown> }).payload ?? {};
          // Deep-path dot keys ("studio.loans", "simMemory.x") are the eliminated
          // mechanism — no impact may carry them at any payload depth. Note that
          // typed payloads legitimately have `update` fields holding PARTIAL
          // entity patches (RIVAL_UPDATED et al.) — those keys are never dotted.
          const scan = (obj: unknown): void => {
            if (!obj || typeof obj !== "object" || Array.isArray(obj)) return;
            for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
              expect(k).not.toMatch(/^[a-zA-Z]+\.[a-zA-Z]/);
              if (typeof v === "object" && v !== null && !Array.isArray(v)) scan(v);
            }
          };
          scan(payload);
          expect(payload).not.toHaveProperty("bankruptRivalId");
        }
        state = result.newState;
      }
    }
  );

  it("SIM_MEMORY_UPDATED shallow-merges non-eventLog memory fields", () => {
    const state = createMockGameState();
    const impact = {
      type: "SIM_MEMORY_UPDATED",
      payload: { update: { antitrustBlockList: [{ acquirerId: "r1", untilWeek: 40 }] } },
    } as StateImpact;
    const next = applySingleImpact(state, impact);
    expect(next.simMemory.antitrustBlockList).toEqual([{ acquirerId: "r1", untilWeek: 40 }]);
    expect(state.simMemory.antitrustBlockList).toEqual([]);
  });

  it("EVENT_LOG_APPENDED appends typed entries to the correct domain log", () => {
    const state = createMockGameState();
    const entry = { week: 3, kind: "warning" };
    const impact = {
      type: "EVENT_LOG_APPENDED",
      payload: { domain: "antitrust", entries: [entry] },
    } as StateImpact;
    const next = applySingleImpact(state, impact);
    expect(next.simMemory.eventLogs.antitrust).toContainEqual(entry);
    // other domain logs untouched
    expect(next.simMemory.eventLogs.consolidation).toEqual(state.simMemory.eventLogs.consolidation);
    // input not mutated
    expect(state.simMemory.eventLogs.antitrust ?? []).not.toContainEqual(entry);
  });

  it("AWARDS_RECORDED appends awards to industry.awards", () => {
    const state = createMockGameState();
    const award = {
      id: "aw1",
      projectId: "p1",
      name: "Best Picture",
      category: "film",
      body: "Oscar",
      status: "won",
      year: 2026,
    } as unknown as Award;
    const impact = {
      type: "AWARDS_RECORDED",
      payload: { awards: [award] },
    } as StateImpact;
    const next = applySingleImpact(state, impact);
    expect(next.industry.awards).toContainEqual(award);
  });

  it("RIVAL_ADDED inserts a full rival entity; RIVAL_REMOVED deletes it", () => {
    const state = createMockGameState();
    const rival = { id: "r-new", name: "Upstart", cash: 1000 } as never;
    const added = applySingleImpact(state, {
      type: "RIVAL_ADDED",
      payload: { rival },
    } as StateImpact);
    expect(added.entities.rivals["r-new"]).toBeDefined();
    const removed = applySingleImpact(added, {
      type: "RIVAL_REMOVED",
      payload: { rivalId: "r-new" },
    } as StateImpact);
    expect(removed.entities.rivals["r-new"]).toBeUndefined();
  });

  it("DISTRESSED_OFFERS_UPDATED replaces the canonical distressed-offers list", () => {
    const state = createMockGameState();
    const offers = [{ id: "d1" }] as never;
    const next = applySingleImpact(state, {
      type: "DISTRESSED_OFFERS_UPDATED",
      payload: { offers },
    } as StateImpact);
    expect(next.industry.distressedOffers).toEqual(offers);
  });

  it("FESTIVAL_SUBMISSIONS_UPDATED replaces the canonical submissions list", () => {
    const state = createMockGameState();
    const submissions = [{ id: "fs1" }] as never;
    const next = applySingleImpact(state, {
      type: "FESTIVAL_SUBMISSIONS_UPDATED",
      payload: { submissions },
    } as StateImpact);
    expect(next.industry.festivalSubmissions).toEqual(submissions);
  });

  it("the deep-path mechanism cannot write arbitrary state anymore", () => {
    const state = createMockGameState();
    // INDUSTRY_UPDATE with a deep-path payload is no longer a registered type —
    // the fail-fast unregistered-type behavior applies.
    expect(() =>
      applySingleImpact(state, {
        type: "INDUSTRY_UPDATE",
        payload: { update: { "studio.cash": 999999999 } },
      } as unknown as StateImpact)
    ).toThrow();
  });
});
