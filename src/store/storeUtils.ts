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
import { randRange, generateId } from "@/engine/utils";
import { applyImpacts } from "@/engine/core/impactReducer";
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
  projectId: string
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
        id: generateId("CNT"),
        talentId: t.id,
        projectId,
        fee: t.fee,
        backendPercent: t.prestige > 80 ? 10 : 0,
      });
    }
  }

  return { attachedTalent, talentFees, newContracts };
}

export function buildProjectAndContracts(
  state: GameState,
  params: CreateProjectParams
): { project: Project; newContracts: Contract[]; talentFees: number } {
  const tier = BUDGET_TIERS[params.budgetTier];
  const stats = getProjectStats(params, tier);
  const { budget, weeklyCost, developmentWeeks, productionWeeks, renewable } = stats;

  const projectId = generateId("PRJ");
  const { talentFees, newContracts } = prepareTalentAndContracts(
    state,
    params.attachedTalentIds,
    projectId
  );

  const totalBudget = budget + talentFees;
  const initialBuzz = Math.floor(randRange(30, 70)) + (params.initialBuzzBonus || 0);

  // Content flags drive the rating pipeline (theater access, regional
  // penalties, edit-for-rating). Derived from genre/audience with the game
  // rng so the same seed reproduces the same content profile.
  const flagRng = new RandomGenerator((state.rngState ?? state.gameSeed) + totalBudget);
  const contentFlags = deriveContentFlags(
    params.genre,
    params.targetAudience || "General Audience",
    flagRng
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
 * Routes MODAL_TRIGGERED impacts from player-initiated store actions into
 * the UI modal queue. Mirrors the normalization advanceWeek applies to week
 * impacts: nested ({modalType, payload:{...}}) and flat ({modalType, ...})
 * emit conventions both normalize to the flat payload modals expect.
 * Imported lazily by callers to avoid a store→uiStore import cycle.
 */
export function enqueueModalImpacts(
  impacts: StateImpact[],
  enqueue: (type: never, payload: never) => void
): void {
  for (const impact of impacts) {
    if (impact.type !== "MODAL_TRIGGERED") continue;
    const {
      modalType,
      payload: innerPayload,
      ...rest
    } = impact.payload as {
      modalType: string;
      payload?: Record<string, unknown>;
      [key: string]: unknown;
    };
    const modalPayload = innerPayload && typeof innerPayload === "object" ? innerPayload : rest;
    enqueue(modalType as never, modalPayload as never);
  }
}
