import type { GameState } from "@/engine/types";
import {
  getPersistenceBackend,
  isValidSlot,
  PersistenceUnavailableError,
  type PersistenceBackend,
} from "./backends";
import { ENVELOPE_VERSION, SAVE_FORMAT, parseAndValidate, validateSaveData } from "./saveSchema";

/** Consistent across both backends (Phase 8 item 6) — enforced at the
 * facade so Electron and OPFS behave identically. Electron main also enforces
 * at transport level as defense in depth. */
export const MAX_SAVE_BYTES = 10 * 1024 * 1024;

/**
 * Persistence facade (Phase 8) — the single semantic-validation gate for both
 * backends. Backends are pure transport; every write is schema-validated
 * before serialization and every load is schema-validated before the state
 * re-enters the game. Parity is structural: there is exactly one code path.
 */

export type SaveResult =
  | { ok: true }
  | { ok: false; reason: "unavailable" | "invalid-state" | "backend-error"; error?: unknown };

export interface SaveSlotInfo {
  slot: number;
  occupied: boolean;
  savedAt: number | null;
  /** Preview fields extracted during the single validation parse — honest
   * metadata with no sidecar (Phase 8 item 7): the parse already happened,
   * so surfacing these costs nothing and cannot drift. */
  studioName: string | null;
  week: number | null;
  cash: number | null;
  /** Present but failed validation — surfaced honestly, never silently loaded. */
  corrupt: boolean;
}

export class SaveValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SaveValidationError";
  }
}

function requireBackend(): PersistenceBackend {
  const backend = getPersistenceBackend();
  if (!backend) throw new PersistenceUnavailableError();
  return backend;
}

/** Build the canonical envelope for a runtime state, validating BEFORE
 * serialization — invalid state is never written (Phase 8 item 2). */
export function buildValidatedEnvelope(state: GameState): string {
  const envelope = {
    format: SAVE_FORMAT,
    saveVersion: ENVELOPE_VERSION,
    savedAt: Date.now(),
    state,
  };
  const validation = validateSaveData(envelope);
  if (!validation.success) {
    throw new SaveValidationError(`state failed save validation: ${validation.error}`);
  }
  return JSON.stringify(envelope);
}

/** Parse and validate raw envelope JSON into runtime state — the single load
 * gate. Throws SaveValidationError on any rejection. */
export function parseValidatedState(envelopeJson: string): GameState {
  const result = parseAndValidate(envelopeJson);
  if (!result.success) {
    throw new SaveValidationError(`save failed validation: ${result.error}`);
  }
  return (result.data as { state: GameState }).state;
}

export function isPersistenceAvailable(): boolean {
  return getPersistenceBackend() !== null;
}

export async function saveGameToSlot(slot: number, state: GameState): Promise<SaveResult> {
  if (!isValidSlot(slot)) {
    return { ok: false, reason: "invalid-state", error: new Error(`invalid slot ${slot}`) };
  }
  try {
    const backend = requireBackend();
    const envelopeJson = buildValidatedEnvelope(state);
    if (envelopeJson.length > MAX_SAVE_BYTES) {
      throw new SaveValidationError(`save exceeds ${MAX_SAVE_BYTES} bytes`);
    }
    await backend.save(slot, envelopeJson);
    return { ok: true };
  } catch (e) {
    if (e instanceof PersistenceUnavailableError)
      return { ok: false, reason: "unavailable", error: e };
    if (e instanceof SaveValidationError) return { ok: false, reason: "invalid-state", error: e };
    console.error("[Persistence] save failed", e);
    return { ok: false, reason: "backend-error", error: e };
  }
}

export async function loadGameFromSlot(slot: number): Promise<GameState | null> {
  if (!isValidSlot(slot)) return null;
  try {
    const backend = requireBackend();
    const json = await backend.load(slot);
    if (json === null) return null;
    if (json.length > MAX_SAVE_BYTES) return null; // oversized — never enter game state
    return parseValidatedState(json);
  } catch (e) {
    if (e instanceof PersistenceUnavailableError) return null;
    // Corrupt or incompatible saves surface honestly: logged + treated as
    // unloadable rather than silently migrated or partially accepted.
    console.error(`[Persistence] load of slot ${slot} failed validation`, e);
    return null;
  }
}

