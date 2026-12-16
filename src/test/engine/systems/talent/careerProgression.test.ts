import { describe, it, expect, beforeEach } from "vitest";
import { evaluateReleaseProgression } from "@/engine/systems/talent/CareerProgression";
import { applyImpacts } from "@/engine/core/impactReducer";
import {
  createMockGameState,
  createMockProject,
  createMockTalent,
  createMockContract,
} from "@/test/factories";
import { GameState, Project, Talent } from "@/engine/types";

function wireProject(state: GameState, project: Project, talents: Talent[]): GameState {
  const contracts = Object.fromEntries(
    talents.map((t, i) => [
      `con-${i}`,
      createMockContract({ id: `con-${i}`, talentId: t.id, projectId: project.id }),
    ])
  );
  state.entities.projects = { ...state.entities.projects, [project.id]: project };
  state.entities.contracts = contracts;
  state.entities.contractsByProjectId = {
    ...state.entities.contractsByProjectId,
    [project.id]: talents.map((_, i) => `con-${i}`),
  };
  state.entities.contractsByTalentId = Object.fromEntries(
    talents.map((t, i) => [t.id, [`con-${i}`]])
  );
  state.entities.talents = Object.fromEntries(talents.map((t) => [t.id, t]));
  return state;
}

describe("canonical evaluateReleaseProgression", () => {
  let state: GameState;

  beforeEach(() => {
    state = createMockGameState({ week: 100 });
    state.entities.projects = {};
    state.entities.contracts = {};
    state.entities.talents = {};
  });

  const hitFilm = (overrides: Record<string, unknown> = {}) =>
    createMockProject({
      id: "proj-hit",
      state: "released",
      releaseWeek: 100,
      budget: 50_000_000,
      marketingBudget: 0,
      revenue: 250_000_000, // ROI 5.0
      ...overrides,
    });

  it("returns no impacts when nothing released", () => {
    expect(evaluateReleaseProgression(state, [])).toEqual([]);
  });

  it("progresses all contracted talent on a hit: prestige, draw, momentum, fee, legacy", () => {
    const talent = createMockTalent({
      id: "t1",
      prestige: 40,
      draw: 40,
      fee: 1_000_000,
      momentum: 50,
    });
    const project = hitFilm();
    wireProject(state, project, [talent]);

    const impacts = evaluateReleaseProgression(state, [project]);
    expect(impacts.length).toBeGreaterThan(0);

    const next = applyImpacts(state, impacts);
    const updated = next.entities.talents["t1"];
    expect(updated.prestige).toBeGreaterThan(40);
    expect(updated.draw).toBeGreaterThan(40);
    expect(updated.momentum).toBeGreaterThan(50);
    expect(updated.fee).toBeGreaterThan(1_000_000);
    expect(updated.lastReleaseWeek).toBe(100);
    expect(updated.legacyPrestige).toBeGreaterThan(0);
  });

  it("scales prestige by budget footprint: indie hits move less than blockbuster hits", () => {
    const indieTalent = createMockTalent({ id: "ti", prestige: 40, momentum: 50 });
    const bigTalent = createMockTalent({ id: "tb", prestige: 40, momentum: 50 });

    const indie = hitFilm({ id: "proj-indie", budget: 10_000_000, revenue: 50_000_000 });
    const big = hitFilm({ id: "proj-big", budget: 200_000_000, revenue: 1_000_000_000 });

    const indieState = wireProject(createMockGameState({ week: 100 }), indie, [indieTalent]);
    const bigState = wireProject(createMockGameState({ week: 100 }), big, [bigTalent]);

    const indieNext = applyImpacts(indieState, evaluateReleaseProgression(indieState, [indie]));
    const bigNext = applyImpacts(bigState, evaluateReleaseProgression(bigState, [big]));

    const indieGain = indieNext.entities.talents["ti"].prestige - 40;
    const bigGain = bigNext.entities.talents["tb"].prestige - 40;
    expect(bigGain).toBeGreaterThan(indieGain);
  });

  it("punishes flops: prestige and draw drop, fee shrinks", () => {
    const talent = createMockTalent({
      id: "t1",
      prestige: 50,
      draw: 50,
      fee: 2_000_000,
      momentum: 50,
    });
    const flop = hitFilm({ revenue: 5_000_000 }); // ROI 0.1
    wireProject(state, flop, [talent]);

    const next = applyImpacts(state, evaluateReleaseProgression(state, [flop]));
    const updated = next.entities.talents["t1"];
    expect(updated.prestige).toBeLessThan(50);
    expect(updated.draw).toBeLessThan(50);
    expect(updated.fee).toBeLessThan(2_000_000);
    expect(updated.momentum).toBeLessThan(50);
  });

  it("recalculates tier when prestige crosses a boundary", () => {
    const talent = createMockTalent({
      id: "t1",
      prestige: 88,
      tier: "B_LIST",
      draw: 60,
      fee: 5_000_000,
      momentum: 60,
    });
    const project = hitFilm();
    wireProject(state, project, [talent]);

    const next = applyImpacts(state, evaluateReleaseProgression(state, [project]));
    const updated = next.entities.talents["t1"];
    expect(updated.prestige).toBeGreaterThanOrEqual(90);
    expect(updated.tier).toBe("A_LIST");
  });

  it("progresses every contracted talent rather than a random subset", () => {
    const talents = [1, 2, 3, 4, 5, 6].map((i) =>
      createMockTalent({ id: `t${i}`, prestige: 40, momentum: 50 })
    );
    const project = hitFilm();
    wireProject(state, project, talents);

    const next = applyImpacts(state, evaluateReleaseProgression(state, [project]));
    for (const t of talents) {
      expect(next.entities.talents[t.id].prestige).toBeGreaterThan(40);
    }
  });

  it("is deterministic: identical inputs produce identical impacts", () => {
    const talent = createMockTalent({ id: "t1", prestige: 40, momentum: 50 });
    const project = hitFilm();
    wireProject(state, project, [talent]);
    const a = evaluateReleaseProgression(state, [project]);
    const b = evaluateReleaseProgression(state, [project]);
    expect(a).toEqual(b);
  });

  it("skips talent whose contracts are not attached to the released project", () => {
    const attached = createMockTalent({ id: "ta", prestige: 40, momentum: 50 });
    const outsider = createMockTalent({ id: "to", prestige: 40, momentum: 50 });
    const project = hitFilm();
    wireProject(state, project, [attached]);
    state.entities.talents["to"] = outsider;

    const next = applyImpacts(state, evaluateReleaseProgression(state, [project]));
    expect(next.entities.talents["to"].prestige).toBe(40);
  });
});
