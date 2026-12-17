import { describe, it, expect } from "vitest";
import { generateScandals, computeStudioAttentionModifier } from "@/engine/systems/scandals";
import { RandomGenerator } from "@/engine/utils/rng";
import { createMockGameState, createMockTalent } from "@/test/factories";
import { GameState, Scandal, Talent } from "@/engine/types";

/**
 * Ambient scandal-cadence invariants (BUG-017).
 *
 * The design bible frames scandals as rare, memorable collision moments.
 * Measured pre-fix reality: ~37% of the talent pool simultaneously
 * scandalized at maturity — noise, not moments. Target: ~4-6% equilibrium
 * coverage, fame-weighted so tabloid attention tracks star power, with no
 * concurrent-scandal stacking per talent and bounded studio-size amplification.
 */

function poolState(talents: Talent[], scandals: Scandal[] = []): GameState {
  const talentsMap: Record<string, Talent> = {};
  for (const t of talents) talentsMap[t.id] = t;
  return createMockGameState({
    industry: { ...createMockGameState().industry, scandals },
    entities: {
      ...createMockGameState().entities,
      talents: talentsMap,
    },
  } as Partial<GameState>);
}

function countSpawns(state: GameState, seeds: number[]): number {
  let spawns = 0;
  for (const seed of seeds) {
    const impacts = generateScandals(state, new RandomGenerator(seed));
    spawns += impacts.filter((i) => i.type === "SCANDAL_ADDED").length;
  }
  return spawns;
}

describe("fame-weighted tabloid attention", () => {
  it("high-meter talent is scandalized far more than zero-meter talent at equal scandalRisk", () => {
    const star = createMockTalent({
      id: "STAR",
      starMeter: 95,
      draw: 95,
      psychology: {
        ego: 50,
        mood: 50,
        scandalRisk: 60,
        synergyAffinities: [],
        synergyConflicts: [],
      },
    });
    const nobody = createMockTalent({
      id: "NOBODY",
      starMeter: 2,
      draw: 5,
      psychology: {
        ego: 50,
        mood: 50,
        scandalRisk: 60,
        synergyAffinities: [],
        synergyConflicts: [],
      },
    });
    const seeds = Array.from({ length: 52 }, (_, i) => i + 1);

    const starSpawns = countSpawns(poolState([star]), seeds);
    const nobodySpawns = countSpawns(poolState([nobody]), seeds);

    // a year of weekly rolls: the star must dominate absolutely, and the
    // nobody should essentially never make tabloids.
    expect(starSpawns).toBeGreaterThan(0);
    expect(nobodySpawns).toBeLessThan(starSpawns);
    expect(nobodySpawns).toBeLessThanOrEqual(1);
  });
});

describe("concurrent-scandal dedup", () => {
  it("never rolls a talent who already carries an active scandal", () => {
    const talent = createMockTalent({
      id: "TAL-1",
      starMeter: 100,
      draw: 100,
      psychology: {
        ego: 50,
        mood: 50,
        scandalRisk: 100,
        synergyAffinities: [],
        synergyConflicts: [],
      },
    });
    const active: Scandal = {
      id: "SND-existing",
      talentId: "TAL-1",
      severity: 50,
      type: "personal",
      weeksRemaining: 6,
    };
    const state = poolState([talent], [active]);
    // even at maximum risk and meter across many rolls, no second concurrent
    // scandal may be generated for this talent.
    const spawns = countSpawns(
      state,
      Array.from({ length: 200 }, (_, i) => i + 1)
    );
    expect(spawns).toBe(0);
  });
});

describe("studio attention modifier — bounded, sub-linear", () => {
  it("is exactly 1 with no player footprint", () => {
    expect(computeStudioAttentionModifier(0, 0)).toBe(1);
  });

  it("grows monotonically with footprint", () => {
    let prev = 0;
    for (const n of [0, 2, 5, 10, 20, 40]) {
      const m = computeStudioAttentionModifier(n, 0);
      expect(m).toBeGreaterThanOrEqual(prev);
      prev = m;
    }
  });

  it("remains bounded at mature slates — no 10-50x extremes", () => {
    expect(computeStudioAttentionModifier(20, 10)).toBeLessThan(4);
    expect(computeStudioAttentionModifier(50, 30)).toBeLessThan(5);
  });
});

describe("aggregate cadence — rare & memorable coverage band", () => {
  it("pool-scale spawn rate lands in the 4-6% equilibrium coverage band", () => {
    // synthetic pool mirroring the measured mature-pool distribution
    // (probe-meter-dist, week 25): meter mean ~46.5, p10 ~31, p90 ~62;
    // scandalRisk uniform-ish mean ~48.5.
    const talents: Talent[] = [];
    for (let i = 0; i < 500; i++) {
      const meter = 30 + ((i * 53) % 40); // uniform-ish 30-69, mean ~50
      talents.push(
        createMockTalent({
          id: `TAL-${i}`,
          starMeter: meter,
          draw: meter,
          psychology: {
            ego: 50,
            mood: 50,
            scandalRisk: (i * 37) % 100, // uniform-ish 0-99 mirror of generation
            synergyAffinities: [],
            synergyConflicts: [],
          },
        })
      );
    }
    const state = poolState(talents);
    const WEEKS = 40;
    const spawns = countSpawns(
      state,
      Array.from({ length: WEEKS }, (_, i) => i * 131 + 7)
    );

    // coverage ~= per-talent-week spawn rate x mean duration (8w).
    // 4-6% coverage band => rate in [0.5%, 0.75%] per talent-week.
    const rate = spawns / (talents.length * WEEKS);
    expect(rate).toBeGreaterThanOrEqual(0.005);
    expect(rate).toBeLessThanOrEqual(0.0075);
  });
});
