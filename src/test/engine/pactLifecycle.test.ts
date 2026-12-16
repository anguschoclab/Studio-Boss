import { describe, it, expect } from "vitest";
import { initializeGame } from "@/engine/core/gameInit";
import { WeekCoordinator } from "@/engine/services/WeekCoordinator";
import { processPactLifecycle } from "@/engine/systems/deals/PactLifecycleSystem";
import { applyImpacts } from "@/engine/core/impactReducer";
import type { TalentPact } from "@/engine/types";

/**
 * T4 — pact lifecycle (Phase 7 items 4+5).
 *
 * Pacts are real recurring-cost deals: canonical endDate expiry, exactly-once
 * weekly overhead charging, termination on retirement/death, and news effects.
 * The legacy SchedulingEngine.processPacts decrement-only divergence is deleted.
 */
function makePact(overrides: Partial<TalentPact> = {}): TalentPact {
  return {
    id: "pact-1",
    talentId: "talent-1",
    studioId: "studio-1",
    type: "first_look",
    startDate: 1,
    endDate: 10,
    weeklyOverhead: 50_000,
    exclusivity: true,
    status: "active",
    ...overrides,
  };
}

/** A pact owned by the actual player studio of the given state. */
function playerPact(
  state: { studio: { id: string } },
  overrides: Partial<TalentPact> = {}
): TalentPact {
  return makePact({ studioId: state.studio.id, ...overrides });
}

function stateWithPact(pact: TalentPact, week = 5) {
  const base = initializeGame("PactTest", "major", 777);
  const owned = {
    ...pact,
    studioId: pact.studioId === "studio-1" ? base.studio.id : pact.studioId,
  };
  // The pact talent must exist in the pool — absent talent means the pact
  // terminates (death detection). Inject a minimal entity for the pact's id.
  const talents = { ...base.entities.talents };
  if (!talents[owned.talentId]) {
    const donor = Object.values(talents)[0] as (typeof talents)[string] | undefined;
    if (donor) {
      talents[owned.talentId] = { ...donor, id: owned.talentId, name: "Pact Talent" };
    }
  }
  return {
    ...base,
    week,
    entities: { ...base.entities, talents },
    deals: { activeDeals: [owned], expiredDeals: [] },
  };
}

