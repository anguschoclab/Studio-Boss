import { GameState, StateImpact } from "@/engine/types";
import { RandomGenerator } from "../../utils/rng";
import { RatingMarket } from "../../types/project.types";
import { MARKET_CONFIGS } from "../../data/ratingMarkets";
import { Project } from "../../types/project.types";
import { BardResolver } from "../bardResolver";

/**
 * Market-ban consequence events for the ratings pipeline.
 *
 * Only the banned-in-market event survives consolidation honestly: it
 * reports a real mechanic (regional bans now genuinely cost revenue).
 * The old generic generateStudioRatingEvent variants ("rating_controversy",
 * "foreign_market_cut") invented controversies and alternate cuts that no
 * game mechanic backs, and were deleted rather than wired.
 *
 * Emits canonical typed impacts — the pre-consolidation version returned
 * the legacy untyped bag format and was never callable.
 */
export function generateMarketBanScandal(
  project: Project,
  bannedMarkets: RatingMarket[],
  week: number,
  state: GameState,
  rng: RandomGenerator
): StateImpact[] {
  if (bannedMarkets.length === 0) return [];

  const allNewsEvents = (state.weekSummaries || []).flatMap((s) => s.newsEvents || []);
  const alreadyReported = allNewsEvents.some(
    (e) => e.headline.includes(project.title) && e.headline.includes("BANNED")
  );
  if (alreadyReported) return [];

  const primaryBan = bannedMarkets[0];
  const marketName = MARKET_CONFIGS[primaryBan]?.displayName ?? primaryBan;
  const extraCount = bannedMarkets.length - 1;

  const suffix =
    extraCount > 0 ? ` (and ${extraCount} other market${extraCount > 1 ? "s" : ""})` : "";
  const headline = `"${project.title}" BANNED in ${marketName}${suffix}`;

  const prestigeLoss = Math.min(15, bannedMarkets.length * 3);

  return [
    {
      type: "NEWS_ADDED",
      payload: {
        headline,
        description: BardResolver.resolve({
          domain: "Industry",
          subDomain: "Scandal",
          intensity: 20,
          tone: "Trade",
          context: { project: project.title, market: marketName },
          rng,
        }),
        category: "scandal",
        projectId: project.id,
      },
    },
    {
      type: "PRESTIGE_CHANGED",
      payload: { amount: -prestigeLoss },
    },
  ];
}
