export interface ElectronAPI {
  /** Versioned API contract — renderer probes before backend selection. */
  apiVersion: number;
  // File system operations — transport-only contract: pre-validated
  // serialized envelope JSON strings cross the bridge, never raw state.
  saveGame: (slot: number, envelopeJson: string) => Promise<boolean>;
  loadGame: (slot: number) => Promise<string | null>;
  listSaves: () => Promise<number[]>;
  deleteSave: (slot: number) => Promise<boolean>;
  exportSave: (slot: number) => Promise<boolean>;
  importSave: () => Promise<string | null>;

  // electron-store operations
  store: {
    get: (key: string) => Promise<unknown>;
    set: (key: string, value: unknown) => Promise<boolean>;
    delete: (key: string) => Promise<boolean>;
  };

  // Native notifications
  showNotification: (options: NotificationOptions) => Promise<boolean>;

  // Window controls
  minimizeWindow: () => void;
  maximizeWindow: () => void;
  closeWindow: () => void;

  // App info
  getVersion: () => Promise<string>;
  getPlatform: () => Promise<string>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}

export {};
