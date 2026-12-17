import { Franchise } from "./franchise.types";
import { Project } from "./project.types";

export interface WeeklyFinancialReport {
  week: number;
  year: number;
  startingCash: number;
  revenue: {
    boxOffice: number;
    distribution: number;
    other: number;
  };
  expenses: {
    production: number;
    marketing: number;
    overhead: number;
    pacts?: number;
  };
  endingCash: number;
  netProfit: number;
}

export interface FinancialCausalityEntry {
  factor: string;
  effect: string;
  magnitude: number;
  description: string;
}

export interface FinancialSnapshot {
  week: number;
  revenue: {
    theatrical: number;
    streaming: number;
    merch: number;
    passive: number; // From archived IP
  };
  expenses: {
    production: number;
    burn: number; // Studio Overhead
    marketing: number;
    royalties: number; // Talent point payouts
    interest: number; // Debt or Savings
  };
  net: number;
  cash: number;
  causality?: FinancialCausalityEntry[];
}

export interface MarketState {
  baseRate: number; // e.g. 0.04 for 4%
  savingsYield: number;
  debtRate: number;
  loanRate: number;
  rateHistory: { week: number; rate: number }[];
  sentiment?: number;
  cycle?: string;
}

export interface LoanRecord {
  id: string;
  principal: number;
  interestRate: number;
  weeklyPayment: number;
  weeksRemaining: number;
  startWeek: number;
  lenderName: string;
}

export interface StudioFlopHistory {
  rivalId: string;
  majorFlops: number;
  catastrophicFlops: number;
  flopWeeks: number[];
}

/** How a rival studio currently regards the player's studio. */
export type RivalStance = "hostile" | "rivalrous" | "neutral" | "deferential";

/** Persistent memory of a rival's interactions with the player. */
export interface RivalRelation {
  playerOutbids: number; // times the player beat this rival in an auction
  playerPoaches: number; // exec/talent assets the player took from this rival
  lastHostileWeek: number; // most recent week of player-vs-rival hostility
}

/** Persistent memory of a buyer/platform's dealings with the player. */
export interface BuyerMemory {
  lastMandateWeek: number;
  passesOnPlayer: number; // times this buyer passed on a player pitch
}

export interface SimMemory {
  antitrust: { lastActionWeek: number };
  distress: {
    negativeStreak: Record<string, number>;
    lastActionWeek: Record<string, number>;
    stageActionCount: Record<string, { s1: number; s2: number; s3: number }>;
  };
  flops: Record<string, StudioFlopHistory>;
  headlessCashStreaks: Record<string, number>;
  /**
   * Player-vs-rival relationship ledger. Written by auction resolution,
   * poach/acquisition paths; read by RivalBrain (spite/deference) and BuyerBrain.
   */
  rivalRelations: Record<string, RivalRelation>;
  /** Buyer/platform memory of player interactions. */
  buyerMemory: Record<string, BuyerMemory>;
  /**
   * Last-announced syndication milestone per rival — persists across motivation
   * changes so re-entering FRANCHISE_BUILDING doesn't re-fire the headline.
   */
  syndication: Record<
    string,
    { syndicatedCount: number; bestTier: import("../data/syndicationConfig").SyndicationTier }
  >;
  eventLogs: {
    antitrust: import("../systems/industry/Antitrust").AntitrustEvent[];
    distress: import("../systems/industry/DistressCascade").DistressEvent[];
    consolidation: import("../systems/industry/ConsolidationEngine").ConsolidationEvent[];
    shingle: import("../systems/deals/ShingleSystem").ShingleLogEntry[];
    pitch: import("../systems/deals/ShinglePitchRouter").ShinglePitchOutcome[];
  };
  antitrustBlockList: { acquirerId: string; untilWeek: number }[];
  headlineCounter: number;
  lastProcessedTickCount: number;
}

