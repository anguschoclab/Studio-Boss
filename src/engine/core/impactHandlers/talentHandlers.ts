import { GameState } from "@/engine/types";
import type {
  TalentsBatchUpdatedImpact,
  TalentUpdateImpact,
  TalentAddedImpact,
  TalentRemovedImpact,
  CastingConstraintCheckedImpact,
  MedicalLeaveTriggeredImpact,
} from "@/engine/types/state.types";

/**
 * Talent-related impact handlers
 * Pure functions that apply talent-related state impacts
 */

export function handleTalentUpdated(state: GameState, impact: TalentUpdateImpact): GameState {
  const { talentId, update } = impact.payload;
  if (!state.entities?.talents) return state;
  const talents = { ...state.entities.talents };
  const talent = talents[talentId];
  if (talent) {
    const merged = { ...talent, ...update };
    // An explicit `undefined` in the update clears the field entirely, so the
    // entity serializes identically to a never-set field (no phantom keys).
    for (const k in update) {
      if (!Object.prototype.hasOwnProperty.call(update, k)) continue;
      const key = k as keyof typeof update;
      if (update[key] === undefined) delete merged[key];
    }
    talents[talentId] = merged;
  }
  return {
    ...state,
    entities: {
      ...state.entities,
      talents,
    },
  };
}

export function handleTalentAdded(state: GameState, impact: TalentAddedImpact): GameState {
  const talents = impact.payload?.talents;
  if (!talents?.length || !state.entities) return state;
  const next = { ...state.entities.talents };
  for (const t of talents) {
    if (t?.id) next[t.id] = t;
  }
  return {
    ...state,
    entities: {
      ...state.entities,
      talents: next,
    },
  };
}

export function handleTalentRemoved(state: GameState, impact: TalentRemovedImpact): GameState {
  if (!impact.payload) return state;
  const { talentId } = impact.payload;
  if (!talentId || !state.entities?.talents) return state;
  const talents = { ...state.entities.talents };
  delete talents[talentId];
  return {
    ...state,
    entities: {
      ...state.entities,
      talents,
    },
  };
}

export function handleCastingConstraintChecked(
  state: GameState,
  impact: CastingConstraintCheckedImpact
): GameState {
  if (!impact.payload) return state;
  const { check, comfortLevel, premiumRates } = impact.payload;
  const talentId = (check as { talentId?: string })?.talentId;
  if (!talentId) return state;

  return {
    ...state,
    entities: {
      ...state.entities,
      talents: {
        ...state.entities.talents,
        [talentId]: {
          ...state.entities.talents?.[talentId],
          comfortLevel,
          comfortPremiumRates: premiumRates,
        },
      },
    },
  };
}

export function handleMedicalLeaveTriggered(
  state: GameState,
  impact: MedicalLeaveTriggeredImpact
): GameState {
  const { talentId, weeks } = impact.payload;
  const talents = { ...state.entities.talents };
  const talent = talents[talentId];
  if (talent) {
    talents[talentId] = {
      ...talent,
      onMedicalLeave: true,
      medicalLeaveEndsWeek: state.week + weeks,
      fatigue: Math.max(0, (talent.fatigue ?? 0) - 20),
    };
  }
  return { ...state, entities: { ...state.entities, talents } };
}

export function handleTalentsBatchUpdated(
  state: GameState,
  impact: TalentsBatchUpdatedImpact
): GameState {
  if (!state.entities?.talents) return state;
  const { updates } = impact.payload;
  if (!updates || updates.length === 0) return state;
  // ONE clone for the whole batch — the performance point of the type.
  const talents = { ...state.entities.talents };
  let changed = false;
  for (const { talentId, update } of updates) {
    const talent = talents[talentId];
    if (!talent) continue;
    const merged = { ...talent, ...update };
    for (const k in update) {
      if (!Object.prototype.hasOwnProperty.call(update, k)) continue;
      const key = k as keyof typeof update;
      if (update[key] === undefined) delete merged[key];
    }
    talents[talentId] = merged;
    changed = true;
  }
  if (!changed) return state;
  return {
    ...state,
    entities: {
      ...state.entities,
      talents,
    },
  };
}
