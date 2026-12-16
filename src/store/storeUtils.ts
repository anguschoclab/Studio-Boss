import {
  GameState,
  Project,
  Talent,
  ProjectFormat,
  BudgetTierKey,
  TvFormatKey,
  UnscriptedFormatKey,
  ReleaseModelKey,
  StateImpact,
  Contract,
} from "@/engine/types";
import { BUDGET_TIERS } from "@/engine/data/budgetTiers";
import { TV_FORMATS } from "@/engine/data/tvFormats";
import { UNSCRIPTED_FORMATS } from "@/engine/data/unscriptedFormats";
import { getFilmStats, getTvStats, getUnscriptedStats } from "@/engine/systems/stats";
import { applyImpacts } from "@/engine/core/impactReducer";
import { mapImpactsToModalEntries } from "@/store/decisionEventAdapter";
import { RandomGenerator } from "@/engine/utils/rng";
import { deriveContentFlags } from "@/engine/systems/ratings/contentDerivation";
import { evaluateRatingForProject } from "@/engine/systems/ratings/ratingEvaluation";
import { evaluateRegionalRatings } from "@/engine/systems/ratings/regionalRatings";

export interface CreateProjectParams {
  title: string;
  format: ProjectFormat;
  genre: string;
  budgetTier: BudgetTierKey;
  targetAudience: string;
  flavor: string;
  attachedTalentIds?: string[];
  tvFormat?: TvFormatKey;
  unscriptedFormat?: UnscriptedFormatKey;
  episodes?: number;
  releaseModel?: ReleaseModelKey;
  parentProjectId?: string;
  isSpinoff?: boolean;
  initialBuzzBonus?: number;
  franchiseId?: string;
}

function getProjectStats(
  params: CreateProjectParams,
  tier: (typeof BUDGET_TIERS)[keyof typeof BUDGET_TIERS]
) {
  if (params.format === "tv" && params.tvFormat && params.episodes) {
    return getTvStats(tier, TV_FORMATS[params.tvFormat], params.episodes);
  } else if (params.format === "unscripted" && params.unscriptedFormat && params.episodes) {
    return getUnscriptedStats(tier, UNSCRIPTED_FORMATS[params.unscriptedFormat], params.episodes);
  }
  return getFilmStats(tier);
}

function prepareTalentAndContracts(
  state: GameState,
  attachedTalentIds: string[] | undefined,
  projectId: string,
  rng: RandomGenerator,
  roleOverrides?: Record<string, import("@/engine/types").TalentRole>
) {
  const ids = attachedTalentIds || [];
  const talentPool = state.entities.talents;
  const attachedTalent: Talent[] = [];
  let talentFees = 0;
  const newContracts: Contract[] = [];

  for (let i = 0; i < ids.length; i++) {
    const t = talentPool[ids[i]];
    if (t) {
      attachedTalent.push(t);
      talentFees += t.fee || 0;
      newContracts.push({
        id: rng.uuid("CNT"),
        talentId: t.id,
        projectId,
        fee: t.fee,
        backendPercent: t.prestige > 80 ? 10 : 0,
        // honest craft role when the caller knows it (TV recommendation
        // acceptance maps showrunner→writer/producer etc.) — otherwise the
        // contract is craft-agnostic as before
        ...(roleOverrides?.[t.id] ? { role: roleOverrides[t.id] } : {}),
      });
    }
  }

  return { attachedTalent, talentFees, newContracts };
}

