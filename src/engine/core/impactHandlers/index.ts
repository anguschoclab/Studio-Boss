import { GameState, StateImpact, ImpactType } from "@/engine/types";
// Import all handler modules
import * as financeHandlers from "./financeHandlers";
import * as projectHandlers from "./projectHandlers";
import * as talentHandlers from "./talentHandlers";
import * as relationshipHandlers from "./relationshipHandlers";
import * as marketHandlers from "./marketHandlers";
import * as industryHandlers from "./industryHandlers";
import * as studioHandlers from "./studioHandlers";
import * as ipHandlers from "./ipHandlers";
import * as tvHandlers from "./tvHandlers";
import * as dealHandlers from "./dealHandlers";
import * as shingleHandlers from "./shingleHandlers";
import * as contractHandlers from "./contractHandlers";
import * as decisionHandlers from "./decisionHandlers";
import * as noopHandlers from "./noopHandlers";

/**
 * Handler registry mapping impact types to their handler functions.
 * Each slot is checked against the matching StateImpact union member, so a
 * handler whose payload expectation diverges from the declared type fails to
 * compile here rather than misbehaving at runtime.
 */
const handlerRegistry: {
  [K in Exclude<ImpactType, undefined>]: (
    state: GameState,
    impact: Extract<StateImpact, { type: K }>
  ) => GameState;
} = {
  // Finance handlers
  FUNDS_CHANGED: financeHandlers.handleFundsChanged,
  LEDGER_UPDATED: financeHandlers.handleLedgerUpdated,
  FINANCE_SNAPSHOT_ADDED: financeHandlers.handleFinanceSnapshotAdded,
  FUNDS_DEDUCTED: financeHandlers.handleFundsDeducted,
  FINANCE_TRANSACTION: financeHandlers.handleFinanceTransaction,
  MARKET_EVENT_UPDATED: financeHandlers.handleMarketEventUpdated,

  // Project handlers
  PROJECT_UPDATED: projectHandlers.handleProjectUpdated,
  PROJECTS_BATCH_UPDATED: projectHandlers.handleProjectsBatchUpdated,
  PROJECT_REMOVED: projectHandlers.handleProjectRemoved,

  PROJECT_CREATED: projectHandlers.handleProjectCreated,
  PILOT_GRADUATED: projectHandlers.handlePilotGraduated,

  // Talent handlers
  TALENT_UPDATED: talentHandlers.handleTalentUpdated,
  TALENTS_BATCH_UPDATED: talentHandlers.handleTalentsBatchUpdated,
  TALENT_ADDED: talentHandlers.handleTalentAdded,
  TALENT_REMOVED: talentHandlers.handleTalentRemoved,
  CASTING_CONSTRAINT_CHECKED: talentHandlers.handleCastingConstraintChecked,
  MEDICAL_LEAVE_TRIGGERED: talentHandlers.handleMedicalLeaveTriggered,

  // Relationship handlers
  RELATIONSHIP_FORMED: relationshipHandlers.handleRelationshipFormed,
  RELATIONSHIP_UPDATED: relationshipHandlers.handleRelationshipUpdated,
  CLIQUE_FORMED: relationshipHandlers.handleCliqueFormed,
  CLIQUE_UPDATED: relationshipHandlers.handleCliqueUpdated,
  SCREENPLAY_NOTE_CREATED: relationshipHandlers.handleScreenplayNoteCreated,
  SCREENPLAY_NOTE_IMPLEMENTED: relationshipHandlers.handleScreenplayNoteImplemented,
  PRODUCTION_ADDITION_CREATED: relationshipHandlers.handleProductionAdditionCreated,
  CREDIT_SCENE_CREATED: relationshipHandlers.handleCreditSceneCreatedOrUpdated,
  CREDIT_SCENE_UPDATED: relationshipHandlers.handleCreditSceneCreatedOrUpdated,
  TALK_SHOW_APPEARANCE_CREATED: relationshipHandlers.handleTalkShowAppearanceCreated,
  TALK_SHOW_APPEARANCES_BATCH_CREATED: relationshipHandlers.handleTalkShowAppearancesBatchCreated,
  PHOTOSHOOT_CREATED: relationshipHandlers.handlePhotoshootCreated,
  PHOTOSHOOTS_BATCH_CREATED: relationshipHandlers.handlePhotoshootsBatchCreated,
  PRESS_TOUR_CREATED: relationshipHandlers.handlePressTourCreated,
  BREAKOUT_STAR_CREATED: relationshipHandlers.handleBreakoutStarCreatedOrUpdated,
  BREAKOUT_STAR_UPDATED: relationshipHandlers.handleBreakoutStarCreatedOrUpdated,
  GUEST_STAR_OPPORTUNITY: relationshipHandlers.handleGuestStarOpportunityOrBooked,
  GUEST_STAR_BOOKED: relationshipHandlers.handleGuestStarOpportunityOrBooked,
  DISCOVERY_STATE_UPDATED: relationshipHandlers.handleDiscoveryStateUpdated,

  // Market handlers
  BUYER_UPDATED: marketHandlers.handleBuyerUpdated,
  OPPORTUNITY_UPDATED: marketHandlers.handleOpportunityUpdated,
  OPPORTUNITIES_UPDATED: marketHandlers.handleOpportunitiesUpdated,
  TRENDS_UPDATED: marketHandlers.handleTrendsUpdated,

  // Industry handlers
  SIM_MEMORY_UPDATED: industryHandlers.handleSimMemoryUpdated,
  EVENT_LOG_APPENDED: industryHandlers.handleEventLogAppended,
  AWARDS_RECORDED: industryHandlers.handleAwardsRecorded,
  RIVALS_MERGED: industryHandlers.handleRivalsMerged,
  RIVAL_ADDED: industryHandlers.handleRivalAdded,
  RIVAL_REMOVED: industryHandlers.handleRivalRemoved,
  DISTRESSED_OFFERS_UPDATED: industryHandlers.handleDistressedOffersUpdated,
  FESTIVAL_SUBMISSIONS_UPDATED: industryHandlers.handleFestivalSubmissionsUpdated,
  SCANDAL_ADDED: industryHandlers.handleScandalAdded,
  SCANDAL_REMOVED: industryHandlers.handleScandalRemoved,
  SCANDAL_UPDATED: industryHandlers.handleScandalUpdated,

  RIVAL_UPDATED: industryHandlers.handleRivalUpdated,
  HEADLINE_POSTED: industryHandlers.handleHeadlinePosted,
  INDUSTRY_RUMORS_UPDATED: industryHandlers.handleIndustryRumorsUpdated,

  // Studio handlers
  PRESTIGE_CHANGED: studioHandlers.handlePrestigeChanged,
  NEWS_ADDED: studioHandlers.handleNewsAdded,
  NARRATIVE_EVENT: studioHandlers.handleNarrativeEvent,
  STUDIO_UPDATED: studioHandlers.handleStudioUpdated,
  ACHIEVEMENT_UNLOCKED: studioHandlers.handleAchievementUnlocked,

  // IP handlers
  FRANCHISE_UPDATED: ipHandlers.handleFranchiseUpdated,
  VAULT_ASSET_UPDATED: ipHandlers.handleVaultAssetUpdated,
  VAULT_UPDATED: ipHandlers.handleVaultUpdated,
  IP_UPDATED: ipHandlers.handleIpUpdated,

  // TV handlers
  TV_RECOMMENDATIONS_BATCH_CREATED: tvHandlers.handleTVRecommendationsBatchCreated,
  TV_RECOMMENDATION_ACCEPTED: tvHandlers.handleTVRecommendationAccepted,
  TV_RECOMMENDATION_STATE_UPDATED: tvHandlers.handleTVRecommendationStateUpdated,

  // Retention handlers (Phase 7) — bounded lifecycle for generated records
  RELATIONSHIPS_BATCH_UPDATED: relationshipHandlers.handleRelationshipsBatchUpdated,
  MARKETING_PROMOTIONS_UPDATED: relationshipHandlers.handleMarketingPromotionsUpdated,
  WEEK_SUMMARIES_UPDATED: relationshipHandlers.handleWeekSummariesUpdated,

  // Deal handlers
  DEAL_UPDATED: dealHandlers.handleDealUpdated,

  // No-op handlers (trigger UI modals/notifications)
  CASTING_CONSTRAINT_VIOLATION: noopHandlers.handleCastingConstraintViolation,
  CASTING_PREMIUM_DEMAND: noopHandlers.handleCastingPremiumDemand,
  CASTING_ALTERNATIVE_SUGGESTED: noopHandlers.handleCastingAlternativeSuggested,

  // Shingle handlers
  SHINGLE_CREATED: shingleHandlers.handleShingleCreated,
  SHINGLE_UPDATED: shingleHandlers.handleShingleUpdated,
  SHINGLE_DISSOLVED: shingleHandlers.handleShingleDissolved,

  // Contract handlers

  CONTRACT_ADDED: contractHandlers.handleContractAdded,
  CONTRACT_REMOVED: contractHandlers.handleContractRemoved,

  // Decision handlers — canonical pending-decision write path
  DECISION_CREATED: decisionHandlers.handleDecisionCreated,
  DECISION_RESOLVED: decisionHandlers.handleDecisionResolved,
};

