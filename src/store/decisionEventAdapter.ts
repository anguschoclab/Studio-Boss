import type { StateImpact, WeekSummary } from "@/engine/types";
import type { ModalType, ModalPayload, PendingDecision } from "@/engine/types/modal.types";
import { ACHIEVEMENT_CATALOGUE } from "@/engine/systems/AchievementsSystem";

/**
 * THE single store-side decision-event adapter (Phase 6 item 4).
 *
 * The engine emits typed domain events; this module is the ONLY place that
 * maps them onto UI modal entries. Blocking decisions arrive as
 * DECISION_CREATED impacts (and persist canonically in
 * state.pendingDecisions); informational modals derive from typed domain
 * facts (AWARDS_RECORDED, ACHIEVEMENT_UNLOCKED) or the week summary itself.
 *
 * Exactly-once: entries for persisted decisions carry `decisionId` so the UI
 * store can dedupe rehydrated entries against ones already queued.
 */

export interface ModalEntry {
  type: ModalType;
  payload: ModalPayload;
  /** Present iff the entry is backed by a canonical pending decision. */
  decisionId?: string;
  priority: number;
}

/** Informational modals keep the priorities their emitters historically used. */
const PRIORITY = {
  SUMMARY: 1000, // the week's frame — surfaces first, as it always has
  ACHIEVEMENT: 80,
  AWARDS: 50,
  GAME_OVER: 200,
} as const;

function decisionToEntry(decision: PendingDecision): ModalEntry {
  return {
    type: decision.type,
    payload: decision.payload as ModalPayload,
    decisionId: decision.id,
    priority: decision.priority ?? 10,
  };
}

/**
 * Maps one tick's impact stream to modal entries. When a week summary is
 * supplied (the tick path), the SUMMARY entry is always present and carries
 * the REAL summary object — never a re-derived copy. Player-action paths
 * pass no summary and get only decision/informational entries.
 * Entries are ordered: SUMMARY first, then everything else by priority desc
 * with stable emission-order tiebreak.
 */
export function mapImpactsToModalEntries(
  impacts: StateImpact[],
  summary?: WeekSummary
): ModalEntry[] {
  const entries: ModalEntry[] = summary
    ? [{ type: "SUMMARY", payload: summary as ModalPayload, priority: PRIORITY.SUMMARY }]
    : [];

  // Awards: group every AWARDS_RECORDED in the tick into one ceremony modal,
  // mirroring the coordinator bridge this adapter replaces.
  const awardsImpacts = impacts.filter((i) => i.type === "AWARDS_RECORDED");
  if (awardsImpacts.length > 0) {
    const allAwards = awardsImpacts.flatMap((i) => {
      const payload = i.payload as { awards?: import("@/engine/types").Award[] };
      return payload.awards ?? [];
    });
    if (allAwards.length > 0) {
      const body =
        (allAwards[0] as unknown as Record<string, unknown>)?.body || "Annual Industry Awards";
      entries.push({
        type: "AWARDS",
        payload: {
          week: summary?.toWeek,
          year: summary ? Math.floor((summary.toWeek - 1) / 52) + 1 : undefined,
          awards: allAwards,
          body,
        } as ModalPayload,
        priority: PRIORITY.AWARDS,
      });
    }
  }

  for (const impact of impacts) {
    if (impact.type === "DECISION_CREATED") {
      const decision = (impact.payload as { decision: PendingDecision }).decision;
      entries.push(decisionToEntry(decision));
    } else if (impact.type === "ACHIEVEMENT_UNLOCKED") {
      const { achievementId, major } = impact.payload as { achievementId: string; major?: boolean };
      if (!major) continue; // minor unlocks are news-only — no modal interruption
      const def = ACHIEVEMENT_CATALOGUE.find((a) => a.id === achievementId);
      entries.push({
        type: "ACHIEVEMENT_UNLOCKED",
        payload: {
          achievementId,
          name: def?.name ?? achievementId,
          description: def?.description ?? "",
          week: summary?.toWeek ?? 0,
        } as ModalPayload,
        priority: PRIORITY.ACHIEVEMENT,
      });
    }
  }

  // Stable priority ordering: SUMMARY (when present) stays first; the rest
  // sort by priority desc with stable tiebreak.
  if (summary) {
    const [summaryEntry, ...rest] = entries;
    rest.sort((a, b) => b.priority - a.priority);
    return [summaryEntry, ...rest];
  }
  entries.sort((a, b) => b.priority - a.priority);
  return entries;
}

/**
 * Rehydrates modal entries from canonical pending decisions after a load.
 * Ordered by priority desc, then creation week — the same surface order a
 * fresh tick would have produced.
 */
export function rehydrateDecisionEntries(pendingDecisions: PendingDecision[]): ModalEntry[] {
  return pendingDecisions
    .map(decisionToEntry)
    .sort((a, b) => b.priority - a.priority);
}