export function buildProjectAndContracts(
  state: GameState,
  params: CreateProjectParams,
  rng: RandomGenerator,
  roleOverrides?: Record<string, import("@/engine/types").TalentRole>
): { project: Project; newContracts: Contract[]; talentFees: number } {
  const tier = BUDGET_TIERS[params.budgetTier];
  const stats = getProjectStats(params, tier);
  const { budget, weeklyCost, developmentWeeks, productionWeeks, renewable } = stats;

  const projectId = rng.uuid("PRJ");
  const { talentFees, newContracts } = prepareTalentAndContracts(
    state,
    params.attachedTalentIds,
    projectId,
    rng,
    roleOverrides
  );

  const totalBudget = budget + talentFees;
  const initialBuzz = Math.floor(rng.range(30, 70)) + (params.initialBuzzBonus || 0);

  // Content flags drive the rating pipeline (theater access, regional
  // penalties, edit-for-rating). They draw from the same action stream as the
  // ids and buzz — one explicit stream per player action, threaded end to end.
  const contentFlags = deriveContentFlags(
    params.genre,
    params.targetAudience || "General Audience",
    rng
  );
  const projectType = params.format === "film" ? "FILM" : "SERIES";
  const rating = evaluateRatingForProject(contentFlags, projectType);
  const regionalRatings = evaluateRegionalRatings(contentFlags, rating);

  const projectBase = {
    id: projectId,
    ownerId: state.studio.id,
    title: params.title,
    genre: params.genre,
    budgetTier: params.budgetTier,
    targetAudience: params.targetAudience,
    flavor: params.flavor,
    budget: totalBudget,
    weeklyCost,
    state: "development" as const,
    renewable,
    activeCrisis: null,
    momentum: 50,
    progress: 0,
    accumulatedCost: 0,
    releaseWeek: null,
    buzz: Math.min(100, initialBuzz),
    revenue: 0,
    weeklyRevenue: 0,
    weeksInPhase: 0,
    developmentWeeks,
    productionWeeks,
    contentFlags,
    rating,
    regionalRatings,
    franchiseId: params.franchiseId,
    parentProjectId: params.parentProjectId,
    isSpinoff: params.isSpinoff,
  };

  if (params.format === "film") {
    const project: Project = {
      ...projectBase,
      type: "FILM",
      format: "film",
      scriptHeat: 50,
      activeRoles: [],
      scriptEvents: [],
    };
    return { project, newContracts, talentFees };
  }

  if (params.format === "tv") {
    const project: Project = {
      ...projectBase,
      type: "SERIES",
      format: "tv",
      scriptHeat: 50,
      activeRoles: [],
      scriptEvents: [],
      tvFormat: params.tvFormat,
      tvDetails: {
        currentSeason: 1,
        episodesOrdered: params.episodes || 0,
        episodesCompleted: 0,
        episodesAired: 0,
        averageRating: 0,
        status: "IN_DEVELOPMENT",
      },
      releaseModel: params.releaseModel,
    };
    return { project, newContracts, talentFees };
  }

  // Unscripted
  const project: Project = {
    ...projectBase,
    type: "SERIES",
    format: "unscripted",
    unscriptedFormat: params.unscriptedFormat || "competition",
    tvDetails: {
      currentSeason: 1,
      episodesOrdered: params.episodes || 0,
      episodesCompleted: 0,
      episodesAired: 0,
      averageRating: 0,
      status: "IN_DEVELOPMENT",
    },
  };
  return { project, newContracts, talentFees };
}

/**
 * Bridge to the engine's impact reducer.
 * Supports passing multiple impacts for convenience in the store.
 */
export function applyStateImpact(
  state: GameState,
  impacts: StateImpact | StateImpact[]
): GameState {
  const impactsArray = Array.isArray(impacts) ? impacts : [impacts];
  return applyImpacts(state, impactsArray);
}

/**
 * Routes decision events from player-initiated store actions into the UI
 * modal queue through the single shared adapter — no week summary exists on
 * this path, so no SUMMARY entry is produced.
 * Imported lazily by callers to avoid a store→uiStore import cycle.
 */
export function enqueueModalImpacts(
  impacts: StateImpact[],
  enqueue: (type: never, payload: never, decisionId?: string) => void
): void {
  for (const entry of mapImpactsToModalEntries(impacts)) {
    enqueue(entry.type as never, entry.payload as never, entry.decisionId);
  }
}
