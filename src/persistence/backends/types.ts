/**
 * Persistence backend interface (Phase 8 item 3).
 *
 * Exactly two production backends exist: Electron IPC (when the versioned
 * preload API is present) and the OPFS worker (in capable browsers). Backends
 * are pure transport: they serialize/write and read/return raw envelope JSON.
 * All semantic validation — schema, version gate, integrity — happens once in
 * the shared facade regardless of backend, which makes accept/reject parity
 * structural rather than something that can drift.
 */

export const SAVE_SLOTS = [0, 1, 2] as const;
export type SaveSlot = (typeof SAVE_SLOTS)[number];

/** Slot ownership contract (Phase 8 item 4): slot 0 is autosave-only;
 * slots 1-2 are manual. Neither may silently overwrite the other. */
export const AUTOSAVE_SLOT = 0 as const;
export const MANUAL_SLOTS = [1, 2] as const;

export function isValidSlot(slot: unknown): slot is SaveSlot {
  return slot === 0 || slot === 1 || slot === 2;
}

export interface PersistenceBackend {
  readonly kind: "electron" | "opfs";
  /** Write a pre-serialized, pre-validated envelope JSON string. */
  save(slot: number, envelopeJson: string): Promise<void>;
  /** Read the raw envelope JSON string, or null when the slot is empty. */
  load(slot: number): Promise<string | null>;
  /** List occupied slot numbers. */
  list(): Promise<number[]>;
  /** Delete a slot. */
  delete(slot: number): Promise<void>;
  /** Human-readable backend capability note for honest UI surfacing. */
  readonly durabilityNote: string;
}

export class PersistenceUnavailableError extends Error {
  constructor(reason = "No persistence backend available in this environment") {
    super(reason);
    this.name = "PersistenceUnavailableError";
  }
}
