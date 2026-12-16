import type { GameState } from "../../types";
import type { TalentRole } from "../../types/talent.types";
import type { TVShowRecommendation, TVRoleType } from "../../types/tv-recommendations.types";

/**
 * TV recommendation acceptance — validation and role mapping (Phase 10
 * items 3+4). Pure functions shared by the store action and the UI, so the
 * disabled state a player sees is exactly the rejection the action would
 * produce — one source of truth, no divergent validation.
 */

export type TVAcceptanceBlocker =
  | "not-found"
  | "expired"
  | "already-accepted"
  | "talent-missing"
  | "talent-retired"
  | "talent-medical-leave"
  | "talent-in-production"
  | "insufficient-cash"
  | "role-mismatch";

export interface TVAcceptanceValidation {
  ok: boolean;
  blocker?: TVAcceptanceBlocker;
  /** Human-honest explanation for UI display. */
  reason?: string;
  /** The real cost — the talent's actual fee, not the estimate. */
  cost?: number;
  /** The honest contract role for this recommendation. */
  role?: TalentRole;
}

/** Honest role mapping (item 4): acting roles map to actor contracts;
 * showrunner/creator map to writer when the talent writes, producer when
 * they don't — because a showrunner IS a writer-producer in reality, and
 * the contract must reflect what the talent can actually do. */
export function mapRecommendationRole(
  roleType: TVRoleType,
  talentRoles: readonly TalentRole[]
): TalentRole | null {
  switch (roleType) {
    case "lead":
    case "recurring":
    case "series_regular":
    case "guest_star":
      return talentRoles.includes("actor") ? "actor" : null;
    case "showrunner":
    case "creator":
      if (talentRoles.includes("writer")) return "writer";
      if (talentRoles.includes("producer")) return "producer";
      return null;
  }
}

export function validateTVRecommendationAcceptance(
  state: GameState,
  recommendationId: string
): TVAcceptanceValidation {
  const rec: TVShowRecommendation | undefined =
    state.tvRecommendations?.recommendations?.[recommendationId];
  if (!rec) return { ok: false, blocker: "not-found", reason: "Recommendation no longer exists" };
  if (rec.accepted) {
    return { ok: false, blocker: "already-accepted", reason: "Already in development" };
  }
  if (rec.expiresWeek <= state.week) {
    return { ok: false, blocker: "expired", reason: "This opportunity has expired" };
  }

  const talent = state.entities.talents?.[rec.talentId];
  // death removes talents from the pool entirely (TALENT_REMOVED), so
  // deceased is covered by missing — there is no separate death marker.
  if (!talent)
    return { ok: false, blocker: "talent-missing", reason: "Talent no longer available" };
  if (talent.retired) {
    return { ok: false, blocker: "talent-retired", reason: `${talent.name} is retired` };
  }
  if (talent.onMedicalLeave) {
    return {
      ok: false,
      blocker: "talent-medical-leave",
      reason: `${talent.name} is on medical leave`,
    };
  }

  // Honest role mapping — a non-actor can't take acting roles, a non-writer
  // can't showrun.
  const talentRoles: readonly TalentRole[] = talent.roles ?? ["actor"];
  const role = mapRecommendationRole(rec.roleType, talentRoles);
  if (role === null) {
    const craft =
      rec.roleType === "showrunner" || rec.roleType === "creator" ? "writing/producing" : "acting";
    return {
      ok: false,
      blocker: "role-mismatch",
      reason: `${talent.name} does not work in ${craft}`,
    };
  }

  // Contract conflict validation: a series commitment conflicts with any
  // in-production engagement — shooting schedules don't overlap.
  const contracts = state.entities.contracts ?? {};
  for (const cid in contracts) {
    const c = contracts[cid];
    if (c?.talentId !== rec.talentId) continue;
    const project = state.entities.projects?.[c.projectId];
    if (project && project.state === "production") {
      return {
        ok: false,
        blocker: "talent-in-production",
        reason: `${talent.name} is currently shooting — unavailable until production wraps`,
      };
    }
  }

  // Cash validation against the REAL cost — the talent's actual fee, which is
  // what the project economics will charge. The recommendation's estimatedFee
  // is a scouting estimate; the UI must show the real number.
  const cost = talent.fee ?? 0;
  if ((state.finance?.cash ?? 0) < cost) {
    return {
      ok: false,
      blocker: "insufficient-cash",
      reason: `Requires $${cost.toLocaleString()} to sign ${talent.name}`,
      cost,
    };
  }

  return { ok: true, cost, role };
}
