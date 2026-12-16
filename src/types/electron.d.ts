export interface ElectronAPI {
  /** Versioned API contract — the renderer probes this before selecting the
   * Electron persistence backend. Version 2: transport-only, serialized
   * envelope JSON crosses the bridge, never raw state. */
  apiVersion: number;

  // Persistence — transport-only contract.
  saveGame: (slot: number, envelopeJson: string) => Promise<boolean>;
  loadGame: (slot: number) => Promise<string | null>;
  listSaves: () => Promise<number[]>;
  deleteSave: (slot: number) => Promise<boolean>;

  // Explicit user-driven export/import through native file dialogs.
  // importSave returns the transport-validated envelope JSON for the renderer
  // to schema-validate (the canonical gate never moves into main).
  exportSave: (slot: number) => Promise<boolean>;
  importSave: () => Promise<string | null>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export {};
