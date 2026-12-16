/**
 * Retention policy — the single documented lifecycle contract for long-lived
 * generated records (Phase 7 item 2).
 *
 * Measured pre-policy growth at week 30 (seed 12345): marketingPromotions
 * 1.9MB (3,281 talk shows + 2,155 photoshoots, never expiring),
 * tvRecommendations 1.95MB (3,879 records, expiry designed but unenforced),
 * weekSummaries 842KB and linear (~27KB/week, capped only at 200 entries).
 *
 * Policy rationale:
 * - Promotions apply their prestige/star-meter effects AT CREATION. Their only
 *   lingering gameplay read is `calculateMarketingBuzz`, which now honors the
 *   same memory window — so records older than the window have zero gameplay
 *   significance and expire honestly rather than silently accumulating.
 * - TV recommendations carry their own `expiresWeek` by design; expiry is
 *   enforced here. Accepted recommendations survive expiry because they
 *   represent player action history.
 * - Week summaries are the player's news/recap history. A rolling game-year
 *   (52 weeks) preserves meaningful look-back without unbounded growth; the
 *   previous 200-entry cap was a ~5MB leak in long campaigns.
 */

/** Weeks a talk-show appearance or photoshoot remains gameplay-relevant. */
export const PROMOTION_MEMORY_WEEKS = 6;

/** Rolling count of week summaries retained — one game-year of history. */
export const WEEK_SUMMARIES_RETAINED = 52;

/** Weeks a summary keeps full fidelity (news events, project updates).
 * Measured anatomy at week 60: ~37KB of newsEvents per summary — the news feed
 * is recency-oriented, so older summaries compact to their financial/project
 * record intentionally rather than growing unbounded (2.1MB at week 60). */
export const SUMMARY_FULL_FIDELITY_WEEKS = 12;