export interface FinanceState {
  cash: number;
  ledger: WeeklyFinancialReport[];
  weeklyHistory: FinancialSnapshot[];
  marketState: MarketState;
}

export type Loan = LoanRecord;
export type FinancialMarketState = MarketState;

export interface IPAsset {
  id: string;
  originalProjectId: string;
  title: string;
  franchiseId?: string; // New field for Shared Universe grouping
  baseValue: number; // Based on box office / ratings success
  /** Non-compounding franchise-density multiplier recomputed each tick; applied at consume-time alongside baseValue. */
  synergyBoost?: number;
  decayRate: number; // Drops every week
  merchandisingMultiplier: number;
  syndicationStatus: "NONE" | "SYNDICATED";
  syndicationTier: "NONE" | "BRONZE" | "SILVER" | "GOLD";
  totalEpisodes: number;
  rightsExpirationWeek: number;
  rightsOwner: "STUDIO" | "MARKET" | "RIVAL";
  ownerStudioId?: string;
}

export interface IPState {
  vault: IPAsset[];
  franchises: Record<string, Franchise>; // Centralized Meta-Hub
}

export type ImpactType =
  | "FUNDS_CHANGED"
  | "FUNDS_DEDUCTED"
  | "PROJECT_CREATED"
  | "PROJECT_UPDATED"
  | "PROJECTS_BATCH_UPDATED"
  | "PROJECT_REMOVED"
  | "PILOT_GRADUATED"
  | "NEWS_ADDED"
  | "NARRATIVE_EVENT"
  | "TALENT_UPDATED"
  | "TALENTS_BATCH_UPDATED"
  | "TALENT_ADDED"
  | "TALENT_REMOVED"
  | "CASTING_CONSTRAINT_CHECKED"
  | "MEDICAL_LEAVE_TRIGGERED"
  | "PRESTIGE_CHANGED"
  | "BUYER_UPDATED"
  | "RIVAL_UPDATED"
  | "OPPORTUNITY_UPDATED"
  | "OPPORTUNITIES_UPDATED"
  | "MARKETING_PROMOTIONS_UPDATED"
  | "WEEK_SUMMARIES_UPDATED"
  | "TRENDS_UPDATED"
  | "SCANDAL_ADDED"
  | "SCANDAL_REMOVED"
  | "SCANDAL_UPDATED"
  | "MARKET_EVENT_UPDATED"
  | "LEDGER_UPDATED"
  | "FINANCE_TRANSACTION"
  | "FINANCE_SNAPSHOT_ADDED"
  | "SIM_MEMORY_UPDATED"
  | "EVENT_LOG_APPENDED"
  | "AWARDS_RECORDED"
  | "RIVAL_ADDED"
  | "RIVALS_MERGED"
  | "RIVAL_REMOVED"
  | "DISTRESSED_OFFERS_UPDATED"
  | "FESTIVAL_SUBMISSIONS_UPDATED"
  | "STUDIO_UPDATED"
  | "ACHIEVEMENT_UNLOCKED"
  | "SHINGLE_CREATED"
  | "SHINGLE_UPDATED"
  | "SHINGLE_DISSOLVED"
  | "TV_RECOMMENDATIONS_BATCH_CREATED"
  | "RELATIONSHIPS_BATCH_UPDATED"
  | "TV_RECOMMENDATION_ACCEPTED"
  | "TV_RECOMMENDATION_STATE_UPDATED"
  | "RELATIONSHIP_FORMED"
  | "RELATIONSHIP_UPDATED"
  | "CLIQUE_FORMED"
  | "CLIQUE_UPDATED"
  | "SCREENPLAY_NOTE_CREATED"
  | "SCREENPLAY_NOTE_IMPLEMENTED"
  | "PRODUCTION_ADDITION_CREATED"
  | "CREDIT_SCENE_CREATED"
  | "CREDIT_SCENE_UPDATED"
  | "TALK_SHOW_APPEARANCE_CREATED"
  | "TALK_SHOW_APPEARANCES_BATCH_CREATED"
  | "PHOTOSHOOT_CREATED"
  | "PHOTOSHOOTS_BATCH_CREATED"
  | "PRESS_TOUR_CREATED"
  | "BREAKOUT_STAR_CREATED"
  | "BREAKOUT_STAR_UPDATED"
  | "GUEST_STAR_OPPORTUNITY"
  | "GUEST_STAR_BOOKED"
  | "DISCOVERY_STATE_UPDATED"
  | "FRANCHISE_UPDATED"
  | "VAULT_ASSET_UPDATED"
  | "VAULT_UPDATED"
  | "DEAL_UPDATED"
  | "CASTING_CONSTRAINT_VIOLATION"
  | "CASTING_PREMIUM_DEMAND"
  | "CASTING_ALTERNATIVE_SUGGESTED"
  | "CONTRACT_ADDED"
  | "CONTRACT_REMOVED"
  | "DECISION_CREATED"
  | "DECISION_RESOLVED"
  | "HEADLINE_POSTED"
  | "INDUSTRY_RUMORS_UPDATED"
  | "IP_UPDATED";