/**
 * Apply a single StateImpact to the GameState using the handler registry
 * This replaces the massive switch statement in the original impactReducer
 */
export function applySingleImpact(state: GameState, impact: StateImpact): GameState {
  // Apply validation/sanitization for specific impact types — clone payloads so the
  // caller's impact object is never mutated.
  if (impact.type === "FUNDS_CHANGED") {
    let amount = impact.payload.amount;
    if (isNaN(amount) || amount === null) amount = 0;
    if (Math.abs(amount) > 10_000_000_000) amount = Math.sign(amount) * 10_000_000_000;
    impact = { ...impact, payload: { ...impact.payload, amount } };
  }

  if (impact.type === "RIVAL_UPDATED" && impact.payload.update?.cash !== undefined) {
    let val = impact.payload.update.cash;
    if (isNaN(val) || val === null) val = 0;
    if (Math.abs(val) > 1_000_000_000_000) val = Math.sign(val) * 1_000_000_000_000;
    impact = {
      ...impact,
      payload: { ...impact.payload, update: { ...impact.payload.update, cash: val } },
    };
  }

  // Look up handler and apply. TypeScript cannot correlate a dynamic union
  // key with the mapped handler signature (each slot wants its own impact
  // member), so the single documented cast lives here instead of `any` on
  // every handler.
  const handler = handlerRegistry[impact.type] as
    ((state: GameState, impact: StateImpact) => GameState) | undefined;
  // typeof guard, not truthiness: "__proto__"/"constructor"/"hasOwnProperty"
  // resolve truthy non-functions through the prototype chain.
  if (typeof handler === "function") {
    const t0 = performance.now();
    const out = handler(state, impact);
    (globalThis as any).__IMPACT_TIMINGS ??= {};
    (globalThis as any).__IMPACT_TIMINGS[impact.type] =
      ((globalThis as any).__IMPACT_TIMINGS[impact.type] ?? 0) + (performance.now() - t0);
    return out;
  }

  // Unregistered impact types are a bug (see F-069: silent drops hide whole
  // systems). Fail fast everywhere except a production build — dev server,
  // vitest, and bun headless sims abort so the bug surfaces at the emitter;
  // production keeps warn-and-drop so one bad impact can't kill a player's
  // week. Evaluated per call so tests can vi.stubEnv("MODE", "production").
  if (import.meta.env?.MODE !== "production") {
    throw new Error(`[impactReducer] Unhandled impact type: ${String(impact.type)}`);
  }
  console.warn(`[impactReducer] Unhandled impact type: ${String(impact.type)}`);
  return state;
}

/**
 * Pure reducer that processes an array of impacts without mutating original state.
 */
export function applyImpacts(state: GameState, impacts: StateImpact[]): GameState {
  let currentState = state;
  for (let i = 0; i < impacts.length; i++) {
    currentState = applySingleImpact(currentState, impacts[i]);
  }
  return currentState;
}

// Re-export all handlers for testing purposes
export * from "./financeHandlers";
export * from "./projectHandlers";
export * from "./talentHandlers";
export * from "./relationshipHandlers";
export * from "./marketHandlers";
export * from "./industryHandlers";
export * from "./studioHandlers";
export * from "./ipHandlers";
export * from "./tvHandlers";
export * from "./dealHandlers";
export * from "./noopHandlers";
export * from "./decisionHandlers";
