import type { GameState } from "@/engine/types";
import {
  saveGameToSlot,
  loadGameFromSlot,
  listSaveSlots,
  type SaveResult as FacadeSaveResult,
  type SaveSlotInfo as FacadeSaveSlotInfo,
} from "./persistenceFacade";
import { AUTOSAVE_SLOT, MANUAL_SLOTS } from "./backends";

/**
 * Save/load entry points (Phase 8) — thin delegation over the persistence
 * facade, which is the single semantic-validation gate for both backends
 * (Electron IPC + OPFS worker). Slot ownership is enforced here:
 * slot 0 is autosave-only; manual saves go to slots 1-2.
 */

export type SaveResult =
  | { ok: true }
  | {
      ok: false;
      reason: "unavailable" | "invalid-state" | "backend-error" | "wrong-slot";
      error?: unknown;
    };

export interface SaveSlotInfo extends FacadeSaveSlotInfo {
  /** Ownership label for honest UI display. */
  ownership: "autosave" | "manual";
}

export async function saveGame(slot: number, state: GameState): Promise<SaveResult> {
  return (await saveGameToSlot(slot, state)) as SaveResult;
}

/** Manual save path — refuses the autosave-owned slot rather than silently
 * overwriting it (Phase 8 item 4). */
export async function saveGameManual(slot: number, state: GameState): Promise<SaveResult> {
  if (!(MANUAL_SLOTS as readonly number[]).includes(slot)) {
    return {
      ok: false,
      reason: "wrong-slot",
      error: new Error(`slot ${slot} is reserved for autosave — choose slot 1 or 2`),
    };
  }
  return (await saveGameToSlot(slot, state)) as SaveResult;
}

export async function loadGame(slot: number): Promise<GameState | null> {
  return loadGameFromSlot(slot);
}

export async function getSaveSlots(): Promise<SaveSlotInfo[]> {
  const slots = await listSaveSlots();
  return slots.map((s) => ({
    ...s,
    ownership: s.slot === AUTOSAVE_SLOT ? ("autosave" as const) : ("manual" as const),
  }));
}
