import { describe, it, expect } from "vitest";
import { deriveSeed } from "@/engine/utils/rng";

/**
 * T3 — Domain-separated seed derivation contract.
 *
 * The simulation draws from three independent streams: world generation
 * (initialization), weekly ticks, and player actions. All three must derive
 * from the game seed through explicit domain separation so that no stream
 * can correlate with or reproduce another.
 */
describe("deriveSeed domain separation", () => {
  const BASE = 8888;

  it("produces deterministic uint32 values", () => {
    const a = deriveSeed(BASE, "world-generation");
    const b = deriveSeed(BASE, "world-generation");
    expect(a).toBe(b);
    expect(Number.isInteger(a)).toBe(true);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(a).toBeLessThanOrEqual(0xffffffff);
  });

  it("produces distinct seeds across domains", () => {
    const world = deriveSeed(BASE, "world-generation");
    const player = deriveSeed(BASE, "player-actions");
    const week = deriveSeed(BASE, "week", 1);
    expect(world).not.toBe(player);
    expect(world).not.toBe(week);
    expect(player).not.toBe(week);
  });

  it("never returns the raw base seed for any domain", () => {
    // The player-action stream must never silently collapse onto the raw
    // world seed — that correlation is the historical determinism bug.
    expect(deriveSeed(BASE, "player-actions")).not.toBe(BASE);
    expect(deriveSeed(BASE, "world-generation")).not.toBe(BASE);
    expect(deriveSeed(BASE, "week", 1)).not.toBe(BASE);
  });

  it("produces distinct seeds across week discriminators", () => {
    const weeks = new Set<number>();
    for (let w = 1; w <= 104; w++) {
      weeks.add(deriveSeed(BASE, "week", w));
    }
    // 104 distinct weeks should yield 104 distinct seeds; collisions would
    // mean two different weeks replay the identical stream.
    expect(weeks.size).toBe(104);
  });

  it("varies with the base seed", () => {
    expect(deriveSeed(1, "player-actions")).not.toBe(deriveSeed(2, "player-actions"));
    expect(deriveSeed(1, "world-generation")).not.toBe(deriveSeed(2, "world-generation"));
  });

  it("is stable through JSON serialization of inputs", () => {
    // Seeds round-trip through save files as JSON numbers; derivation must
    // depend only on the numeric value, not object identity.
    const roundTripped = JSON.parse(JSON.stringify({ seed: BASE })).seed as number;
    expect(deriveSeed(roundTripped, "week", 42)).toBe(deriveSeed(BASE, "week", 42));
  });

  it("treats missing discriminator as a distinct stream from any week", () => {
    const undiscriminated = deriveSeed(BASE, "week");
    for (let w = 1; w <= 52; w++) {
      expect(undiscriminated).not.toBe(deriveSeed(BASE, "week", w));
    }
  });
});
