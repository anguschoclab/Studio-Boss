"use strict";

const { contextBridge, ipcRenderer } = require("electron");

// The renderer's entire view of Electron — deliberately minimal.
// Surface audit (Phase 9 item 5): store/notification/window-controls/badge/
// app-info bridges were removed because they had zero renderer consumers and
// dead privileged surfaces are pure attack surface. What remains is exactly
// the persistence contract plus export/import dialogs.
contextBridge.exposeInMainWorld("electronAPI", {
  // Versioned API contract (Phase 8 item 4 / Phase 9 item 4): the renderer
  // probes this before selecting the Electron persistence backend. Version 2
  // is the transport-only contract — save/load carry pre-validated serialized
  // envelope JSON strings; semantic validation never crosses the bridge.
  apiVersion: 2,

  // Persistence — transport-only: serialized envelope JSON strings cross the
  // bridge in both directions, never raw game state.
  saveGame: (slot, envelopeJson) => ipcRenderer.invoke("save-game", slot, envelopeJson),
  loadGame: (slot) => ipcRenderer.invoke("load-game", slot),
  listSaves: () => ipcRenderer.invoke("list-saves"),
  deleteSave: (slot) => ipcRenderer.invoke("delete-save", slot),

  // Explicit user-driven export/import through native file dialogs.
  exportSave: (slot) => ipcRenderer.invoke("export-save", slot),
  importSave: () => ipcRenderer.invoke("import-save"),
});
