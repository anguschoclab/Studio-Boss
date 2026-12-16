import type { PersistenceBackend } from "./types";

/**
 * Electron IPC persistence backend (Phase 8 item 3).
 *
 * Transport-only contract: pre-validated serialized envelope JSON crosses the
 * bridge in both directions. Electron main re-validates transport concerns
 * (size, JSON parseability, pollution keys, strict slots) and writes
 * atomically via temp+rename. Semantic validation never crosses the bridge —
 * the canonical schema is applied by the shared facade for both backends.
 *
 * Writes are atomic (temp+rename in main). Durability: OS file semantics
 * after rename — no fsync guarantee is claimed.
 */
export function createElectronBackend(): PersistenceBackend | null {
  if (typeof window === "undefined") return null;
  const api = window.electronAPI;
  // Versioned contract probe — version 2 is the transport-only protocol.
  if (!api || typeof api.apiVersion !== "number" || api.apiVersion < 2) {
    return null;
  }
  if (typeof api.saveGame !== "function" || typeof api.loadGame !== "function") {
    return null;
  }

  return {
    kind: "electron",
    durabilityNote: "Atomic writes (temp+rename) on local disk",
    async save(slot, envelopeJson) {
      const ok = await api.saveGame(slot, envelopeJson);
      if (!ok) throw new Error(`Electron save-game rejected slot ${slot}`);
    },
    async load(slot) {
      return await api.loadGame(slot);
    },
    async list() {
      return await api.listSaves();
    },
    async delete(slot) {
      const ok = await api.deleteSave(slot);
      if (!ok) throw new Error(`Electron delete-save rejected slot ${slot}`);
    },
  };
}