export interface ProjectUpdate {
  projectId: string;
  update: Partial<import("./project.types").Project>;
}
export interface TalentUpdate {
  talentId: string;
  update: Partial<import("./talent.types").Talent>;
}
export interface RivalUpdate {
  rivalId: string;
  update: Partial<import("./studio.types").RivalStudio>;
  /**
   * Additive stat adjustments applied to the post-merge rival at apply-time —
   * order-independent, unlike absolute writes which last-writer-wins. Each
   * field is clamped to [0, 100] after applying.
   */
  deltas?: { prestige?: number; strength?: number };
}
export interface BuyerUpdate {
  buyerId: string;
  update: Partial<import("./studio.types").Buyer>;
}
export interface ScandalUpdate {
  scandalId: string;
  update: Partial<import("./talent.types").Scandal>;
}

export interface BaseImpact {
  payload?: unknown;
}

export interface CampaignData {
  id: string;
  projectId: string;
  budget: number;
  targetCategories: string[];
  buzzBonus: number;
  scandalRisk: number;
}

export interface FundsImpact extends BaseImpact {
  type: "FUNDS_CHANGED";
  payload: { amount: number };
}
export interface FundsDeductedImpact extends BaseImpact {
  type: "FUNDS_DEDUCTED";
  payload?: { amount: number };
}
export interface ProjectCreatedImpact extends BaseImpact {
  type: "PROJECT_CREATED";
  payload: { project: Project };
}
export interface ProjectUpdateImpact extends BaseImpact {
  type: "PROJECT_UPDATED";
  payload: ProjectUpdate;
}
export type ProjectRemovedImpact = BaseImpact & {
  type: "PROJECT_REMOVED";
  payload: { projectId: string };
};
export type NewsImpact = BaseImpact & {
  type: "NEWS_ADDED";
  payload: {
    id?: string;
    headline: string;
    description?: string;
    type?: import("./engine.types").NewsEventType;
    category?: import("./engine.types").HeadlineCategory;
    impact?: string;
    publication?: string;
    talentId?: string;
    projectId?: string;
    rivalId?: string;
    buyerId?: string;
    week?: number;
  };
};
export type TalentUpdateImpact = BaseImpact & { type: "TALENT_UPDATED"; payload: TalentUpdate };
export interface PrestigeChangedImpact extends BaseImpact {
  type: "PRESTIGE_CHANGED";
  payload: { amount: number };
}
export interface BuyerUpdateImpact extends BaseImpact {
  type: "BUYER_UPDATED";
  payload: BuyerUpdate;
}
export interface RivalUpdateImpact extends BaseImpact {
  type: "RIVAL_UPDATED";
  payload: RivalUpdate;
}
export interface OpportunityUpdateImpact extends BaseImpact {
  type: "OPPORTUNITY_UPDATED";
  payload:
    | { opportunityId: string; rivalId: string; bid: { amount: number; terms: string } }
    | { opportunityId: string; action: "EXPIRE" };
}
export interface TrendsUpdateImpact extends BaseImpact {
  type: "TRENDS_UPDATED";
  payload: { trends: import("./project.types").GenreTrend[] };
}
export interface ScandalAddedImpact extends BaseImpact {
  type: "SCANDAL_ADDED";
  payload: { scandal: import("./talent.types").Scandal };
}
export interface ScandalRemovedImpact extends BaseImpact {
  type: "SCANDAL_REMOVED";
  payload: { scandalId: string };
}
export interface ScandalUpdatedImpact extends BaseImpact {
  type: "SCANDAL_UPDATED";
  payload: { scandalUpdates: ScandalUpdate[] };
}
export interface MarketEventUpdateImpact extends BaseImpact {
  type: "MARKET_EVENT_UPDATED";
  payload: {
    events?: import("./engine.types").MarketEvent[];
    marketState?: MarketState;
    /** Aggregate industry marketing spend for the week (drives share-of-voice). */
    marketingIntensity?: number;
  };
}
export interface LedgerImpact extends BaseImpact {
  type: "LEDGER_UPDATED";
  payload: { report: WeeklyFinancialReport };
}
export interface FinanceTransactionImpact extends BaseImpact {
  type: "FINANCE_TRANSACTION";
  payload: { amount: number; description: string; targetId?: string };
}
export interface FinanceSnapshotImpact extends BaseImpact {
  type: "FINANCE_SNAPSHOT_ADDED";
  payload: { snapshot: FinancialSnapshot };
}
export interface StudioUpdatedImpact extends BaseImpact {
  type: "STUDIO_UPDATED";
  payload: {
    /** Shallow patch applied onto state.studio — explicit replacement for the
     * untyped __studioUpdate escape hatch. */
    update: Partial<import("./studio.types").GameState["studio"]>;
  };
}
export interface AchievementUnlockedImpact extends BaseImpact {
  type: "ACHIEVEMENT_UNLOCKED";
  payload: {
    achievementId: string;
    /** Major achievements surface a modal; minor ones are news-only, matching
     * the pre-decision-event UX. */
    major?: boolean;
  };
}
export interface PilotGraduatedImpact extends BaseImpact {
  type: "PILOT_GRADUATED";
  payload: { projectId: string; nextState: "production" };
}
export interface ShingleCreatedImpact extends BaseImpact {
  type: "SHINGLE_CREATED";
  payload: { shingle: import("./talent.types").ProducerShingle };
}
export interface ShingleUpdatedImpact extends BaseImpact {
  type: "SHINGLE_UPDATED";
  payload: { shingleId: string; update: Partial<import("./talent.types").ProducerShingle> };
}
export interface ShingleDissolvedImpact extends BaseImpact {
  type: "SHINGLE_DISSOLVED";
  payload: { shingleId: string };
}
export interface TVRecommendationAcceptedImpact extends BaseImpact {
  type: "TV_RECOMMENDATION_ACCEPTED";
  payload: { recommendationId: string; talentId?: string; notification?: string };
}
export interface RelationshipsBatchUpdatedImpact extends BaseImpact {
  type: "RELATIONSHIPS_BATCH_UPDATED";
  payload?: {
    /** talent-agent relationship upserts keyed by `${talentId}-${agentId}` */
    agentRelationships?: { relationshipId: string; relationship: unknown }[];
  };
}

