import { GameState, StateImpact, Talent } from "../../types";
import { TIER_TO_NUMBER } from "./CareerProgression";
import { RandomGenerator } from "../../utils/rng";
import type { TvFormatKey, ReleaseModelKey } from "../../types/project.types";
import { TV_FORMAT_TAXONOMY, TV_FORMATS } from "../../data/tvFormats";
import {
  TVShowRecommendation,
  TVRecommendationCriteria,
  TVRecommendationConfig,
  TVRoleType,
  DEFAULT_TV_RECOMMENDATION_CONFIG,
  RELEASE_MODEL_PRESTIGE,
  ROLE_PRESTIGE_MULTIPLIERS,
  FAMILY_TITLE_TEMPLATES,
} from "../../types/tv-recommendations.types";

/**
 * TV Show Recommendation System
 *
 * Phase 10: speaks exclusively the canonical TV vocabulary — taxonomy families
 * and concrete TvFormatKeys from src/engine/data/tvFormats.ts, plus canonical
 * ReleaseModelKeys. There is no parallel genre/platform model.
 */

const RELEASE_MODELS: ReleaseModelKey[] = ["weekly", "split", "binge"];

/** Map a talent's film-style genre preference onto the canonical taxonomy
 * family it best overlaps — keyword matching against family ids and format
 * key names, deterministic (first match in taxonomy order). */
export function mapGenreToFamily(genrePreference: string): string | null {
  const g = genrePreference.toLowerCase().replace(/[^a-z]+/g, "_");
  for (const family of TV_FORMAT_TAXONOMY) {
    if (g.includes(family.id) || family.id.includes(g)) return family.id;
    // keyword overlap: e.g. "sci-fi" → scifi_fantasy, "crime" → thriller_crime
    for (const token of family.id.split("_")) {
      if (token.length > 3 && g.includes(token)) return family.id;
    }
    for (const format of family.formats) {
      for (const token of format.split("_")) {
        if (token.length > 3 && g.includes(token)) return family.id;
      }
    }
  }
  // well-known aliases the keyword pass can't see
  if (g.includes("sci") || g.includes("science")) return "scifi_fantasy";
  if (g.includes("romance") || g.includes("romantic")) return "drama";
  if (g.includes("crime") || g.includes("mystery")) return "thriller_crime";
  if (g.includes("western") || g.includes("period")) return "historical";
  return null;
}

/**
 * Calculate match score between talent and TV role
 */
function calculateMatchScore(
  criteria: TVRecommendationCriteria,
  roleType: TVRoleType,
  family: string,
  releaseModel: ReleaseModelKey,
  config: TVRecommendationConfig
): number {
  let score = 50; // Base score

  // Tier alignment
  const tierRoleMap: Record<number, TVRoleType[]> = {
    1: ["lead", "showrunner", "creator"],
    2: ["lead", "series_regular", "showrunner"],
    3: ["series_regular", "recurring", "guest_star"],
    4: ["guest_star", "recurring"],
  };

  const appropriateRoles = tierRoleMap[criteria.currentTier] || ["guest_star"];
  if (appropriateRoles.includes(roleType)) {
    score += 20;
  } else {
    score -= 15;
  }

  // Genre preference alignment — through the canonical family mapping
  if (criteria.preferredGenres.some((g) => mapGenreToFamily(g) === family)) {
    score += 15;
  }

  // Release-model prestige alignment with talent prestige
  const modelPrestige = RELEASE_MODEL_PRESTIGE[releaseModel];
  if (Math.abs(modelPrestige - criteria.currentPrestige) < 20) {
    score += 10;
  } else if (modelPrestige > criteria.currentPrestige + 30) {
    score -= 10; // exposure class above their current heat
  }

  // Personality fit
  const personalityFamilyMap: Record<string, string[]> = {
    charismatic: ["comedy", "drama", "action_military"],
    difficult: ["drama", "thriller_crime"],
    perfectionist: ["drama", "thriller_crime", "scifi_fantasy"],
    collaborative: ["comedy", "drama"],
  };

  if (criteria.personality && personalityFamilyMap[criteria.personality]?.includes(family)) {
    score += 10;
  }

  // Career trajectory alignment
  if (criteria.careerTrajectory === "rising" && roleType === "series_regular") {
    score += 15;
  } else if (criteria.careerTrajectory === "comeback" && roleType === "guest_star") {
    score += 10;
  } else if (criteria.careerTrajectory === "plateau" && roleType === "recurring") {
    score += 10;
  }

  // Skill alignment
  if (roleType === "showrunner" || roleType === "creator") {
    score += criteria.skills.writing * 0.3 + criteria.skills.directing * 0.2;
  } else if (roleType === "lead") {
    score += criteria.skills.acting * 0.4 + criteria.skills.stardom * 0.3;
  } else {
    score += criteria.skills.acting * 0.3 + criteria.skills.stardom * 0.2;
  }

  // Age appropriateness for role
  if (criteria.age < 25 && (roleType === "lead" || roleType === "showrunner")) {
    score -= 10;
  } else if (criteria.age > 55 && roleType === "guest_star") {
    score += 10; // Veteran guest stars
  }

  // Apply family and release-model weights
  score *= config.familyWeights[family] ?? 1.0;
  score *= config.releaseModelWeights[releaseModel] ?? 1.0;

  return Math.max(0, Math.min(100, score));
}