describe("pact lifecycle", () => {
  it("charges weekly overhead exactly once per week", () => {
    const state = stateWithPact(makePact());
    const cashBefore = state.finance.cash;

    const impacts = processPactLifecycle(state);
    const next = applyImpacts(state, impacts);
    expect(next.finance.cash).toBe(cashBefore - 50_000);

    // running the SAME week's impacts again is a new application — exactly-once
    // is structural (one pass per week in the coordinator), but a second pass
    // in the same week must still charge because cost is weekly-recurring by design.
    // The invariant that matters: ONE pass charges ONCE, not zero, not twice.
    const deductions = impacts.filter(
      (i) => i.type === "FINANCE_TRANSACTION" && (i.payload as { amount: number }).amount < 0
    );
    expect(deductions.length).toBe(1);
  });

  it("does not charge overhead for pacts owned by other studios", () => {
    const rivalPact = makePact({ studioId: "rival-x" });
    const state = stateWithPact(rivalPact);
    const impacts = processPactLifecycle(state);
    const playerDeductions = impacts.filter(
      (i) =>
        i.type === "FINANCE_TRANSACTION" &&
        ((i.payload as { targetId?: string }).targetId ?? "player") === "player"
    );
    expect(playerDeductions).toEqual([]);
  });

  it("expires pacts at canonical endDate with news and exactly-once move", () => {
    const state = stateWithPact(makePact({ endDate: 5 }), 5);
    const impacts = processPactLifecycle(state);
    const next = applyImpacts(state, impacts);

    expect(next.deals.activeDeals).toEqual([]);
    expect(next.deals.expiredDeals.length).toBe(1);
    expect(next.deals.expiredDeals[0].status).toBe("expired");

    const news = impacts.filter((i) => i.type === "NEWS_ADDED");
    expect(news.length).toBeGreaterThan(0);

    // an expired pact never charges overhead again
    const deductions = impacts.filter((i) => i.type === "FINANCE_TRANSACTION");
    expect(deductions).toEqual([]);
  });

  it("does not expire pacts before endDate", () => {
    const state = stateWithPact(makePact({ endDate: 20 }), 5);
    const impacts = processPactLifecycle(state);
    const next = applyImpacts(state, impacts);
    expect(next.deals.activeDeals.length).toBe(1);
    expect(next.deals.expiredDeals).toEqual([]);
  });

  it("terminates pacts of retired or deceased talent", () => {
    const state = stateWithPact(makePact());
    const talent = Object.values(state.entities.talents).find((t) => t.id) ?? null;
    // inject the pact's talent as retired
    const firstTalentId = Object.keys(state.entities.talents)[0];
    const retiredState = {
      ...state,
      entities: {
        ...state.entities,
        talents: {
          ...state.entities.talents,
          [firstTalentId]: { ...state.entities.talents[firstTalentId], retired: true },
        },
      },
      deals: {
        activeDeals: [makePact({ talentId: firstTalentId })],
        expiredDeals: [],
      },
    };
    expect(talent).toBeTruthy();
    const impacts = processPactLifecycle(retiredState);
    const next = applyImpacts(retiredState, impacts);

    expect(next.deals.activeDeals).toEqual([]);
    expect(next.deals.expiredDeals[0]?.status).toBe("terminated");
    // terminated pacts charge no further overhead
    expect(impacts.filter((i) => i.type === "FINANCE_TRANSACTION")).toEqual([]);
  });

  it("terminates pacts of talent removed from the pool (death)", () => {
    // Death removes the talent entity entirely via TALENT_REMOVED — the pact
    // must terminate rather than charging overhead for a ghost forever.
    const pactTalentId = "talent-1";
    const state = stateWithPact(makePact({ talentId: pactTalentId }));
    const withoutTalent = { ...state.entities.talents };
    delete withoutTalent[pactTalentId];
    const deadState = {
      ...state,
      entities: { ...state.entities, talents: withoutTalent },
    };
    const impacts = processPactLifecycle(deadState);
    const next = applyImpacts(deadState, impacts);

    expect(next.deals.activeDeals).toEqual([]);
    expect(next.deals.expiredDeals[0]?.status).toBe("terminated");
    expect(impacts.filter((i) => i.type === "FINANCE_TRANSACTION")).toEqual([]);
  });

  it("legacy SchedulingEngine.processPacts is deleted", async () => {
    const mod = await import("@/engine/systems/schedulingEngine");
    expect((mod.SchedulingEngine as Record<string, unknown>).processPacts).toBeUndefined();
  });

  it("integrates once per week through WeekCoordinator", () => {
    let state = initializeGame("PactIntegration", "major", 999);
    const talentId = Object.keys(state.entities.talents)[0];
    state = {
      ...state,
      deals: {
        activeDeals: [playerPact(state, { talentId, endDate: state.week + 3 })],
        expiredDeals: [],
      },
    };
    const result = WeekCoordinator.execute(state);

    // exactly one overhead charge in the whole tick
    const charges = result.impacts.filter(
      (i) =>
        i.type === "FINANCE_TRANSACTION" &&
        (i.payload as { description?: string }).description?.includes("pact")
    );
    expect(charges.length).toBe(1);

    // rigorous cash evidence: the same tick WITHOUT the pact differs from the
    // pact tick by exactly the overhead — tick revenue noise cancels out.
    // (both runs are deterministic from the same seed/state shape)
    const noPactResult = WeekCoordinator.execute({
      ...state,
      deals: { activeDeals: [], expiredDeals: [] },
    });
    expect(result.newState.finance.cash).toBe(noPactResult.newState.finance.cash - 50_000);

    // after endDate passes, the pact expires inside the normal tick
    let s = result.newState;
    while (s.week <= state.week + 4) {
      s = WeekCoordinator.execute(s).newState;
    }
    expect(s.deals.activeDeals).toEqual([]);
    expect(s.deals.expiredDeals.some((d) => d.id === "pact-1")).toBe(true);
  });
});