export interface TVRecommendationsBatchCreatedImpact extends BaseImpact {
  type: "TV_RECOMMENDATIONS_BATCH_CREATED";
  payload?: {
    recommendations?: import("./tv-recommendations.types").TVShowRecommendation[];
  };
}

export interface TVRecommendationStateUpdatedImpact extends BaseImpact {
  type: "TV_RECOMMENDATION_STATE_UPDATED";
  payload: {
    tvRecommendations: Record<string, import("./tv-recommendations.types").TVShowRecommendation>;
  };
}
export interface VaultUpdatedImpact extends BaseImpact {
  type: "VAULT_UPDATED";
  payload: { vault: IPAsset[] };
}
export interface MarketingPromotionsUpdatedImpact extends BaseImpact {
  type: "MARKETING_PROMOTIONS_UPDATED";
  /** Replace-style write of the full promotion records — retention and system
   * passes construct the surviving set explicitly. */
  payload: {
    talkShowAppearances: Record<string, import("./marketing.types").TalkShowAppearance>;
    photoshoots: Record<string, import("./marketing.types").MagazinePhotoshoot>;
  };
}
export interface WeekSummariesUpdatedImpact extends BaseImpact {
  type: "WEEK_SUMMARIES_UPDATED";
  /** Replace-style write of the rolling summary window (most recent last). */
  payload: { summaries: import("./engine.types").WeekSummary[] };
}
export interface OpportunitiesUpdatedImpact extends BaseImpact {
  type: "OPPORTUNITIES_UPDATED";
  payload: { opportunities: import("./project.types").Opportunity[] };
}
export interface SimMemoryUpdatedImpact extends BaseImpact {
  type: "SIM_MEMORY_UPDATED";
  payload: {
    /** Shallow merge into simMemory, excluding the typed eventLogs record
     * (use EVENT_LOG_APPENDED for those). */
    update: Partial<Omit<SimMemory, "eventLogs">>;
  };
}
export interface EventLogAppendedImpact extends BaseImpact {
  type: "EVENT_LOG_APPENDED";
  payload: {
    [K in keyof SimMemory["eventLogs"]]: {
      domain: K;
      entries: SimMemory["eventLogs"][K];
    };
  }[keyof SimMemory["eventLogs"]];
}
export interface AwardsRecordedImpact extends BaseImpact {
  type: "AWARDS_RECORDED";
  payload: { awards: import("./project.types").Award[] };
}
export interface RivalsMergedImpact extends BaseImpact {
  type: "RIVALS_MERGED";
  payload: {
    /** The absorbed rival — removed from entities; its slate, vault rights,
     * and platforms transfer to the acquirer (player or rival). */
    mergedRivalId: string;
    acquirerId: string;
  };
}
export interface RivalAddedImpact extends BaseImpact {
  type: "RIVAL_ADDED";
  payload: { rival: import("./studio.types").RivalStudio };
}
export interface RivalRemovedImpact extends BaseImpact {
  type: "RIVAL_REMOVED";
  payload: { rivalId: string };
}
export interface DistressedOffersUpdatedImpact extends BaseImpact {
  type: "DISTRESSED_OFFERS_UPDATED";
  payload: { offers: import("./distress.types").DistressedAssetOffer[] };
}
export interface FestivalSubmissionsUpdatedImpact extends BaseImpact {
  type: "FESTIVAL_SUBMISSIONS_UPDATED";
  payload: { submissions: import("./project.types").FestivalSubmission[] };
}

