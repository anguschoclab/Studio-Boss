import { GameState, DecisionCreatedImpact, DecisionResolvedImpact } from "@/engine/types";

/**
 * Decision impacts — the canonical write path for blocking player decisions.
 *
 * DECISION_CREATED persists the decision into state.pendingDecisions so it
 * survives save/load and rehydrates into the modal queue. DECISION_RESOLVED
 * removes it exactly once when the player acts. Both are pure entity-map
 * operations; ordering among same-tick decisions follows emission order.
 */
export function handleDecisionCreated(state: GameState, impact: DecisionCreatedImpact): GameState {
  const decision = impact.payload.decision;
  if (!decision?.id) return state;
  // defensive at the reducer boundary — canonical state always has the
  // container, but legacy-shaped test states may not.
  const existing = state.pendingDecisions ?? [];
  if (existing.some((d) => d.id === decision.id)) return state;
  return {
    ...state,
    pendingDecisions: [...existing, decision],
  };
}

export function handleDecisionResolved(
  state: GameState,
  impact: DecisionResolvedImpact
): GameState {
  const decisionId = impact.payload?.decisionId;
  if (!decisionId) return state;
  const existing = state.pendingDecisions ?? [];
  if (!existing.some((d) => d.id === decisionId)) return state;
  return {
    ...state,
    pendingDecisions: existing.filter((d) => d.id !== decisionId),
  };
}