/**
 * Generate reasoning for a recommendation
 */
function generateReasoning(
  criteria: TVRecommendationCriteria,
  roleType: TVRoleType,
  family: string,
  format: TvFormatKey,
  releaseModel: ReleaseModelKey,
  matchScore: number
): string[] {
  const reasons: string[] = [];
  const formatName = TV_FORMATS[format]?.name ?? format;

  if (matchScore > 75) {
    reasons.push(`Strong match based on ${criteria.preferredGenres[0] || "genre"} preference`);
  }

  if (criteria.preferredGenres.some((g) => mapGenreToFamily(g) === family)) {
    reasons.push(`Aligns with preferred genre family`);
  }

  if (RELEASE_MODEL_PRESTIGE[releaseModel] > 60 && criteria.currentPrestige > 60) {
    reasons.push(`High-prestige release pattern matches talent's current status`);
  }

  if (criteria.personality) {
    reasons.push(`${criteria.personality} personality suits this format family`);
  }

  if (criteria.careerTrajectory === "rising" && roleType === "series_regular") {
    reasons.push(`Career trajectory suggests ready for series regular role`);
  }

  if (criteria.skills.acting > 70 && roleType !== "showrunner" && roleType !== "creator") {
    reasons.push(`Strong acting skills (${criteria.skills.acting}) support this role`);
  }

  if (criteria.skills.writing > 70 && (roleType === "showrunner" || roleType === "creator")) {
    reasons.push(
      `Strong writing skills (${criteria.skills.writing}) suitable for creative leadership`
    );
  }

  reasons.unshift(`Fit for ${formatName} (${releaseModel} release)`);

  return reasons;
}

/**
 * Generate suggested show titles
 */
function generateShowTitles(family: string, rng: RandomGenerator): string[] {
  const templates = FAMILY_TITLE_TEMPLATES[family] ?? ["Untitled Series"];
  const titles: string[] = [];

  for (let i = 0; i < 3; i++) {
    const template = rng.pick(templates);
    const adjectives = [
      "The New",
      "Lost",
      "Dark",
      "Secret",
      "American",
      "Modern",
      "Final",
      "Eternal",
    ];
    const nouns = [
      "Chronicles",
      "Stories",
      "Legacy",
      "Mystery",
      "Saga",
      "Tales",
      "Files",
      "Diaries",
    ];
    const locations = [
      "of Hollywood",
      "in the City",
      "from the Studio",
      "Behind the Scenes",
      "Uncovered",
    ];

    if (rng.next() < 0.3) {
      titles.push(`${rng.pick(adjectives)} ${template}`);
    } else if (rng.next() < 0.5) {
      titles.push(`${template} ${rng.pick(locations)}`);
    } else {
      titles.push(`${template}: ${rng.pick(nouns)}`);
    }
  }

  return titles;
}

/**
 * Generate a single TV recommendation
 */
