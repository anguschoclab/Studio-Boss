import { GameState } from "@/engine/types";
import type {
  PrestigeChangedImpact,
  NewsImpact,
  StudioUpdatedImpact,
  AchievementUnlockedImpact,
} from "@/engine/types/state.types";

/**
 * Studio-related impact handlers
 * Pure functions that apply studio-related state impacts
 */

export function handlePrestigeChanged(state: GameState, impact: PrestigeChangedImpact): GameState {
  const { amount } = impact.payload;
  return {
    ...state,
    studio: {
      ...state.studio,
      prestige: Math.max(0, state.studio.prestige + amount),
    },
  };
}

export function handleNewsAdded(state: GameState, _impact: NewsImpact): GameState {
  // News events are captured by WeekCoordinator.buildSummary() into weekSummaries[].newsEvents.
  // This handler is a no-op — the impact is still processed by the coordinator for summary collection.
  return state;
}

export function handleStudioUpdated(state: GameState, impact: StudioUpdatedImpact): GameState {
  return {
    ...state,
    studio: { ...state.studio, ...impact.payload.update },
  };
}

export function handleAchievementUnlocked(
  state: GameState,
  impact: AchievementUnlockedImpact
): GameState {
  const existing = state.studio.achievements ?? [];
  if (existing.includes(impact.payload.achievementId)) return state;
  return {
    ...state,
    studio: {
      ...state.studio,
      achievements: [...existing, impact.payload.achievementId],
    },
  };
}

/**
 * Summary-only impact — collected by WeekCoordinator.buildSummary into
 * WeekSummary.narrativeEvents. Deliberate reducer no-op, same contract as news.
 */
export function handleNarrativeEvent(
  state: GameState,
  _impact: import("@/engine/types/state.types").NarrativeEventImpact
): GameState {
  return state;
}
