import { GameState } from "@/engine/types";
import type {
  TVRecommendationsBatchCreatedImpact,
  TVRecommendationAcceptedImpact,
  TVRecommendationStateUpdatedImpact,
} from "@/engine/types/state.types";

/**
 * TV-related impact handlers
 * Pure functions that apply TV-related state impacts
 */

export function handleTVRecommendationsBatchCreated(
  state: GameState,
  impact: TVRecommendationsBatchCreatedImpact
): GameState {
  if (!impact.payload?.recommendations?.length) return state;
  const additions: Record<string, (typeof impact.payload.recommendations)[number]> = {};
  for (const rec of impact.payload.recommendations) {
    if (rec?.id) additions[rec.id] = rec;
  }
  return {
    ...state,
    tvRecommendations: {
      ...state.tvRecommendations,
      recommendations: {
        ...state.tvRecommendations?.recommendations,
        ...additions,
      },
    },
  };
}

export function handleTVRecommendationAccepted(
  state: GameState,
  impact: TVRecommendationAcceptedImpact
): GameState {
  if (!impact.payload) return state;
  const { recommendationId } = impact.payload;
  if (!recommendationId) return state;

  const recommendations = state.tvRecommendations?.recommendations || {};
  const recommendation = recommendations[recommendationId];

  if (recommendation) {
    return {
      ...state,
      tvRecommendations: {
        ...state.tvRecommendations,
        recommendations: {
          ...recommendations,
          [recommendationId]: {
            ...recommendation,
            accepted: true,
            acceptedWeek: state.week,
          },
        },
      },
    };
  }
  return state;
}

export function handleTVRecommendationStateUpdated(
  state: GameState,
  impact: TVRecommendationStateUpdatedImpact
): GameState {
  if (!impact.payload) return state;
  const { tvRecommendations } = impact.payload;
  if (!tvRecommendations) return state;

  // Replace semantics — the payload carries the surviving record map. The
  // pre-retention implementation merged the bare record INTO the wrapper
  // object (writing entry ids as wrapper keys), which both corrupted the
  // shape and made pruning impossible; the type was never emitted before
  // Phase 7, so the defect was never exercised.
  return {
    ...state,
    tvRecommendations: {
      ...state.tvRecommendations,
      recommendations: tvRecommendations,
    },
  };
}