// Generic impact interfaces for typed impacts whose payloads are handled by their respective handler modules
export interface NarrativeEventImpact extends BaseImpact {
  type: "NARRATIVE_EVENT";
  /** Summary-only channel: collected by WeekCoordinator.buildSummary into
   * WeekSummary.narrativeEvents. Reducer application is a deliberate no-op —
   * the same contract NEWS_ADDED already follows. */
  payload: import("./engine.types").NarrativeEvent;
}
export interface ContractRemovedImpact extends BaseImpact {
  type: "CONTRACT_REMOVED";
  payload: {
    /** Removal keyed by the project/talent pair — deletes the contract entity
     * and keeps both contract indexes synchronized. */
    projectId: string;
    talentId: string;
  };
}
export interface DecisionCreatedImpact extends BaseImpact {
  type: "DECISION_CREATED";
  /** A blocking player decision. The reducer persists it into canonical
   * state.pendingDecisions, so it survives save/load and rehydrates into the
   * modal queue — replacing the ephemeral MODAL_TRIGGERED fire-and-forget. */
  payload: { decision: import("./modal.types").PendingDecision };
}
export interface DecisionResolvedImpact extends BaseImpact {
  type: "DECISION_RESOLVED";
  /** Removes the pending decision from canonical state exactly once —
   * emitted by player resolution actions so a decided modal never reappears. */
  payload: { decisionId: string };
}
export interface TalentsBatchUpdatedImpact extends BaseImpact {
  type: "TALENTS_BATCH_UPDATED";
  payload: {
    /** Many entity updates applied with ONE talents-map clone — the typed
     * replacement for per-entity fan-out amplification. */
    updates: TalentUpdate[];
  };
}
export interface ProjectsBatchUpdatedImpact extends BaseImpact {
  type: "PROJECTS_BATCH_UPDATED";
  payload: { updates: ProjectUpdate[] };
}
export interface TalentAddedImpact extends BaseImpact {
  type: "TALENT_ADDED";
  payload: { talents: import("./talent.types").Talent[] };
}
export interface TalentRemovedImpact extends BaseImpact {
  type: "TALENT_REMOVED";
  payload: { talentId: string; causeOfRemoval?: string; deathType?: string; deathWeek?: number };
}
export interface CastingConstraintCheckedImpact extends BaseImpact {
  type: "CASTING_CONSTRAINT_CHECKED";
  payload: {
    check: unknown;
    comfortLevel?: import("./casting.types").TalentComfortLevel;
    premiumRates?: import("./casting.types").ComfortPremiumRates;
  };
}
export interface MedicalLeaveTriggeredImpact extends BaseImpact {
  type: "MEDICAL_LEAVE_TRIGGERED";
  payload: { talentId: string; weeks: number };
}
export interface RelationshipFormedImpact extends BaseImpact {
  type: "RELATIONSHIP_FORMED";
  payload: { key: string; relationship: import("./relationship.types").TalentRelationship };
}
export interface RelationshipUpdatedImpact extends BaseImpact {
  type: "RELATIONSHIP_UPDATED";
  payload: {
    key?: string;
    relationship?:
      | import("./relationship.types").TalentRelationship
      | import("../systems/talent/talentAgentInteractions").TalentAgentRelationship;
    relationshipId?: string;
    update?: Partial<import("./relationship.types").TalentRelationship>;
  };
}
export interface CliqueFormedImpact extends BaseImpact {
  type: "CLIQUE_FORMED";
  payload: { cliqueId: string; clique: import("./clique.types").Clique };
}
export interface CliqueUpdatedImpact extends BaseImpact {
  type: "CLIQUE_UPDATED";
  payload: { cliqueId: string; clique: import("./clique.types").Clique };
}
export interface ScreenplayNoteCreatedImpact extends BaseImpact {
  type: "SCREENPLAY_NOTE_CREATED";
  payload: { note: import("./production.types").ScreenplayNote };
}
export interface ScreenplayNoteImplementedImpact extends BaseImpact {
  type: "SCREENPLAY_NOTE_IMPLEMENTED";
  payload: { noteId: string; note: import("./production.types").ScreenplayNote };
}
export interface ProductionAdditionCreatedImpact extends BaseImpact {
  type: "PRODUCTION_ADDITION_CREATED";
  payload: { addition: import("./production.types").ProductionAddition };
}
export interface CreditSceneCreatedImpact extends BaseImpact {
  type: "CREDIT_SCENE_CREATED";
  payload: { scene: import("./production.types").CreditScene };
}
export interface CreditSceneUpdatedImpact extends BaseImpact {
  type: "CREDIT_SCENE_UPDATED";
  payload: { scene: import("./production.types").CreditScene };
}
export interface TalkShowAppearanceCreatedImpact extends BaseImpact {
  type: "TALK_SHOW_APPEARANCE_CREATED";
  payload: { talentId?: string; appearance: import("./marketing.types").TalkShowAppearance };
}
export interface PhotoshootCreatedImpact extends BaseImpact {
  type: "PHOTOSHOOT_CREATED";
  payload: { talentId?: string; photoshoot: import("./marketing.types").MagazinePhotoshoot };
}
export interface TalkShowAppearancesBatchCreatedImpact extends BaseImpact {
  type: "TALK_SHOW_APPEARANCES_BATCH_CREATED";
  payload: { appearances: import("./marketing.types").TalkShowAppearance[] };
}
export interface PhotoshootsBatchCreatedImpact extends BaseImpact {
  type: "PHOTOSHOOTS_BATCH_CREATED";
  payload: { photoshoots: import("./marketing.types").MagazinePhotoshoot[] };
}
export interface PressTourCreatedImpact extends BaseImpact {
  type: "PRESS_TOUR_CREATED";
  payload: {
    tour: import("./marketing.types").PressTour;
    projectId?: string;
    notification?: string;
  };
}
export interface BreakoutStarCreatedImpact extends BaseImpact {
  type: "BREAKOUT_STAR_CREATED";
  payload: {
    breakoutId?: string;
    breakout: import("./discovery.types").BreakoutStar;
    notification?: string;
  };
}
export interface BreakoutStarUpdatedImpact extends BaseImpact {
  type: "BREAKOUT_STAR_UPDATED";
  payload: { breakoutId?: string; breakout: import("./discovery.types").BreakoutStar };
}
export interface GuestStarOpportunityImpact extends BaseImpact {
  type: "GUEST_STAR_OPPORTUNITY";
  payload: {
    bookingId?: string;
    booking: import("./discovery.types").GuestStarBooking;
    notification?: string;
  };
}
export interface GuestStarBookedImpact extends BaseImpact {
  type: "GUEST_STAR_BOOKED";
  payload: { bookingId?: string; booking: import("./discovery.types").GuestStarBooking };
}
export interface DiscoveryStateUpdatedImpact extends BaseImpact {
  type: "DISCOVERY_STATE_UPDATED";
  payload: { discovery: Partial<import("./discovery.types").DiscoveryState> };
}
export interface FranchiseUpdatedImpact extends BaseImpact {
  type: "FRANCHISE_UPDATED";
  payload: { franchiseId: string; update: Partial<import("./franchise.types").Franchise> };
}
export interface VaultAssetUpdatedImpact extends BaseImpact {
  type: "VAULT_ASSET_UPDATED";
  payload: { assetId: string; update: Partial<import("./state.types").IPAsset> };
}
export interface DealUpdatedImpact extends BaseImpact {
  type: "DEAL_UPDATED";
  payload: {
    dealId?: string;
    action: "add" | "expire" | "terminate";
    deal: import("./talent.types").TalentPact;
  };
}
export interface CastingConstraintViolationImpact extends BaseImpact {
  type: "CASTING_CONSTRAINT_VIOLATION";
  payload: { violation: unknown; notification: string };
}
export interface CastingPremiumDemandImpact extends BaseImpact {
  type: "CASTING_PREMIUM_DEMAND";
  payload: {
    talentId: string;
    projectId: string;
    requirement: unknown;
    requestedPremium: number;
    notification: string;
  };
}
export interface CastingAlternativeSuggestedImpact extends BaseImpact {
  type: "CASTING_ALTERNATIVE_SUGGESTED";
  payload: {
    projectId: string;
    originalTalentId: string;
    alternativeTalentIds: string[];
    requirement: unknown;
  };
}
export interface ContractAddedImpact extends BaseImpact {
  type: "CONTRACT_ADDED";
  payload: { contract: import("./talent.types").Contract };
}
export interface HeadlinePostedImpact extends BaseImpact {
  type: "HEADLINE_POSTED";
  payload?: { headline?: import("./engine.types").NewsEvent };
}
export interface IndustryRumorsUpdatedImpact extends BaseImpact {
  type: "INDUSTRY_RUMORS_UPDATED";
  payload: { rumors?: import("./engine.types").Rumor[] };
}
export interface IpUpdatedImpact extends BaseImpact {
  type: "IP_UPDATED";
  payload: { assetId: string; update: Partial<IPAsset> };
}