function generateRecommendation(
  criteria: TVRecommendationCriteria,
  config: TVRecommendationConfig,
  rng: RandomGenerator
): TVShowRecommendation | null {
  // Determine eligible role types based on tier
  const eligibleRoles: TVRoleType[] = [];
  if (criteria.currentTier === 1) {
    eligibleRoles.push("lead", "showrunner", "creator");
  } else if (criteria.currentTier === 2) {
    eligibleRoles.push("lead", "series_regular", "showrunner", "recurring");
  } else if (criteria.currentTier === 3) {
    eligibleRoles.push("series_regular", "recurring", "guest_star");
  } else {
    eligibleRoles.push("guest_star", "recurring");
  }

  const roleType = rng.pick(eligibleRoles);

  // Select a taxonomy family — prefer the talent's genre preferences
  const families = TV_FORMAT_TAXONOMY.map((f) => f.id);
  let family = rng.pick(families);
  if (criteria.preferredGenres.length > 0 && rng.next() < 0.6) {
    const preferredGenre = rng.pick(criteria.preferredGenres);
    const matched = mapGenreToFamily(preferredGenre);
    if (matched) family = matched;
  }

  // Select the concrete canonical format within the family
  const familyEntry = TV_FORMAT_TAXONOMY.find((f) => f.id === family);
  if (!familyEntry || familyEntry.formats.length === 0) return null;
  const format: TvFormatKey = rng.pick(familyEntry.formats);

  // Select release model
  const releaseModel = rng.pick(RELEASE_MODELS);

  // Calculate match score
  const matchScore = calculateMatchScore(criteria, roleType, family, releaseModel, config);

  if (matchScore < config.minMatchScore) {
    return null;
  }

  // Generate reasoning
  const reasoning = generateReasoning(criteria, roleType, family, format, releaseModel, matchScore);

  // Generate show titles
  const suggestedShowTitles = generateShowTitles(family, rng);

  // Calculate estimated fee and boosts — format economics influence cost
  const formatData = TV_FORMATS[format];
  const baseFee =
    criteria.currentTier === 1
      ? 500000
      : criteria.currentTier === 2
        ? 200000
        : criteria.currentTier === 3
          ? 50000
          : 10000;
  const roleMultiplier = ROLE_PRESTIGE_MULTIPLIERS[roleType];
  const modelMultiplier = RELEASE_MODEL_PRESTIGE[releaseModel] / 50;
  const formatCostMultiplier = formatData?.productionCostMultiplier ?? 1;
  const estimatedFee = Math.floor(
    baseFee * roleMultiplier * modelMultiplier * formatCostMultiplier
  );

  const prestigeBoost = Math.floor((RELEASE_MODEL_PRESTIGE[releaseModel] * roleMultiplier) / 10);
  const starMeterBoost = Math.floor(modelMultiplier * 10 + matchScore / 10);

  return {
    id: rng.uuid("TVR"),
    talentId: criteria.talentId,
    roleType,
    family,
    format,
    releaseModel,
    matchScore,
    reasoning,
    suggestedShowTitles,
    estimatedFee,
    prestigeBoost,
    starMeterBoost,
    generatedWeek: criteria.currentWeek,
    expiresWeek: criteria.currentWeek + config.recommendationLifetimeWeeks,
  };
}

/**
 * Generate TV recommendations for a talent
 */
