import {
  GameState,
  RivalStudio,
  StudioMotivation,
  StateImpact,
  SeriesProject,
} from "@/engine/types";
import { RandomGenerator } from "../../utils/rng";
import {
  determineSyndicationTier,
  getSyndicationImpact,
  calculateSyndicationProgress,
} from "../ip/syndicationEngine";
import { SyndicationTier } from "../../data/syndicationConfig";
import { getSimMemory } from "../../core/simMemory";
import { countRivalProjects } from "../../utils";

/**
 * Utility Scores for each Studio Motivation.
 * Each function returns a weight (0-100) based on the current context.
 */
const MotivationScores: Record<StudioMotivation, (rival: RivalStudio, state: GameState) => number> =
  {
    // 🎭 The Method Actor Tuning: Studio motivations emerge dynamically from their material conditions.
    // Desperate studios with low cash heavily index towards CASH_CRUNCH.
    CASH_CRUNCH: (rival) => {
      if (rival.cash < 5000000) return 100;
      if (rival.cash < 10000000) return 60;
      return 0;
    },
    // 🎭 The Method Actor Tuning: Wealthy or highly prestigious studios chase awards, but so do aggressive upstarts looking for credibility.
    AWARD_CHASE: (rival) => {
      let score = rival.prestige > 75 ? 85 : 30;
      if (rival.prestige < 40 && rival.motivationProfile?.aggression > 60) score += 40; // Desperate for credibility
      if (rival.cash > 15000000 && rival.prestige > 70) score += 40; // Rich studios pivot to awards
      return score;
    },
    // 🎭 The Method Actor Tuning: Cash-rich studios aggressively focus on building franchises to secure long-term revenue.
    FRANCHISE_BUILDING: (rival, state) => {
      // Canonical project census — rival.projects is a dead parallel map.
      let score = countRivalProjects(state, rival) >= 4 ? 60 : 20;
      if (rival.cash > 10000000) score += 40; // Got cash, want IP
      if (rival.cash > 20000000) score += 30; // Extreme cash makes them hoard IP
      return score;
    },
    // 🎭 The Method Actor Tuning: Highly aggressive studios naturally lean towards market disruption, especially if they have cash to burn.
    MARKET_DISRUPTION: (rival) => {
      let score = rival.motivationProfile?.aggression > 70 ? 75 : 10;
      if (rival.cash > 15000000) score += 20; // Enough cash to cause trouble
      if (rival.prestige > 75 && rival.motivationProfile?.aggression > 70) score += 40; // Prestige bullies
      return score;
    },
    // 🎭 The Method Actor Tuning: Stability is the fallback for wealthy, low-aggression studios.
    STABILITY: (rival) =>
      rival.cash > 5000000 && rival.motivationProfile?.aggression < 50 ? 80 : 20,
  };

/**
 * AI Decision Brain (Target C1).
 * Pure function that evaluates the best focus for a Rival Studio.
 */
