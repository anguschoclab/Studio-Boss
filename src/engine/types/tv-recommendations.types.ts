// TV Show Recommendation System Types
//
// Phase 10 taxonomy reconciliation: there is exactly ONE TV vocabulary — the
// canonical model in src/engine/data/tvFormats.ts. Recommendations speak in
// taxonomy family ids, concrete TvFormatKeys, and canonical ReleaseModelKeys.
// The parallel genre/platform/template model that predated the canonical one
// is deleted rather than mapped at runtime — zero-backcompat scope means old
// saves are rejected at the envelope, not migrated.
//
// Role types are the honest craft taxonomy: lead/recurring/series_regular/
// guest_star are acting roles; showrunner/creator are writer-producer roles.
// The acceptance flow maps them accordingly (see tvRecommendationAcceptance).

import type { TvFormatKey, ReleaseModelKey } from "./project.types";

export type TVRoleType =
  "guest_star" | "recurring" | "series_regular" | "lead" | "showrunner" | "creator";

/** Canonical taxonomy family ids — mirrors TV_FORMAT_TAXONOMY families in
 * src/engine/data/tvFormats.ts. Typed as string (not a duplicated union) so
 * the taxonomy data remains the single source of truth; generation validates
 * against it at runtime. */
export type TVFormatFamily = string;

export interface TVShowRecommendation {
  id: string;
  talentId: string;
  roleType: TVRoleType;
  /** Canonical taxonomy family (comedy, drama, thriller_crime, ...). */
  family: TVFormatFamily;
  /** Concrete canonical format within the family — drives the real series
   * project economics on acceptance. */
  format: TvFormatKey;
  /** Canonical distribution vocabulary (weekly/binge/split). */
  releaseModel: ReleaseModelKey;
  matchScore: number; // 0-100, how well the talent fits this role
  reasoning: string[];
  suggestedShowTitles: string[];
  estimatedFee: number;
  prestigeBoost: number;
  starMeterBoost: number;
  generatedWeek: number;
  expiresWeek: number;
  accepted?: boolean;
  acceptedWeek?: number;
}

export interface TVRecommendationCriteria {
  talentId: string;
  currentWeek: number;
  currentTier: number;
  currentPrestige: number;
  starMeter: number;
  preferredGenres: string[];
  personality: string;
  careerTrajectory: string;
  skills: {
    acting: number;
    writing: number;
    directing: number;
    stardom: number;
  };
  recentProjectTypes: string[];
  age: number;
  gender: string;
}

export interface TVRecommendationConfig {
  maxRecommendationsPerTalent: number;
  recommendationLifetimeWeeks: number;
  minMatchScore: number;
  /** Selection weight multipliers per taxonomy family — missing families
   * default to 1.0 so new canonical formats need no config change. */
  familyWeights: Record<string, number>;
  releaseModelWeights: Record<ReleaseModelKey, number>;
}

/** Prestige weight of each release model — streaming-era binge drops carry
 * the most heat, weekly broadcast the broadest-but-flattest exposure. */
export const RELEASE_MODEL_PRESTIGE: Record<ReleaseModelKey, number> = {
  weekly: 50,
  split: 62,
  binge: 74,
};

// Role type multipliers for prestige
export const ROLE_PRESTIGE_MULTIPLIERS: Record<TVRoleType, number> = {
  guest_star: 0.5,
  recurring: 0.7,
  series_regular: 0.9,
  lead: 1.2,
  showrunner: 1.5,
  creator: 1.8,
};

// Default configuration
export const DEFAULT_TV_RECOMMENDATION_CONFIG: TVRecommendationConfig = {
  maxRecommendationsPerTalent: 3,
  recommendationLifetimeWeeks: 12,
  minMatchScore: 50,
  familyWeights: {
    drama: 1.0,
    comedy: 1.0,
    thriller_crime: 0.9,
    scifi_fantasy: 0.8,
    horror_supernatural: 0.7,
    action_military: 0.9,
    historical: 0.8,
    anthology_limited: 0.9,
  },
  releaseModelWeights: {
    weekly: 0.9,
    split: 1.0,
    binge: 1.2,
  },
};

/** Flavor title fragments per taxonomy family — cosmetic only; the concrete
 * format drives all real economics. */
export const FAMILY_TITLE_TEMPLATES: Record<string, string[]> = {
  comedy: ["Workplace Comedy", "Ensemble Sitcom", "Dark Comedy", "Comedy Anthology"],
  drama: ["Character Study", "Family Saga", "Prestige Drama", "Limited Drama"],
  thriller_crime: ["Psychological Thriller", "Crime Anthology", "Noir Mystery", "Procedural"],
  scifi_fantasy: ["Epic Sci-Fi", "Space Opera", "Dystopian Series", "Fantasy Epic"],
  horror_supernatural: ["Supernatural Anthology", "Psychological Horror", "Arthouse Horror"],
  action_military: ["Gritty Action", "Spy Thriller", "Military Drama", "Action Procedural"],
  animation: ["Adult Animation", "Animated Comedy", "Anime-Inspired Series"],
  anthology_limited: ["Limited Series", "Anthology Event", "Prestige Limited Series"],
  variety_talk: ["Late-Night Format", "Variety Hour", "Talk Show"],
  sports: ["Sports Drama", "Locker-Room Comedy", "Sports Docudrama"],
  historical: ["Period Piece", "Historical Epic", "Costume Drama"],
  trending_niche: ["Nostalgia Reunion", "Gritty Reboot", "International Crossover"],
};