/** Load with the raw envelope metadata — for slot previews. */
export async function loadSlotMetadata(slot: number): Promise<SaveSlotInfo> {
  const base: SaveSlotInfo = {
    slot,
    occupied: false,
    savedAt: null,
    studioName: null,
    week: null,
    cash: null,
    corrupt: false,
  };
  if (!isValidSlot(slot)) return base;
  try {
    const backend = requireBackend();
    const json = await backend.load(slot);
    if (json === null) return base;
    let result;
    try {
      result = parseAndValidate(json);
    } catch {
      // unparseable JSON (truncated write, corruption) — the slot IS occupied,
      // its content is corrupt. Honest surfacing, never silent absence.
      return { ...base, occupied: true, corrupt: true };
    }
    if (!result.success) return { ...base, occupied: true, corrupt: true };
    const envelope = result.data as {
      savedAt?: number;
      state?: { studio?: { name?: string }; week?: number; finance?: { cash?: number } };
    };
    return {
      slot,
      occupied: true,
      corrupt: false,
      savedAt: envelope.savedAt ?? null,
      studioName: envelope.state?.studio?.name ?? null,
      week: envelope.state?.week ?? null,
      cash: envelope.state?.finance?.cash ?? null,
    };
  } catch {
    return base;
  }
}

export async function listSaveSlots(): Promise<SaveSlotInfo[]> {
  try {
    const backend = requireBackend();
    const occupied = new Set(await backend.list());
    const infos = await Promise.all(
      [0, 1, 2].map(async (slot) => {
        if (!occupied.has(slot))
          return {
            slot,
            occupied: false,
            savedAt: null,
            studioName: null,
            week: null,
            cash: null,
            corrupt: false,
          };
        return loadSlotMetadata(slot);
      })
    );
    return infos;
  } catch {
    return [0, 1, 2].map((slot) => ({
      slot,
      occupied: false,
      savedAt: null,
      studioName: null,
      week: null,
      cash: null,
      corrupt: false,
    }));
  }
}

export async function deleteSaveSlot(slot: number): Promise<boolean> {
  if (!isValidSlot(slot)) return false;
  try {
    const backend = requireBackend();
    await backend.delete(slot);
    return true;
  } catch {
    return false;
  }
}

/** Export/import remain explicit and validated (Phase 8 item 6). Import
 * applies the identical schema gate as a normal load — parity is the point. */
export async function importValidatedState(envelopeJson: string): Promise<GameState | null> {
  try {
    return parseValidatedState(envelopeJson);
  } catch (e) {
    console.error("[Persistence] import failed validation", e);
    return null;
  }
}

/**
 * Explicit user-driven export/import (Phase 8 item 6 / Phase 9 item 5).
 * Electron-only — the native file dialogs live in main; browsers report
 * honest unavailability rather than faking file access. Import re-validates
 * through the canonical schema before anything is written, and the imported
 * envelope is persisted through the same validated write path as any save.
 */
export async function exportSlotToFile(slot: number): Promise<SaveResult> {
  if (!isValidSlot(slot)) {
    return { ok: false, reason: "invalid-state", error: new Error(`invalid slot ${slot}`) };
  }
  const api = typeof window !== "undefined" ? window.electronAPI : undefined;
  if (!api || api.apiVersion !== 2) {
    return {
      ok: false,
      reason: "unavailable",
      error: new Error("export requires the Electron backend"),
    };
  }
  try {
    const ok = await api.exportSave(slot);
    return ok ? { ok: true } : { ok: false, reason: "backend-error" };
  } catch (e) {
    return { ok: false, reason: "backend-error", error: e };
  }
}

export type ImportResult =
  | { ok: true; state: GameState }
  | {
      ok: false;
      reason: "unavailable" | "cancelled" | "invalid-state" | "backend-error";
      error?: unknown;
    };

export async function importSaveFromFile(): Promise<ImportResult> {
  const api = typeof window !== "undefined" ? window.electronAPI : undefined;
  if (!api || api.apiVersion !== 2) {
    return {
      ok: false,
      reason: "unavailable",
      error: new Error("import requires the Electron backend"),
    };
  }
  try {
    const json = await api.importSave();
    if (json === null) return { ok: false, reason: "cancelled" };
    if (json.length > MAX_SAVE_BYTES) {
      return {
        ok: false,
        reason: "invalid-state",
        error: new Error(`save exceeds ${MAX_SAVE_BYTES} bytes`),
      };
    }
    // Canonical schema gate — identical validation to slot loads.
    const state = parseValidatedState(json);
    return { ok: true, state };
  } catch (e) {
    if (e instanceof SaveValidationError) return { ok: false, reason: "invalid-state", error: e };
    return { ok: false, reason: "backend-error", error: e };
  }
}