export type StateImpact =
  | FundsImpact
  | FundsDeductedImpact
  | ProjectCreatedImpact
  | ProjectUpdateImpact
  | ProjectRemovedImpact
  | NewsImpact
  | TalentUpdateImpact
  | PrestigeChangedImpact
  | BuyerUpdateImpact
  | RivalUpdateImpact
  | OpportunityUpdateImpact
  | TrendsUpdateImpact
  | ScandalAddedImpact
  | ScandalRemovedImpact
  | ScandalUpdatedImpact
  | MarketEventUpdateImpact
  | LedgerImpact
  | FinanceTransactionImpact
  | FinanceSnapshotImpact
  | StudioUpdatedImpact
  | AchievementUnlockedImpact
  | PilotGraduatedImpact
  | VaultUpdatedImpact
  | MarketingPromotionsUpdatedImpact
  | WeekSummariesUpdatedImpact
  | OpportunitiesUpdatedImpact
  | NarrativeEventImpact
  | ContractRemovedImpact
  | DecisionCreatedImpact
  | DecisionResolvedImpact
  | TalentsBatchUpdatedImpact
  | ProjectsBatchUpdatedImpact
  | SimMemoryUpdatedImpact
  | EventLogAppendedImpact
  | AwardsRecordedImpact
  | RivalsMergedImpact
  | RivalAddedImpact
  | RivalRemovedImpact
  | DistressedOffersUpdatedImpact
  | FestivalSubmissionsUpdatedImpact
  | ShingleCreatedImpact
  | ShingleUpdatedImpact
  | ShingleDissolvedImpact
  | TVRecommendationsBatchCreatedImpact
  | RelationshipsBatchUpdatedImpact
  | TVRecommendationAcceptedImpact
  | TVRecommendationStateUpdatedImpact
  | TalentAddedImpact
  | TalentRemovedImpact
  | CastingConstraintCheckedImpact
  | MedicalLeaveTriggeredImpact
  | RelationshipFormedImpact
  | RelationshipUpdatedImpact
  | CliqueFormedImpact
  | CliqueUpdatedImpact
  | ScreenplayNoteCreatedImpact
  | ScreenplayNoteImplementedImpact
  | ProductionAdditionCreatedImpact
  | CreditSceneCreatedImpact
  | CreditSceneUpdatedImpact
  | TalkShowAppearanceCreatedImpact
  | TalkShowAppearancesBatchCreatedImpact
  | PhotoshootCreatedImpact
  | PhotoshootsBatchCreatedImpact
  | PressTourCreatedImpact
  | BreakoutStarCreatedImpact
  | BreakoutStarUpdatedImpact
  | GuestStarOpportunityImpact
  | GuestStarBookedImpact
  | DiscoveryStateUpdatedImpact
  | FranchiseUpdatedImpact
  | VaultAssetUpdatedImpact
  | DealUpdatedImpact
  | CastingConstraintViolationImpact
  | CastingPremiumDemandImpact
  | CastingAlternativeSuggestedImpact
  | ContractAddedImpact
  | HeadlinePostedImpact
  | IndustryRumorsUpdatedImpact
  | IpUpdatedImpact;
