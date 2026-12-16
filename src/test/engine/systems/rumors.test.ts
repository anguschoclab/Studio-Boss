import { describe, it, expect } from "vitest";
import { advanceRumors } from "../../../engine/systems/rumors";

import type { StateImpact } from "../../../engine/types/state.types";
import type { NewsEvent } from "../../../engine/types/engine.types";

/** advanceRumors now returns a typed impact array: the rumors update plus
 * separate NEWS_ADDED impacts. Helpers keep the assertions readable. */
function rumorsImpactOf(impacts: StateImpact[]): StateImpact {
  const hit = impacts.find((i) => i.type === "INDUSTRY_RUMORS_UPDATED");
  if (!hit) throw new Error("no INDUSTRY_RUMORS_UPDATED impact emitted");
  return hit;
}
function newsOf(impacts: StateImpact[]): NewsEvent[] {
  return impacts.filter((i) => i.type === "NEWS_ADDED").map((i) => i.payload as NewsEvent);
}
import { Rumor } from "../../../engine/types";
import { RandomGenerator } from "../../../engine/utils/rng";
import { createMockGameState, createMockTalent, createMockRival } from "@/test/factories";
import { applyImpacts } from "@/engine/core/impactReducer";

const stateWith = (rumors: Rumor[], week = 10) =>
  createMockGameState({
    week,
    industry: { ...createMockGameState().industry, rumors },
  });

const makeRumor = (overrides: Partial<Rumor> = {}): Rumor => ({
  id: "r1",
  text: "Test rumor",
  week: 5,
  truthful: true,
  category: "project",
  resolved: false,
  resolutionWeek: 10,
  ...overrides,
});

describe("canonical advanceRumors (seeded)", () => {
  it("is deterministic for the same seed and state", () => {
    const state = stateWith([makeRumor()]);
    const a = advanceRumors(state, 10, new RandomGenerator(42));
    const b = advanceRumors(state, 10, new RandomGenerator(42));
    expect(a).toEqual(b);
  });

  it("emits the typed INDUSTRY_RUMORS_UPDATED impact", () => {
    const impact = rumorsImpactOf(advanceRumors(stateWith([]), 10, new RandomGenerator(42)));
    expect(impact.type).toBe("INDUSTRY_RUMORS_UPDATED");
    expect(impact.payload as { rumors: unknown[] }).toEqual({ rumors: [] });
  });

  it("applies cleanly through the impact reducer", () => {
    const state = stateWith([makeRumor()]);
    const impact = advanceRumors(state, 10, new RandomGenerator(42));
    const next = applyImpacts(state, impact);
    expect(next.industry.rumors).toEqual(
      (rumorsImpactOf(impact).payload as { rumors: unknown[] }).rumors
    );
  });

  it("resolves truthful rumors into CONFIRMED headlines with a trade publication", () => {
    const impact = advanceRumors(stateWith([makeRumor()]), 10, new RandomGenerator(42));
    const confirmed = newsOf(impact).find((e) => e.headline.startsWith("CONFIRMED:"));
    expect(confirmed).toBeDefined();
    expect(confirmed?.headline).toBe("CONFIRMED: Test rumor");
    expect(confirmed?.publication).toBe("Variety");
  });

  it("resolves false rumors into DEBUNKED headlines", () => {
    const impact = advanceRumors(
      stateWith([makeRumor({ truthful: false, text: "Test false rumor" })]),
      10,
      new RandomGenerator(42)
    );
    const debunked = newsOf(impact).find((e) => e.headline.startsWith("DEBUNKED:"));
    expect(debunked).toBeDefined();
    expect(debunked?.headline).toBe(
      "DEBUNKED: Previous rumors regarding test false rumor turn out to be false."
    );
    expect(debunked?.publication).toBe("The Hollywood Reporter");
  });

  it("drops resolved rumors older than 4 weeks but keeps fresh ones", () => {
    const stale = makeRumor({ id: "stale", week: 1, resolved: true });
    const fresh = makeRumor({ id: "fresh", week: 8, resolved: true });
    const impact = advanceRumors(stateWith([stale, fresh], 10), 10, new RandomGenerator(42));
    const ids = ((rumorsImpactOf(impact).payload as { rumors: Rumor[] })?.rumors || []).map(
      (r) => r.id
    );
    expect(ids).not.toContain("stale");
    expect(ids).toContain("fresh");
  });

  it("generates integer-week resolutions within 2-6 weeks when a rumor spawns", () => {
    // Scan seeds until generation triggers (5% weekly chance); assert contract.
    let generated: Rumor | undefined;
    for (let seed = 1; seed < 500 && !generated; seed++) {
      const state = createMockGameState({
        week: 10,
        entities: {
          ...createMockGameState().entities,
          talents: { t1: createMockTalent({ id: "t1", name: "Star Actor" }) },
          rivals: { r1: createMockRival({ id: "r1" }) },
        },
      });
      const impact = advanceRumors(state, 10, new RandomGenerator(seed));
      const rumors = (rumorsImpactOf(impact).payload as { rumors: Rumor[] })?.rumors || [];
      generated = rumors.find((r: Rumor) => !r.resolved);
    }
    expect(generated).toBeDefined();
    expect(Number.isInteger(generated!.resolutionWeek)).toBe(true);
    const delta = generated!.resolutionWeek! - 10;
    expect(delta).toBeGreaterThanOrEqual(2);
    expect(delta).toBeLessThanOrEqual(6);
  });

  it("caps unresolved rumor generation at 3 active rumors", () => {
    const active = [1, 2, 3].map((i) => makeRumor({ id: `active-${i}`, resolutionWeek: 100 }));
    // Even with a generation-friendly seed, no fourth rumor appears.
    for (let seed = 1; seed < 200; seed++) {
      const impact = advanceRumors(stateWith(active), 10, new RandomGenerator(seed));
      const unresolved = (
        (rumorsImpactOf(impact).payload as { rumors: Rumor[] })?.rumors || []
      ).filter((r) => !r.resolved);
      expect(unresolved.length).toBeLessThanOrEqual(3);
    }
  });
});
