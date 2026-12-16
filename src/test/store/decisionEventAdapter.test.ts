import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join } from "path";
import { initializeGame } from "@/engine/core/gameInit";
import { applyImpacts } from "@/engine/core/impactReducer";
import type { StateImpact } from "@/engine/types";
import { mapImpactsToModalEntries } from "@/store/decisionEventAdapter";

/**
 * T4 — decision event adapter (Phase 6 item 4).
 *
 * The engine emits typed domain decision events instead of MODAL_TRIGGERED UI
 * commands. Blocking decisions persist in canonical state.pendingDecisions
 * and rehydrate through save/load; informational events (awards, achievements,
 * week summary) stay ephemeral and derive from typed domain facts. ONE store
 * adapter maps events to modal payloads exactly once, in priority order, and
 * lifecycle boundaries (new/load/clear) cannot leak modal state.
 */
describe("decision event architecture", () => {
  describe("engine emission contract", () => {
    it("no production engine source emits MODAL_TRIGGERED", () => {
      const scan = (dir: string): string[] => {
        const hits: string[] = [];
        for (const entry of readdirSync(join(__dirname, dir), { withFileTypes: true })) {
          const rel = join(dir, entry.name);
          if (entry.isDirectory()) {
            hits.push(...scan(rel));
          } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
            const src = readFileSync(join(__dirname, rel), "utf8");
            if (/type:\s*["']MODAL_TRIGGERED["']/.test(src) || /modalTriggered\(/.test(src)) {
              hits.push(rel);
            }
          }
        }
        return hits;
      };
      expect(scan("../../engine")).toEqual([]);
    });

    it("MODAL_TRIGGERED is deleted from the impact vocabulary", () => {
      const src = readFileSync(join(__dirname, "../../engine/types/state.types.ts"), "utf8");
      expect(src).not.toMatch(/type:\s*"MODAL_TRIGGERED"/);
    });
  });

  describe("blocking decisions persist in canonical state", () => {
    it("DECISION_CREATED lands in state.pendingDecisions via the reducer", () => {
      const state = initializeGame("Decision Studios", "mid-tier", 90210);
      const impact = {
        type: "DECISION_CREATED",
        payload: {
          decision: {
            id: "dec-crisis-1",
            type: "CRISIS",
            payload: { projectId: "p1" },
            createdWeek: state.week,
            priority: 100,
          },
        },
      } as unknown as StateImpact;
      const next = applyImpacts(state, [impact]);
      expect(next.pendingDecisions).toHaveLength(1);
      expect(next.pendingDecisions[0].id).toBe("dec-crisis-1");
      expect(next.pendingDecisions[0].type).toBe("CRISIS");
      // input untouched
      expect(state.pendingDecisions).toHaveLength(0);
    });

    it("duplicate decision ids are not double-persisted", () => {
      const state = initializeGame("Dedupe Studios", "mid-tier", 90211);
      const mk = () =>
        ({
          type: "DECISION_CREATED",
          payload: {
            decision: {
              id: "dec-dup",
              type: "GREENLIGHT_DECISION",
              payload: { projectId: "p1" },
              createdWeek: 1,
            },
          },
        }) as unknown as StateImpact;
      const next = applyImpacts(state, [mk(), mk()]);
      expect(next.pendingDecisions).toHaveLength(1);
    });

    it("pending decisions survive a JSON save/load round trip", () => {
      const state = initializeGame("Rehydrate Studios", "mid-tier", 90212);
      const impact = {
        type: "DECISION_CREATED",
        payload: {
          decision: {
            id: "dec-release-1",
            type: "RELEASE_STRATEGY",
            payload: { projectId: "p9", projectTitle: "Roundtrip" },
            createdWeek: state.week,
          },
        },
      } as unknown as StateImpact;
      const withDecision = applyImpacts(state, [impact]);
      const rehydrated = JSON.parse(JSON.stringify(withDecision));
      expect(rehydrated.pendingDecisions).toHaveLength(1);
      expect(rehydrated.pendingDecisions[0].payload.projectId).toBe("p9");
    });

    it("DECISION_RESOLVED removes the decision from canonical state exactly once", () => {
      const state = initializeGame("Resolve Studios", "mid-tier", 90213);
      const created = applyImpacts(state, [
        {
          type: "DECISION_CREATED",
          payload: {
            decision: {
              id: "dec-resolve-me",
              type: "CRISIS",
              payload: {},
              createdWeek: 1,
            },
          },
        } as unknown as StateImpact,
      ]);
      const resolved = applyImpacts(created, [
        {
          type: "DECISION_RESOLVED",
          payload: { decisionId: "dec-resolve-me" },
        } as unknown as StateImpact,
      ]);
      expect(resolved.pendingDecisions).toHaveLength(0);
      // resolving again is a no-op, not an error
      const again = applyImpacts(resolved, [
        {
          type: "DECISION_RESOLVED",
          payload: { decisionId: "dec-resolve-me" },
        } as unknown as StateImpact,
      ]);
      expect(again.pendingDecisions).toHaveLength(0);
    });
  });

  describe("informational events stay ephemeral", () => {
    it("AWARDS_RECORDED does not create a pending decision", () => {
      const state = initializeGame("Awards Studios", "mid-tier", 90214);
      const next = applyImpacts(state, [
        {
          type: "AWARDS_RECORDED",
          payload: { body: "Test Awards", awards: [] },
        } as unknown as StateImpact,
      ]);
      expect(next.pendingDecisions).toHaveLength(0);
    });

    it("ACHIEVEMENT_UNLOCKED does not create a pending decision", () => {
      const state = initializeGame("Achieve Studios", "mid-tier", 90215);
      const next = applyImpacts(state, [
        {
          type: "ACHIEVEMENT_UNLOCKED",
          payload: { achievementId: "a1" },
        } as unknown as StateImpact,
      ]);
      expect(next.pendingDecisions).toHaveLength(0);
    });
  });

  describe("the single store adapter", () => {
    const summaryStub = { fromWeek: 1, toWeek: 2 } as never;

    it("maps DECISION_CREATED events to modal entries carrying the decision id", () => {
      const entries = mapImpactsToModalEntries(
        [
          {
            type: "DECISION_CREATED",
            payload: {
              decision: {
                id: "dec-1",
                type: "CRISIS",
                payload: { projectId: "p1" },
                createdWeek: 1,
                priority: 100,
              },
            },
          } as unknown as StateImpact,
        ],
        summaryStub
      );
      const decisionEntries = entries.filter((e) => e.type !== "SUMMARY");
      expect(decisionEntries).toHaveLength(1);
      expect(decisionEntries[0].type).toBe("CRISIS");
      expect(decisionEntries[0].decisionId).toBe("dec-1");
    });

    it("maps AWARDS_RECORDED to an AWARDS modal entry with ceremony payload", () => {
      const entries = mapImpactsToModalEntries(
        [
          {
            type: "AWARDS_RECORDED",
            payload: {
              awards: [{ projectId: "p1", category: "Best Picture", body: "Test Body" }],
            },
          } as unknown as StateImpact,
        ],
        summaryStub
      );
      const awards = entries.filter((e) => e.type === "AWARDS");
      expect(awards).toHaveLength(1);
      expect((awards[0].payload as { body?: string }).body).toBe("Test Body");
    });

    it("maps ACHIEVEMENT_UNLOCKED to an informational modal entry", () => {
      const entries = mapImpactsToModalEntries(
        [
          {
            type: "ACHIEVEMENT_UNLOCKED",
            payload: { achievementId: "a1", major: true },
          } as unknown as StateImpact,
        ],
        summaryStub
      );
      expect(entries.some((e) => e.type === "ACHIEVEMENT_UNLOCKED")).toBe(true);
    });

    it("SUMMARY entries receive the real week summary object", () => {
      const realSummary = { fromWeek: 4, toWeek: 5, newsEvents: [] } as never;
      const entries = mapImpactsToModalEntries([], realSummary);
      const summaryEntries = entries.filter((e) => e.type === "SUMMARY");
      expect(summaryEntries).toHaveLength(1);
      expect(summaryEntries[0].payload).toBe(realSummary);
    });

    it("queues entries in priority order — highest priority first", () => {
      const entries = mapImpactsToModalEntries(
        [
          {
            type: "DECISION_CREATED",
            payload: {
              decision: { id: "low", type: "UPFRONTS", payload: {}, createdWeek: 1, priority: 30 },
            },
          } as unknown as StateImpact,
          {
            type: "DECISION_CREATED",
            payload: {
              decision: { id: "high", type: "CRISIS", payload: {}, createdWeek: 1, priority: 100 },
            },
          } as unknown as StateImpact,
        ],
        summaryStub
      );
      const kinds = entries.filter((e) => e.type !== "SUMMARY").map((e) => e.decisionId);
      expect(kinds.indexOf("high")).toBeLessThan(kinds.indexOf("low"));
    });

    it("the normalization loop exists in exactly one store module", () => {
      const gameStore = readFileSync(join(__dirname, "../../store/gameStore.ts"), "utf8");
      // gameStore must delegate to the adapter — the hand-rolled MODAL_TRIGGERED
      // normalization loop (nested/flat payload destructuring) may not live here.
      expect(gameStore).not.toContain('impact.type === "MODAL_TRIGGERED"');
      expect(gameStore).toContain("decisionEventAdapter");
    });
  });

  describe("lifecycle leak prevention", () => {
    it("newGame, loadFromSlot and clearGame reset the UI modal queue", () => {
      const src = readFileSync(join(__dirname, "../../store/gameStore.ts"), "utf8");
      // Extract each lifecycle method body and require a modal-reset call.
      for (const method of ["newGame", "loadFromSlot", "clearGame"]) {
        // inspect EVERY occurrence — the interface signature appears earlier
        // in the file than the implementation.
        const re = new RegExp(`${method}:`, "g");
        const bodies: string[] = [];
        let m: RegExpExecArray | null;
        while ((m = re.exec(src)) !== null) {
          bodies.push(src.slice(m.index, m.index + 1100));
        }
        expect(bodies.length, `${method} exists`).toBeGreaterThan(0);
        expect(
          bodies.some((body) => body.includes("resetModals")),
          `${method} must reset modal state so decisions cannot leak across boundaries`
        ).toBe(true);
      }
    });
  });
});
