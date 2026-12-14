import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { RandomGenerator } from "@/engine/utils/rng";

/**
 * Property tests for the seeded RNG contract (Mulberry32) — the engine's
 * determinism foundation. Complements example-based tests by checking
 * universal invariants over generated inputs.
 */

const NUM_RUNS = 50;

/** realistic rangeInt() ranges: ordered pairs within engine-plausible magnitudes */
const rangeArb = fc
  .tuple(
    fc.integer({ min: -(2 ** 31), max: 2 ** 31 }),
    fc.integer({ min: -(2 ** 31), max: 2 ** 31 })
  )
  .map(([a, b]): [number, number] => (a <= b ? [a, b] : [b, a]));

const seedArb = fc.integer({ min: 0, max: 0xffffffff });

function stream(rng: RandomGenerator, n: number): number[] {
  return Array.from({ length: n }, () => rng.next());
}

describe("RandomGenerator properties", () => {
  it("next() always lands in [0, 1)", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const rng = new RandomGenerator(seed);
        for (let i = 0; i < 20; i++) {
          const v = rng.next();
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThan(1);
        }
      }),
      { numRuns: NUM_RUNS }
    );
  });

  it("rangeInt(min, max) stays within [min, max] inclusive and returns integers", () => {
    fc.assert(
      fc.property(seedArb, rangeArb, (seed, [min, max]) => {
        const rng = new RandomGenerator(seed);
        for (let i = 0; i < 10; i++) {
          const v = rng.rangeInt(min, max);
          expect(Number.isInteger(v)).toBe(true);
          expect(v).toBeGreaterThanOrEqual(min);
          expect(v).toBeLessThanOrEqual(max);
        }
      }),
      { numRuns: NUM_RUNS }
    );
  });

  it("range(min, max) stays within [min, max)", () => {
    fc.assert(
      fc.property(
        seedArb,
        fc
          .tuple(
            fc.double({ min: -1e6, max: 1e6, noNaN: true }),
            fc.double({ min: -1e6, max: 1e6, noNaN: true })
          )
          .map(([a, b]): [number, number] => (a <= b ? [a, b] : [b, a])),
        (seed, [min, max]) => {
          const rng = new RandomGenerator(seed);
          for (let i = 0; i < 10; i++) {
            const v = rng.range(min, max);
            expect(v).toBeGreaterThanOrEqual(min);
            expect(v).toBeLessThanOrEqual(max);
          }
        }
      ),
      { numRuns: NUM_RUNS }
    );
  });

  it("same seed produces identical streams across instances", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        expect(stream(new RandomGenerator(seed), 20)).toEqual(
          stream(new RandomGenerator(seed), 20)
        );
      }),
      { numRuns: NUM_RUNS }
    );
  });

  it("getState() snapshot enables exact continuation in a fresh instance", () => {
    fc.assert(
      fc.property(seedArb, fc.integer({ min: 0, max: 15 }), (seed, consumed) => {
        const rng = new RandomGenerator(seed);
        for (let i = 0; i < consumed; i++) rng.next();
        const state = rng.getState();
        const expected = stream(rng, 10);
        const restored = new RandomGenerator(0);
        // restore by reseeding to the captured state value
        (restored as unknown as { state: number }).state = state;
        expect(stream(restored, 10)).toEqual(expected);
      }),
      { numRuns: NUM_RUNS }
    );
  });

  it("pick always returns a member of the array", () => {
    fc.assert(
      fc.property(seedArb, fc.array(fc.integer(), { minLength: 1, maxLength: 30 }), (seed, arr) => {
        const rng = new RandomGenerator(seed);
        for (let i = 0; i < 10; i++) expect(arr).toContain(rng.pick(arr));
      }),
      { numRuns: NUM_RUNS }
    );
  });

  it("uuid is canonical 8-4-4-4-12 hex, unique within a stream", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const rng = new RandomGenerator(seed);
        const ids = new Set<string>();
        for (let i = 0; i < 30; i++) {
          const id = rng.uuid("prj");
          expect(id).toMatch(/^prj-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
          expect(ids.has(id)).toBe(false);
          ids.add(id);
        }
      }),
      { numRuns: NUM_RUNS }
    );
  });

  it("uuid consumes exactly 5 draws — replay-critical stream contract", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        const withUuid = new RandomGenerator(seed);
        withUuid.uuid();
        const manual = new RandomGenerator(seed);
        for (let i = 0; i < 5; i++) manual.next();
        expect(withUuid.getState()).toBe(manual.getState());
        // And the streams continue identically afterward:
        expect(stream(withUuid, 5)).toEqual(stream(manual, 5));
      }),
      { numRuns: NUM_RUNS }
    );
  });

  it("seeds are normalized to uint32 — seed and seed+2^32 behave identically", () => {
    fc.assert(
      fc.property(seedArb, (seed) => {
        expect(stream(new RandomGenerator(seed), 10)).toEqual(
          stream(new RandomGenerator(seed + 2 ** 32), 10)
        );
      }),
      { numRuns: NUM_RUNS }
    );
  });
});