export function calculateMotivationScores(
  rival: RivalStudio,
  state: GameState,
  rng: RandomGenerator
): Record<StudioMotivation, number> {
  const profileMap: Record<StudioMotivation, keyof import("@/engine/types").MotivationProfile> = {
    CASH_CRUNCH: "financial",
    AWARD_CHASE: "prestige",
    FRANCHISE_BUILDING: "legacy",
    MARKET_DISRUPTION: "aggression",
    STABILITY: "financial",
  };

  // Flop-history-aware adjustments (Gap 3)
  const flopHistory = getSimMemory(state).flops?.[rival.id];
  const recentFlopWeeks = flopHistory
    ? flopHistory.flopWeeks.filter((w) => state.week - w <= 52)
    : [];
  const recentMajorFlops = recentFlopWeeks.length;
  const hasCatastrophicFlop = flopHistory
    ? flopHistory.catastrophicFlops > 0 && flopHistory.flopWeeks.some((w) => state.week - w <= 52)
    : false;

  const flopAdjustments: Partial<Record<StudioMotivation, number>> = {};
  if (recentMajorFlops >= 1) {
    flopAdjustments["CASH_CRUNCH"] = (flopAdjustments["CASH_CRUNCH"] || 0) + 15;
    flopAdjustments["STABILITY"] = (flopAdjustments["STABILITY"] || 0) + 10;
    flopAdjustments["FRANCHISE_BUILDING"] = (flopAdjustments["FRANCHISE_BUILDING"] || 0) - 10;
    flopAdjustments["MARKET_DISRUPTION"] = (flopAdjustments["MARKET_DISRUPTION"] || 0) - 10;
  }
  if (recentMajorFlops >= 2) {
    flopAdjustments["CASH_CRUNCH"] = (flopAdjustments["CASH_CRUNCH"] || 0) + 10;
    flopAdjustments["STABILITY"] = (flopAdjustments["STABILITY"] || 0) + 10;
    flopAdjustments["FRANCHISE_BUILDING"] = (flopAdjustments["FRANCHISE_BUILDING"] || 0) - 10;
    flopAdjustments["MARKET_DISRUPTION"] = (flopAdjustments["MARKET_DISRUPTION"] || 0) - 10;
  }
  if (hasCatastrophicFlop) {
    flopAdjustments["CASH_CRUNCH"] = (flopAdjustments["CASH_CRUNCH"] || 0) + 30;
    flopAdjustments["STABILITY"] = (flopAdjustments["STABILITY"] || 0) + 15;
    flopAdjustments["MARKET_DISRUPTION"] = (flopAdjustments["MARKET_DISRUPTION"] || 0) - 25;
  }

  const scores: Record<StudioMotivation, number> = {
    CASH_CRUNCH: 0,
    AWARD_CHASE: 0,
    FRANCHISE_BUILDING: 0,
    MARKET_DISRUPTION: 0,
    STABILITY: 0,
  };

  // ⚡ Bolt Optimization: Replaced Object.entries().forEach with a for...in loop to avoid intermediate array allocation
  for (const key in MotivationScores) {
    if (!Object.prototype.hasOwnProperty.call(MotivationScores, key)) continue;
    const motivation = key as StudioMotivation;
    const scorer = MotivationScores[motivation];
    const baseScore = scorer(rival, state);
    const profileKey = profileMap[motivation];
    const bias =
      Number(rival.motivationProfile?.[profileKey as keyof typeof rival.motivationProfile]) || 0;
    const flopAdj = flopAdjustments[motivation] || 0;
    const variance = rng.range(-5, 5);
    scores[motivation] = baseScore + bias + flopAdj + variance;
  }

  return scores;
}

export function calculateRivalMotivation(
  rival: RivalStudio,
  state: GameState,
  rng: RandomGenerator
): StudioMotivation {
  const scores = calculateMotivationScores(rival, state, rng);

  let bestScore = -1;
  let bestMotivation: StudioMotivation = "STABILITY";

  // ⚡ Bolt Optimization: Replaced Object.keys().forEach with a for...in loop to avoid array allocations in high-frequency AI ticks.
  for (const motivation in scores) {
    if (!Object.prototype.hasOwnProperty.call(scores, motivation)) continue;
    const typedMotivation = motivation as StudioMotivation;
    if (scores[typedMotivation] > bestScore) {
      bestScore = scores[typedMotivation];
      bestMotivation = typedMotivation;
    }
  }

  return bestMotivation;
}

/**
 * Weekly tick to update AI mindsets across the industry.
 */
