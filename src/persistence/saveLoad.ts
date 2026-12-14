import { GameState, SaveSlotMeta } from "@/engine/types";
import { persistenceService } from "./PersistenceService";
import { migrateSave } from "@/engine/migrations";

/**
 * High-level orchestration for Game State Persistence.
 * This bridges the UI/Store to the background Save Worker.
 */

export type SaveResult =
  { ok: true } | { ok: false; reason: "worker-unavailable" | "error"; error?: unknown };

export async function saveGame(slot: number, state: GameState): Promise<SaveResult> {
  try {
    // 1. Offload to background worker (OPFS) — the worker wraps the runtime
    // state in the persistence envelope (version + timestamp).
    await persistenceService.save(slot, state);
    return { ok: true };
  } catch (e) {
    if (e instanceof Error && e.name === "PersistenceUnavailableError") {
      return { ok: false, reason: "worker-unavailable", error: e };
    }
    console.error("[SaveLoad] Failed to save game state", e);
    return { ok: false, reason: "error", error: e };
  }
}

interface SaveEnvelope {
  version: number;
  savedAt: number;
  state: GameState;
}

async function loadEnvelope(slot: number): Promise<SaveEnvelope | null> {
  const envelope = (await persistenceService.load(slot)) as SaveEnvelope | null;
  if (!envelope || typeof envelope !== "object" || !envelope.state) return null;
  return envelope;
}

export async function loadGame(slot: number): Promise<GameState | null> {
  try {
    const envelope = await loadEnvelope(slot);
    if (!envelope) return null;

    return migrateSave(envelope.state);
  } catch (e) {
    console.error("[SaveLoad] Failed to load game state", e);
    return null;
  }
}

export interface SaveSlotInfo extends SaveSlotMeta {
  exists: boolean;
}

/**
 * Returns a preview of all available save slots.
 */
export async function getSaveSlots(): Promise<SaveSlotInfo[]> {
  const slots: SaveSlotInfo[] = [];

  for (let i = 0; i < 3; i++) {
    const envelope = await loadEnvelope(i).catch(() => null);
    if (envelope) {
      const state = envelope.state;
      slots.push({
        slot: i,
        exists: true,
        studioName: state.studio.name || "Active Game",
        archetype: state.studio.archetype || "major",
        week: state.week || 1,
        cash: state.finance.cash || 0,
        timestamp: envelope.savedAt || 0,
      });
    } else {
      slots.push({
        slot: i,
        exists: false,
        studioName: "",
        archetype: "indie",
        week: 0,
        cash: 0,
        timestamp: 0,
      });
    }
  }

  return slots;
}