export function generateTVRecommendationsForTalent(
  talent: Talent,
  state: GameState,
  config: TVRecommendationConfig = DEFAULT_TV_RECOMMENDATION_CONFIG,
  rng: RandomGenerator,
  existingActive: TVShowRecommendation[] = []
): TVShowRecommendation[] {
  const criteria: TVRecommendationCriteria = {
    talentId: talent.id,
    currentWeek: state.week,
    currentTier: TIER_TO_NUMBER[talent.tier] ?? 5,
    currentPrestige: talent.prestige,
    starMeter: talent.starMeter ?? 50,
    preferredGenres: talent.preferredGenres ?? [],
    personality: talent.personality ?? "",
    careerTrajectory: talent.careerTrajectory ?? "plateau",
    skills: {
      acting: talent.skills?.acting ?? 50,
      writing: talent.skills?.writing ?? 50,
      directing: talent.skills?.directing ?? 50,
      stardom: talent.skills?.stardom ?? 50,
    },
    recentProjectTypes: [],
    age: talent.demographics?.age ?? 35,
    gender: talent.demographics?.gender ?? "",
  };

  const recommendations: TVShowRecommendation[] = [];
  const capacity = config.maxRecommendationsPerTalent - existingActive.length;
  if (capacity <= 0) return recommendations;
  const maxAttempts = capacity * 3; // Allow some failures

  for (let i = 0; i < maxAttempts && recommendations.length < capacity; i++) {
    const rec = generateRecommendation(criteria, config, rng);
    if (rec) {
      // Avoid duplicate family+role combinations — across both the recs
      // minted in this pass and the active ones already outstanding.
      const isDuplicate =
        recommendations.some((r) => r.family === rec.family && r.roleType === rec.roleType) ||
        existingActive.some((r) => r.family === rec.family && r.roleType === rec.roleType);
      if (!isDuplicate) {
        recommendations.push(rec);
      }
    }
  }

  return recommendations;
}

/**
 * Weekly tick — quad-weekly generation pass, batched for performance.
 * Expiry is enforced by the retention system (Phase 7), not here.
 */
export function tickTVRecommendationSystem(
  state: GameState,
  config: TVRecommendationConfig = DEFAULT_TV_RECOMMENDATION_CONFIG,
  rng: RandomGenerator
): StateImpact[] {
  const impacts: StateImpact[] = [];

  // Only generate recommendations every 4 weeks
  if (state.week % 4 !== 0) {
    return impacts;
  }

  const talents = state.entities.talents;
  if (!talents) return impacts;

  // Batched per Phase 6 fan-out discipline: whole-pool generation emits ~850
  // recommendations in a single quad-weekly pass, and per-recommendation
  // impacts each cloned the full recommendations record (measured ~111ms
  // spike ticks pre-batching). One batch impact amortizes the clone.
  const created: TVShowRecommendation[] = [];

  // Single census of active (unexpired, unaccepted) recs per talent — the
  // documented maxRecommendationsPerTalent is a CONCURRENT cap, not a
  // per-pass allowance. Accepted recs are consumed into projects and no
  // longer occupy capacity; expired ones are pruned by retention.
  const activeByTalent: Record<string, TVShowRecommendation[]> = {};
  const existing = state.tvRecommendations?.recommendations ?? {};
  for (const id in existing) {
    const r = existing[id];
    if (!r.accepted && r.expiresWeek > state.week) {
      (activeByTalent[r.talentId] ??= []).push(r);
    }
  }

  for (const tid in talents) {
    const talent = talents[tid];
    if (!talent) continue;
    // Only generate for active talents (not retired, not on medical leave)
    if (talent.retired || talent.onMedicalLeave) {
      continue;
    }

    // Only generate for mid-tier and higher talents
    if (TIER_TO_NUMBER[talent.tier] > 3) {
      continue;
    }

    const recommendations = generateTVRecommendationsForTalent(
      talent,
      state,
      config,
      rng,
      activeByTalent[tid] ?? []
    );
    created.push(...recommendations);
  }

  if (created.length > 0) {
    impacts.push({
      type: "TV_RECOMMENDATIONS_BATCH_CREATED",
      payload: { recommendations: created },
    });
  }

  return impacts;
}

/**
 * Get TV recommendations for a specific talent
 */
export function getTVRecommendationsForTalent(
  talentId: string,
  state: GameState
): TVShowRecommendation[] {
  const recommendations: Record<string, TVShowRecommendation> =
    state.tvRecommendations?.recommendations || {};

  // ⚡ Bolt Optimization: Replace Object.values().filter() with a single-pass for...in loop
  const result: TVShowRecommendation[] = [];
  for (const id in recommendations) {
    if (Object.prototype.hasOwnProperty.call(recommendations, id)) {
      const r = recommendations[id];
      if (r.talentId === talentId && r.expiresWeek > state.week) {
        result.push(r);
      }
    }
  }

  return result;
}
