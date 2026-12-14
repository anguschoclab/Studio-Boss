import type { GameState } from "../types";
import { defaultSimMemory } from "../core/simMemory";

/**
 * Save normalization for current-version saves.
 *
 * Format versioning lives in the persistence envelope and is enforced by the
 * save schema before this function ever runs — wrong-version saves are
 * rejected at the boundary, never migrated. This function is purely
 * defensive normalization for states that pass the schema but carry
 * partially written containers.
 */
export function migrateSave(raw: GameState): GameState {
  if (raw.simMemory != null) return raw;
  return { ...raw, simMemory: defaultSimMemory() };
}
