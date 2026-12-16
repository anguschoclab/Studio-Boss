import type { GameState } from "@/engine/types";
import type { StateImpact } from "@/engine/types/state.types";
import { getPlayerId } from "@/engine/utils/ownership";

/**
 * PactLifecycleSystem — the single production lifecycle for talent pacts
 * (Phase 7 item 4). Called once per week by WeekCoordinator.
 *
 * Contract:
 * - canonical dates: `endDate` is the last week the pact is active; a pact
 *   expires when the current week passes it. The legacy `weeksRemaining`
 *   decrement field is not consulted — it was the divergent SchedulingEngine
 *   lifecycle that never charged overhead and never ran.
 * - exactly-once overhead: one FINANCE_TRANSACTION per active player pact per
 *   week. Exactly-once is structural — the coordinator invokes this system
 *   exactly once per tick — and each impact is a single atomic charge, never
 *   a repeating effect.
 * - expiry/termination emit DEAL_UPDATED (expire | terminate) so the reducer
 *   moves the pact into expiredDeals with the correct status, plus NEWS_ADDED
 *   so the player sees the lifecycle event.
 * - termination triggers: talent retired or deceased (deathWeek set).
 * - rival-owned pacts are ignored — rival economics are simulated separately.
 *
 * Deterministic: no rng, no clock reads.
 */
export function processPactLifecycle(state: GameState): StateImpact[] {
  const impacts: StateImpact[] = [];
  const deals = state.deals?.activeDeals;
  if (!deals || deals.length === 0) return impacts;

  const week = state.week;
  const playerId = getPlayerId(state);

  for (const pact of deals) {
    if (pact.status !== "active") continue;

    const talent = state.entities.talents[pact.talentId];
    // Gone means: removed from the pool entirely (death removes the entity —
    // TALENT_REMOVED carries deathWeek in its payload, it is never written
    // onto the talent, so probing it here was a dead check) or retired.
    const talentGone = !talent || Boolean(talent.retired);

    // termination takes precedence over expiry: the deal ends because the
    // talent is gone, not because time ran out.
    if (talentGone) {
      impacts.push({
        type: "DEAL_UPDATED",
        payload: { action: "terminate", deal: pact },
      } as StateImpact);
      impacts.push({
        type: "NEWS_ADDED",
        payload: {
          headline: `${talent?.name ?? "Talent"} pact terminated`,
          description: `The ${pact.type.replace(/_/g, " ")} deal with ${talent?.name ?? "the talent"} has been terminated.`,
          talentId: pact.talentId,
        },
      } as StateImpact);
      continue;
    }

    if (week >= pact.endDate) {
      impacts.push({
        type: "DEAL_UPDATED",
        payload: { action: "expire", deal: pact },
      } as StateImpact);
      impacts.push({
        type: "NEWS_ADDED",
        payload: {
          headline: `${talent?.name ?? "Talent"} pact expires`,
          description: `The ${pact.type.replace(/_/g, " ")} deal with ${talent?.name ?? "the talent"} has run its course.`,
          talentId: pact.talentId,
        },
      } as StateImpact);
      continue;
    }

    // active player pact → exactly one overhead charge this week
    if (pact.studioId === playerId && pact.weeklyOverhead > 0) {
      impacts.push({
        type: "FINANCE_TRANSACTION",
        payload: {
          amount: -pact.weeklyOverhead,
          description: `Weekly overhead for ${talent?.name ?? "talent"} pact`,
          targetId: "player",
        },
      } as StateImpact);
    }
  }

  return impacts;
}