export function tickAIMinds(
  state: GameState,
  rng: RandomGenerator,
  plans?: Record<string, { motivation: StudioMotivation }>
): StateImpact[] {
  const impacts: StateImpact[] = [];

  const rivalsObj = state.entities.rivals || {};
  for (const rivalId in rivalsObj) {
    const rival = rivalsObj[rivalId];
    // When the weekly planner ran, it already derived motivation (including the
    // award-starved override) and wrote it via RIVAL_UPDATED — consume its
    // decision rather than re-deriving a possibly divergent one.
    let newMotivation: StudioMotivation;
    if (plans && plans[rivalId]) {
      newMotivation = plans[rivalId].motivation;
    } else {
      newMotivation = calculateRivalMotivation(rival, state, rng);

      // Rivals that haven't won an award in 2+ years drift toward AWARD_CHASE
      const lastAwardWin = rival.lastAwardWin;
      const weeksSinceLastAward = lastAwardWin ? state.week - lastAwardWin : 999;
      const awardStarvedThreshold = rival.prestige > 75 ? 52 : 104;

      if (
        weeksSinceLastAward > awardStarvedThreshold &&
        newMotivation !== "AWARD_CHASE" &&
        rng.next() < 0.15
      ) {
        newMotivation = "AWARD_CHASE";
      }

      impacts.push({
        type: "RIVAL_UPDATED",
        payload: {
          rivalId: rival.id,
          update: { currentMotivation: newMotivation },
        },
      });
    }

    // CASH_CRUNCH rivals seek emergency financing when nearly broke
    if (newMotivation === "CASH_CRUNCH" && rival.cash < 2_000_000 && rng.next() < 0.12) {
      const loanAmount = rng.range(5_000_000, 15_000_000);
      impacts.push({
        type: "FINANCE_TRANSACTION",
        payload: {
          amount: loanAmount,
          description: "Emergency credit facility",
          targetId: rival.id,
        },
      });
      impacts.push({
        type: "NEWS_ADDED",
        payload: {
          headline: `${rival.name} SECURES EMERGENCY FINANCING`,
          description: `${rival.name} draws on a credit facility to stabilise operations amid cash pressure.`,
        },
      } as import("@/engine/types").StateImpact);
    }

    // Syndication royalties are passive income — they pay any rival with a
    // qualifying catalog regardless of current motivation. Tracking the
    // catalog's syndication potential, however, is motivation-gated.
    const tvProjects: SeriesProject[] = [];
    const projectsObj = state.entities.projects || {};
    for (const projectId in projectsObj) {
      const p = projectsObj[projectId];
      if (
        p.ownerId === rival.id &&
        p.state === "released" &&
        p.format === "tv" &&
        "tvDetails" in p
      ) {
        tvProjects.push(p as SeriesProject);
      }
    }

    const TIER_ORDER: Record<SyndicationTier, number> = { NONE: 0, BRONZE: 1, SILVER: 2, GOLD: 3 };
    const BASE_SYNDICATION_REVENUE = 150_000;

    let syndicatedCount = 0;
    let nearSyndicationCount = 0;
    let bestTier: SyndicationTier = "NONE";
    let weeklyRevenue = 0;
    let milestoneShow: { title: string; tier: SyndicationTier } | null = null;

    for (const show of tvProjects) {
      const episodes = show.tvDetails?.episodesAired ?? 0;
      const genre = show.genre || "Drama";
      const tier = determineSyndicationTier(episodes, genre);

      if (tier !== "NONE") {
        syndicatedCount++;
        const impact = getSyndicationImpact(tier);
        weeklyRevenue += Math.round(BASE_SYNDICATION_REVENUE * impact.revenueMultiplier);
        if (TIER_ORDER[tier] > TIER_ORDER[bestTier]) {
          bestTier = tier;
          milestoneShow = { title: show.title, tier };
        }
      } else {
        const progress = calculateSyndicationProgress(episodes, genre);
        if (progress.progress >= 80) {
          nearSyndicationCount++;
        }
      }
    }

    if (newMotivation === "FRANCHISE_BUILDING") {
      // Milestones are keyed off simMemory (persists across motivation changes)
      // rather than rival.syndicationPotential, which is cleared on exit — a
      // rival re-entering FRANCHISE_BUILDING must not re-announce old news. The
      // field is kept as a fallback so pre-existing tracked state still counts.
      const announced =
        (getSimMemory(state).syndication ?? {})[rival.id] ?? rival.syndicationPotential;
      const isNewMilestone =
        milestoneShow !== null &&
        (announced === undefined ||
          syndicatedCount > announced.syndicatedCount ||
          TIER_ORDER[bestTier] > TIER_ORDER[announced.bestTier]);

      impacts.push({
        type: "RIVAL_UPDATED",
        payload: {
          rivalId: rival.id,
          update: {
            syndicationPotential: {
              syndicatedCount,
              bestTier,
              nearSyndicationCount,
              weeklyRevenue,
            },
          },
        },
      });

      if (isNewMilestone && milestoneShow) {
        impacts.push({
          type: "NEWS_ADDED",
          payload: {
            headline: `${rival.name.toUpperCase()} IP ENTERS SYNDICATION`,
            description: `${rival.name}'s "${milestoneShow.title}" has reached ${milestoneShow.tier} tier syndication, unlocking passive revenue streams.`,
          },
        } as StateImpact);
        impacts.push({
          type: "SIM_MEMORY_UPDATED",
          payload: {
            update: {
              syndication: {
                ...state.simMemory.syndication,
                [rival.id]: { syndicatedCount, bestTier },
              },
            },
          },
        } as StateImpact);
      }
    } else if (rival.syndicationPotential !== undefined) {
      // Motivation moved on — clear stale tracking while royalties keep paying.
      impacts.push({
        type: "RIVAL_UPDATED",
        payload: {
          rivalId: rival.id,
          update: { syndicationPotential: undefined },
        },
      });
    }

    if (weeklyRevenue > 0) {
      impacts.push({
        type: "FINANCE_TRANSACTION",
        payload: {
          amount: weeklyRevenue,
          description: "TV syndication royalties",
          targetId: rival.id,
        },
      });
    }
  }

  return impacts;
}
