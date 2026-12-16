import type { GameState } from "@/engine/types";
import type { StateImpact } from "@/engine/types/state.types";
import {
  PROMOTION_MEMORY_WEEKS,
  WEEK_SUMMARIES_RETAINED,
  SUMMARY_FULL_FIDELITY_WEEKS,
} from "./retentionPolicy";

/**
 * RetentionSystem — the single enforcement pass for the documented retention
 * policy (Phase 7 item 2). Called once per week by WeekCoordinator.
 *
 * Purely deterministic: no rng, no clock — every decision is a function of
 * canonical state. Removal happens exclusively through typed impacts.
 *
 * Policy (see retentionPolicy.ts for rationale):
 * - talk-show appearances / photoshoots older than PROMOTION_MEMORY_WEEKS expire;
 *   their gameplay effects were applied at creation and calculateMarketingBuzz
 *   honors the same window, so nothing gameplay-significant is lost.
 * - expired UNACCEPTED TV recommendations are pruned; accepted ones survive as
 *   player action history.
 * - week summaries compact to the most recent WEEK_SUMMARIES_RETAINED entries.
 */
/**
 * @param effectiveWeek the week being produced by this tick (context.week) —
 * retention must evaluate expiry as-of the week the state will END at, not
 * the pre-increment state.week. Evaluating pre-increment created a fencepost
 * where expired records survived one week past policy (Phase 7 invariant).
 */
export function processRetention(state: GameState, effectiveWeek?: number): StateImpact[] {
  const impacts: StateImpact[] = [];
  const week = effectiveWeek ?? state.week ?? 0;

  // ── marketing promotions ──────────────────────────────────────────────
  const marketing = state.relationships?.marketingPromotions;
  if (marketing) {
    const survivingShows: typeof marketing.talkShowAppearances = {};
    const survivingShoots: typeof marketing.photoshoots = {};
    let pruned = false;

    for (const [id, appearance] of Object.entries(marketing.talkShowAppearances ?? {})) {
      if (week - appearance.week <= PROMOTION_MEMORY_WEEKS) {
        survivingShows[id] = appearance;
      } else {
        pruned = true;
      }
    }
    for (const [id, shoot] of Object.entries(marketing.photoshoots ?? {})) {
      if (week - shoot.week <= PROMOTION_MEMORY_WEEKS) {
        survivingShoots[id] = shoot;
      } else {
        pruned = true;
      }
    }

    if (pruned) {
      impacts.push({
        type: "MARKETING_PROMOTIONS_UPDATED",
        payload: { talkShowAppearances: survivingShows, photoshoots: survivingShoots },
      } as StateImpact);
    }
  }

  // ── TV recommendations ────────────────────────────────────────────────
  const recs = state.tvRecommendations?.recommendations;
  if (recs) {
    const surviving: typeof recs = {};
    let pruned = false;
    for (const [id, rec] of Object.entries(recs)) {
      const expired = week > rec.expiresWeek;
      if (!expired || rec.accepted) {
        surviving[id] = rec;
      } else {
        pruned = true;
      }
    }
    if (pruned) {
      impacts.push({
        type: "TV_RECOMMENDATION_STATE_UPDATED",
        payload: { tvRecommendations: surviving },
      } as StateImpact);
    }
  }

  // ── week summaries: count cap + age-tiered compaction ─────────────────
  const summaries = state.weekSummaries ?? [];
  if (summaries.length > 0) {
    let changed = false;
    // compaction: summaries beyond the fidelity window drop their news-event
    // payloads (the news feed is recency-oriented) while keeping the
    // financial/project record — intentional compaction, not silent loss.
    const compacted = summaries.map((summary) => {
      const age = week - summary.toWeek;
      const isCompact = (summary.newsEvents?.length ?? 0) === 0;
      if (age > SUMMARY_FULL_FIDELITY_WEEKS && !isCompact) {
        changed = true;
        return { ...summary, newsEvents: [] };
      }
      return summary;
    });
    let next = changed ? compacted : summaries;
    if (next.length > WEEK_SUMMARIES_RETAINED) {
      next = next.slice(-WEEK_SUMMARIES_RETAINED);
      changed = true;
    }
    if (changed) {
      impacts.push({
        type: "WEEK_SUMMARIES_UPDATED",
        payload: { summaries: next },
      } as StateImpact);
    }
  }

  return impacts;
}
