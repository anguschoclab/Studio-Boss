import type { PersistenceBackend } from "./types";
import { createElectronBackend } from "./electronBackend";
import { createOpfsBackend } from "./opfsBackend";

export type { PersistenceBackend, SaveSlot } from "./types";
export {
  SAVE_SLOTS,
  AUTOSAVE_SLOT,
  MANUAL_SLOTS,
  isValidSlot,
  PersistenceUnavailableError,
} from "./types";

let selected: PersistenceBackend | null | undefined;

/**
 * Backend selection (Phase 8 item 3): exactly two production backends —
 * Electron IPC when the versioned preload API exists, otherwise the OPFS
 * worker in capable browsers. When neither exists persistence is honestly
 * unavailable — no silent no-op fallback.
 */
export function getPersistenceBackend(): PersistenceBackend | null {
  if (selected !== undefined) return selected;
  selected = createElectronBackend() ?? createOpfsBackend();
  return selected;
}

/** Test hook — reset memoized selection. */
export function resetPersistenceBackendForTests(): void {
  selected = undefined;
}
