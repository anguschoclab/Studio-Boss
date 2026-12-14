import { GameState } from "@/engine/types";

/**
 * Shingle-related impact handlers — extracted from inline registry lambdas.
 */

export function handleShingleCreated(
  state: GameState,
  impact: import("@/engine/types").StateImpact
): GameState {
  const { shingle } = impact.payload as { shingle: import("@/engine/types").ProducerShingle };
  const existing = state.entities.shingles || {};
  return {
    ...state,
    entities: {
      ...state.entities,
      shingles: { ...existing, [shingle.id]: shingle },
    },
  };
}

export function handleShingleUpdated(
  state: GameState,
  impact: import("@/engine/types").StateImpact
): GameState {
  const { shingleId, update } = impact.payload as {
    shingleId: string;
    update: Partial<import("@/engine/types").ProducerShingle>;
  };
  const existing = state.entities.shingles || {};
  const cur = existing[shingleId];
  if (!cur) return state;
  return {
    ...state,
    entities: {
      ...state.entities,
      shingles: { ...existing, [shingleId]: { ...cur, ...update } },
    },
  };
}

export function handleShingleDissolved(
  state: GameState,
  impact: import("@/engine/types").StateImpact
): GameState {
  const { shingleId } = impact.payload as { shingleId: string };
  const existing = { ...state.entities.shingles };
  delete existing[shingleId];
  return {
    ...state,
    entities: {
      ...state.entities,
      shingles: existing,
    },
  };
}
