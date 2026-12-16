import type {
  HeadlineCategory,
  Project,
  Talent,
  RivalStudio,
  Buyer,
  Franchise,
} from "@/engine/types";
import type {
  NewsImpact,
  FundsImpact,
  FundsDeductedImpact,
  ProjectUpdateImpact,
  TalentUpdateImpact,
  PrestigeChangedImpact,
  BuyerUpdateImpact,
  RivalUpdateImpact,
  FranchiseUpdatedImpact,
  FinanceTransactionImpact,
  TVRecommendationAcceptedImpact,
} from "@/engine/types/state.types";

/**
 * Typed impact constructor functions.
 *
 * Replaces `as any` / `` casts at call sites
 * with factory functions that produce correctly-typed impacts.
 */
export const impacts = {
  newsAdded(payload: {
    id?: string;
    headline: string;
    description?: string;
    type?: import("@/engine/types").NewsEventType;
    category?: HeadlineCategory;
    impact?: string;
    publication?: string;
    talentId?: string;
    projectId?: string;
    rivalId?: string;
    buyerId?: string;
  }): NewsImpact {
    return { type: "NEWS_ADDED", payload };
  },

  fundsChanged(amount: number): FundsImpact {
    return { type: "FUNDS_CHANGED", payload: { amount } };
  },

  fundsDeducted(amount: number): FundsDeductedImpact {
    return { type: "FUNDS_DEDUCTED", payload: { amount } };
  },

  tvRecommendationAccepted(
    recommendationId: string,
    talentId: string,
    notification: string
  ): TVRecommendationAcceptedImpact {
    return {
      type: "TV_RECOMMENDATION_ACCEPTED",
      payload: { recommendationId, talentId, notification },
    };
  },

  financeTransaction(
    amount: number,
    description: string,
    targetId?: string
  ): FinanceTransactionImpact {
    return { type: "FINANCE_TRANSACTION", payload: { amount, description, targetId } };
  },

  projectUpdated(projectId: string, update: Partial<Project>): ProjectUpdateImpact {
    return { type: "PROJECT_UPDATED", payload: { projectId, update } };
  },

  talentUpdated(talentId: string, update: Partial<Talent>): TalentUpdateImpact {
    return { type: "TALENT_UPDATED", payload: { talentId, update } };
  },

  prestigeChanged(amount: number): PrestigeChangedImpact {
    return { type: "PRESTIGE_CHANGED", payload: { amount } };
  },

  buyerUpdated(buyerId: string, update: Partial<Buyer>): BuyerUpdateImpact {
    return { type: "BUYER_UPDATED", payload: { buyerId, update } };
  },

  rivalUpdated(
    rivalId: string,
    update: Partial<RivalStudio>,
    deltas?: { prestige?: number; strength?: number }
  ): RivalUpdateImpact {
    return { type: "RIVAL_UPDATED", payload: { rivalId, update, ...(deltas ? { deltas } : {}) } };
  },

  franchiseUpdated(franchiseId: string, update: Partial<Franchise>): FranchiseUpdatedImpact {
    return { type: "FRANCHISE_UPDATED", payload: { franchiseId, update } };
  },

  /**
   * A blocking player decision — persisted into canonical pendingDecisions by
   * the reducer, rehydrated into the modal queue after load. The id MUST be
   * stable for the same underlying decision (e.g. `greenlight-<projectId>`):
   * dedupe is id-keyed, so a stable id means the decision exists exactly once
   * no matter how many ticks re-emit it.
   */
  decisionCreated(
    id: string,
    modalType: import("../types/modal.types").ModalType,
    payload: import("../types/modal.types").ModalPayloadMap[typeof modalType],
    createdWeek: number,
    priority: number = 10
  ): import("../types/state.types").DecisionCreatedImpact {
    return {
      type: "DECISION_CREATED",
      payload: {
        decision: { id, type: modalType, payload, createdWeek, priority } as never,
      },
    };
  },

  decisionResolved(decisionId: string): import("../types/state.types").DecisionResolvedImpact {
    return { type: "DECISION_RESOLVED", payload: { decisionId } };
  },

  // ── Store write-path constructors (Phase 6 item 8) ─────────────────────
  // Player actions construct batches with these and reduce them once through
  // applyImpacts — the shared handlers own entity insertion, index
  // synchronization, and cash arithmetic exactly once.

  projectCreated(project: Project): import("../types/state.types").StateImpact {
    return {
      type: "PROJECT_CREATED",
      payload: { project },
    } as import("../types/state.types").StateImpact;
  },

  contractAdded(
    contract: import("@/engine/types").Contract
  ): import("../types/state.types").StateImpact {
    return {
      type: "CONTRACT_ADDED",
      payload: { contract },
    } as import("../types/state.types").StateImpact;
  },

  contractRemoved(projectId: string, talentId: string): import("../types/state.types").StateImpact {
    return {
      type: "CONTRACT_REMOVED",
      payload: { projectId, talentId },
    } as import("../types/state.types").StateImpact;
  },

  dealAdded(
    deal: import("../types/talent.types").TalentPact
  ): import("../types/state.types").StateImpact {
    return {
      type: "DEAL_UPDATED",
      payload: { action: "add", deal },
    } as import("../types/state.types").StateImpact;
  },

  vaultUpdated(
    vault: import("@/engine/types").IPAsset[]
  ): import("../types/state.types").StateImpact {
    return {
      type: "VAULT_UPDATED",
      payload: { vault },
    } as import("../types/state.types").StateImpact;
  },

  opportunitiesUpdated(
    opportunities: import("../types/project.types").Opportunity[]
  ): import("../types/state.types").StateImpact {
    return {
      type: "OPPORTUNITIES_UPDATED",
      payload: { opportunities },
    } as import("../types/state.types").StateImpact;
  },

  festivalSubmissionsUpdated(
    submissions: import("../types/project.types").FestivalSubmission[]
  ): import("../types/state.types").StateImpact {
    return {
      type: "FESTIVAL_SUBMISSIONS_UPDATED",
      payload: { submissions },
    } as import("../types/state.types").StateImpact;
  },

  studioUpdated(
    update: Partial<import("../types/studio.types").GameState["studio"]>
  ): import("../types/state.types").StateImpact {
    return {
      type: "STUDIO_UPDATED",
      payload: { update },
    } as import("../types/state.types").StateImpact;
  },
};
