/**
 * Public engine API — the ONLY supported import surface for UI components.
 *
 * Everything exported here is one of:
 *   - a pure type declaration (erased at runtime),
 *   - static data (immutable tables),
 *   - a pure calculator/selector (no state mutation, no impact emission,
 *     no rng consumption — same inputs, same outputs).
 *
 * Mutating system modules, the impact reducer core, tick orchestration, and
 * storage internals are engine-private. UI components import from this module
 * or the documented pure zones (types/, data/, utils/, generators/) — never
 * from systems/ or core/. The boundary is enforced by
 * src/test/store/engineFacade.test.ts and the eslint no-restricted-imports
 * rule in eslint.config.js.
 */

// ── Pure calculators: finance ────────────────────────────────────────────
export {
  calculateWeeklyCosts,
  calculateWeeklyRevenue,
  calculateStudioNetWorth,
  generateCashflowForecast,
  calculateProjectROI,
} from "./systems/finance";

// ── Pure calculators: buyers / greenlight ────────────────────────────────
export { calculateFitScore } from "./systems/buyers";
export { evaluateGreenlight } from "./systems/greenlight";
export type { GreenlightReport } from "./systems/greenlight";

// ── Pure calculators: talent / casting / bidding ─────────────────────────
export { calculateWillingness } from "./systems/talent/willingnessEngine";
export {
  calculateTalentTier,
  TIER_TO_NUMBER,
  TIER_PRESTIGE_THRESHOLDS,
} from "./systems/talent/CareerProgression";
export { getTVRecommendationsForTalent } from "./systems/talent/TVRecommendationSystem";
export {
  validateTVRecommendationAcceptance,
  type TVAcceptanceValidation,
  type TVAcceptanceBlocker,
} from "./systems/talent/tvRecommendationAcceptance";
export type { TVShowRecommendation } from "./types/tv-recommendations.types";
export { getLiveCounterBid, calculateLiveCounterBid } from "./systems/ai/biddingEngine";

// ── Pure calculators: release / ratings / identity / regulator ───────────
export { getReleaseStrategyEffect } from "./systems/ReleaseStrategySystem";
export type { ReleaseStrategy } from "./systems/ReleaseStrategySystem";
export { getBuzzPenaltyForFlag } from "./systems/ratings/ratingEditing";
export { getIdentityLabel } from "./systems/StudioIdentitySystem";

// RegulatorSystem.getMarketShare is a pure selector over canonical state —
// surfaced standalone so components never touch the mutating system object.
import { RegulatorSystem } from "./systems/industry/RegulatorSystem";
export const getMarketShare: typeof RegulatorSystem.getMarketShare =
  RegulatorSystem.getMarketShare.bind(RegulatorSystem);

// ── Static data ──────────────────────────────────────────────────────────
export { ACHIEVEMENT_CATALOGUE } from "./systems/AchievementsSystem";
export type { Achievement } from "./systems/AchievementsSystem";
export { FESTIVALS } from "./systems/festivals";
export { TIME_SLOTS } from "./systems/television/nielsenSystem";
export type {
  NielsenProfile,
  NielsenDemographic,
  NielsenSnapshot,
} from "./systems/television/nielsenSystem";

// ── Pure types re-homed for UI consumption ───────────────────────────────
export type { Loan } from "./systems/finance/LoanSystem";
export type { FestivalAuctionResult } from "./systems/festivals/festivalAuctionEngine";
export type { RebootProposal } from "./systems/ip/ipRebootEngine";
export type { UpfrontResult } from "./systems/television/upfrontsEngine";
