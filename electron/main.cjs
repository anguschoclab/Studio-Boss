"use strict";

const {
  app,
  BrowserWindow,
  protocol,
  net,
  shell,
  Menu,
  ipcMain,
  dialog,
  Tray,
  session,
} = require("electron");
const path = require("path");
const fs = require("fs").promises;
const { pathToFileURL } = require("url");
const { resolveSafePath } = require("./pathSecurity.cjs");
// Phase 8: Electron main performs TRANSPORT validation only — bounded size,
// strict slot/path handling, JSON parsing, prototype-pollution rejection.
// Semantic validation (schema/version gate) lives exclusively in the
// renderer's canonical saveSchema module for both backends; the duplicated
// weak zod shape validation here was removed rather than allowed to drift.
const TRANSPORT_FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const MAX_SAVE_BYTES = 10 * 1024 * 1024;

function scanForbiddenKeys(value, depth = 0) {
  if (depth > 40 || value === null || typeof value !== "object") return null;
  for (const key of Object.keys(value)) {
    if (TRANSPORT_FORBIDDEN_KEYS.has(key)) return key;
    const found = scanForbiddenKeys(value[key], depth + 1);
    if (found) return found;
  }
  return null;
}

/** Transport-level validation of raw save JSON. Returns {ok} or {error}. */
function transportValidateSaveJson(jsonString) {
  if (typeof jsonString !== "string" || jsonString.length === 0) {
    return { error: "empty or non-string payload" };
  }
  if (jsonString.length > MAX_SAVE_BYTES) {
    return { error: `payload exceeds ${MAX_SAVE_BYTES} bytes` };
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonString);
  } catch {
    return { error: "invalid JSON" };
  }
  const forbidden = scanForbiddenKeys(parsed);
  if (forbidden) {
    return { error: `forbidden key '${forbidden}'` };
  }
  return { ok: true, parsed };
}

function isValidSlot(slot) {
  // Three slots with explicit product semantics (Phase 8 item 4):
  // 0 = autosave, 1-2 = manual. The pre-redesign 0-99 range is closed.
  return slot === 0 || slot === 1 || slot === 2;
}
const { installNavigationGuards } = require("./navigationGuards.cjs");

// In packaged builds dist/ is asar-unpacked (net.fetch(file://) cannot read
// inside asar archives — the network service has no asar support). Resolve
// the unpacked location when present, fall back to the plain path in dev.
const DIST = (() => {
  const plain = path.join(__dirname, "../dist");
  if (__dirname.includes("app.asar")) {
    const unpacked = plain.replace("app.asar", "app.asar.unpacked");
    try {
      require("fs").accessSync(unpacked);
      return unpacked;
    } catch {
      // fall through — dev/unpacked layout
    }
  }
  return plain;
})();
const IS_DEV = process.env.NODE_ENV === "development";

// Initialize electron-store for configuration persistence
// Use a simple JSON-based store instead of electron-store to avoid ESM/CJS issues
const store = {
  get: async (key) => {
    try {
      const userDataPath = app.getPath("userData");
      const configPath = path.join(userDataPath, "config.json");
      try {
        const data = await fs.readFile(configPath, "utf-8");
        const parsed = JSON.parse(data);
        return parsed[key];
      } catch (e) {
        // File doesn't exist or can't be read
        return undefined;
      }
    } catch (e) {
      console.error("Store get error:", e);
      return undefined;
    }
  },
  set: async (key, value) => {
    try {
      const userDataPath = app.getPath("userData");
      const configPath = path.join(userDataPath, "config.json");
      let data = {};
      try {
        const existing = await fs.readFile(configPath, "utf-8");
        data = JSON.parse(existing);
      } catch (e) {
        // File doesn't exist, start with empty object
      }
      data[key] = value;
      await fs.writeFile(configPath, JSON.stringify(data, null, 2));
      return true;
    } catch (e) {
      console.error("Store set error:", e);
      return false;
    }
  },
  delete: async (key) => {
    try {
      const userDataPath = app.getPath("userData");
      const configPath = path.join(userDataPath, "config.json");
      try {
        const data = await fs.readFile(configPath, "utf-8");
        const parsed = JSON.parse(data);
        delete parsed[key];
        await fs.writeFile(configPath, JSON.stringify(parsed, null, 2));
      } catch (e) {
        // File doesn't exist, nothing to delete
      }
      return true;
    } catch (e) {
      console.error("Store delete error:", e);
      return false;
    }
  },
};

// Set up save directory structure
const getSaveDir = async () => {
  const userDataPath = app.getPath("userData");
  const saveDir = path.join(userDataPath, "saves");
  try {
    await fs.mkdir(saveDir, { recursive: true });
  } catch (e) {
    // Directory might already exist, that's fine
  }
  return saveDir;
};

// Register app:// as a privileged scheme BEFORE app is ready.
// This gives it the same capabilities as https:// — history API, fetch, localStorage, etc.
protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: {
      secure: true,
      standard: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

let mainWindow = null;
let tray = null;

async function createWindow() {
  // Load saved window bounds if available
  const savedBounds = await store.get("windowBounds");
  const width = savedBounds?.width || 1440;
  const height = savedBounds?.height || 900;
  let x = savedBounds?.x;
  let y = savedBounds?.y;

  // Validate window bounds are within available screen area
  if (savedBounds) {
    const { screen } = require("electron");
    const displays = screen.getAllDisplays();
    const boundsValid = displays.some((display) => {
      const area = display.workArea;
      return (
        x >= area.x &&
        y >= area.y &&
        x + width <= area.x + area.width &&
        y + height <= area.y + area.height
      );
    });

    if (!boundsValid) {
      console.warn("Saved window bounds are outside available displays, using defaults");
      x = undefined;
      y = undefined;
    }
  }

  mainWindow = new BrowserWindow({
    width,
    height,
    x,
    y,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: "#0a0e1a",
    // macOS: hide the title bar but keep the traffic lights
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 16, y: 16 },
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Allow localStorage / IndexedDB to persist between launches
      partition: "persist:studio-boss",
    },
    // Don't show until the page has painted to avoid a white flash
    show: false,
  });

  // Show once first paint is done
  mainWindow.once("ready-to-show", () => {
    mainWindow.show();
  });

  if (IS_DEV) {
    // In dev mode load the Vite dev server. The vite config binds
    // 127.0.0.1:8081 with strictPort — a port collision fails the dev server
    // loudly rather than silently serving another process's app, and the
    // electron:dev script gates launch on wait-on tcp:127.0.0.1:8081.
    mainWindow.loadURL("http://127.0.0.1:8081");
    mainWindow.webContents.openDevTools();
  } else {
    // Fixed host form — see the protocol handler for validation.
    mainWindow.loadURL("app://studio-boss/");
  }

  // Create system tray
  await createTray();

  // Debounced window bounds saving
  let boundsTimeout = null;
  const saveBoundsDebounced = () => {
    if (boundsTimeout) clearTimeout(boundsTimeout);
    boundsTimeout = setTimeout(async () => {
      const bounds = mainWindow.getBounds();
      await store.set("windowBounds", bounds);
    }, 500); // 500ms debounce
  };

  // Save window bounds when window is moved or resized
  mainWindow.on("resize", saveBoundsDebounced);
  mainWindow.on("move", saveBoundsDebounced);

  // Clean up timeout on window close
  mainWindow.on("closed", () => {
    if (boundsTimeout) clearTimeout(boundsTimeout);
  });
}

async function createTray() {
  if (tray) return; // Already created

  // Use a proper icon path - check multiple possible locations
  const { nativeImage } = require("electron");
  let iconPath = path.join(__dirname, "../public/pwa-512x512.png");

  // Check if icon exists, if not use a fallback
  try {
    await fs.access(iconPath);
  } catch (e) {
    // Try alternative paths
    const alternativePaths = [
      path.join(__dirname, "../public/favicon.ico"),
      path.join(__dirname, "../public/apple-touch-icon.png"),
      path.join(process.resourcesPath, "icon.png"),
    ];

    for (const altPath of alternativePaths) {
      try {
        await fs.access(altPath);
        iconPath = altPath;
        break;
      } catch (e) {
        // Continue to next path
      }
    }
  }

  // If icon file doesn't exist, create a simple empty icon
  try {
    await fs.access(iconPath);
    tray = new Tray(iconPath);
  } catch (e) {
    console.warn("Tray icon not found, using default icon");
    // Use Electron's default icon or create one
    tray = new Tray(nativeImage.createEmpty());
  }

  const contextMenu = Menu.buildFromTemplate([
    {
      label: "Show Studio Boss",
      click: () => {
        if (mainWindow) {
          if (mainWindow.isMinimized()) {
            mainWindow.restore();
          }
          mainWindow.focus();
        }
      },
    },
    {
      label: "Quit",
      click: () => {
        app.quit();
      },
    },
  ]);

  tray.setToolTip("Studio Boss");
  tray.setContextMenu(contextMenu);

  tray.on("double-click", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });
}

// IPC Handlers

// File system operations
ipcMain.handle("save-game", async (event, slot, envelopeJson) => {
  try {
    if (!isValidSlot(slot)) {
      console.error("Invalid slot number:", slot);
      return false;
    }

    // The renderer sends a pre-validated, pre-serialized envelope — main is
    // transport only. Semantic validation lives in the renderer schema module.
    const check = transportValidateSaveJson(envelopeJson);
    if (!check.ok) {
      console.error("Save transport validation failed:", check.error);
      return false;
    }

    const saveDir = await getSaveDir();
    const savePath = path.join(saveDir, `slot_${slot}.sb`);
    const tmpPath = `${savePath}.tmp`;

    // Atomic write: temp file + rename. A crash mid-write leaves either the
    // old save or the new one, never a truncated hybrid — rename is atomic
    // on all supported platforms within the same directory.
    await fs.writeFile(tmpPath, envelopeJson);
    await fs.rename(tmpPath, savePath);
    return true;
  } catch (error) {
    console.error("Save error:", error);
    return false;
  }
});

ipcMain.handle("load-game", async (event, slot) => {
  try {
    if (!isValidSlot(slot)) {
      console.error("Invalid slot number:", slot);
      return null;
    }

    const saveDir = await getSaveDir();
    const savePath = path.join(saveDir, `slot_${slot}.sb`);
    try {
      const data = await fs.readFile(savePath, "utf-8");
      // Transport check only — the renderer applies the canonical schema.
      // Returning the raw string keeps main free of semantic judgment.
      const check = transportValidateSaveJson(data);
      if (!check.ok) {
        console.error("Load transport validation failed:", check.error);
        return null;
      }
      return data;
    } catch (e) {
      return null;
    }
  } catch (error) {
    console.error("Load error:", error);
    return null;
  }
});

ipcMain.handle("list-saves", async () => {
  try {
    const saveDir = await getSaveDir();
    try {
      const files = await fs.readdir(saveDir);
      return files
        .filter((f) => f.endsWith(".sb"))
        .map((f) => parseInt(f.replace("slot_", "").replace(".sb", ""), 10))
        .filter((n) => Number.isInteger(n));
    } catch (e) {
      return [];
    }
  } catch (error) {
    console.error("List saves error:", error);
    return [];
  }
});

ipcMain.handle("delete-save", async (event, slot) => {
  try {
    if (!isValidSlot(slot)) {
      console.error("Invalid slot number:", slot);
      return false;
    }

    const saveDir = await getSaveDir();
    const savePath = path.join(saveDir, `slot_${slot}.sb`);
    try {
      await fs.unlink(savePath);
    } catch (e) {
      // File doesn't exist, that's fine
    }
    return true;
  } catch (error) {
    console.error("Delete save error:", error);
    return false;
  }
});

ipcMain.handle("export-save", async (event, slot) => {
  try {
    if (!isValidSlot(slot)) {
      console.error("Invalid slot number:", slot);
      return false;
    }

    const saveDir = await getSaveDir();
    const savePath = path.join(saveDir, `slot_${slot}.sb`);
    try {
      await fs.access(savePath);
    } catch (e) {
      return false;
    }

    const { canceled, filePath } = await dialog.showSaveDialog(mainWindow, {
      defaultPath: `studio-boss-save-slot-${slot}.sb`,
      filters: [{ name: "Studio Boss Save", extensions: ["sb"] }],
    });

    if (canceled || !filePath) return false;
    await fs.copyFile(savePath, filePath);
    return true;
  } catch (error) {
    console.error("Export save error:", error);
    return false;
  }
});

ipcMain.handle("import-save", async () => {
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog(mainWindow, {
      filters: [{ name: "Studio Boss Save", extensions: ["sb"] }],
      properties: ["openFile"],
    });

    if (canceled || filePaths.length === 0) return null;

    // Same 10MB cap as save-game
    const stat = await fs.stat(filePaths[0]);
    if (stat.size > 10 * 1024 * 1024) {
      console.error("Import file too large:", stat.size);
      return null;
    }

    const data = await fs.readFile(filePaths[0], "utf-8");
    const check = transportValidateSaveJson(data);
    if (!check.ok) {
      console.error("Import transport validation failed:", check.error);
      return null;
    }
    return data;
  } catch (error) {
    console.error("Import save error:", error);
    return null;
  }
});

// IPC surface audit (Phase 9 item 5): store/notification/window/badge/app-info
// bridges removed — zero renderer consumers, and dead privileged surfaces are
// pure attack surface. What remains is exactly the persistence contract.


app.whenReady().then(async () => {
  try {
    // Explicitly deny unhandled permission requests by default — this app
    // uses no web permissions (camera, mic, geolocation, ...).
    const permissionHandler = (webContents, permission, callback) => {
      callback(false);
    };

    session.defaultSession.setPermissionRequestHandler(permissionHandler);
    session.defaultSession.setPermissionCheckHandler(() => false);

    // Also apply to our custom partition (the main window's session)
    const customSession = session.fromPartition("persist:studio-boss");
    if (customSession) {
      customSession.setPermissionRequestHandler(permissionHandler);
      customSession.setPermissionCheckHandler(() => false);
    }

    // Note: no custom protocol client is registered — deep links would need
    // second-instance/open-url handlers, which don't exist.

    // Handle app:// requests by serving files from dist/.
    // Contract (Phase 9 item 2): the fixed host is exactly "studio-boss";
    // anything else is rejected, never silently rewritten. The pathname is
    // normalized (dot-segments collapsed, leading slash stripped) BEFORE
    // resolution so traversal attempts can't survive URL parsing quirks.
    //
    // CRITICAL SESSION SEMANTICS: protocol.handle() registers on the DEFAULT
    // session only. The main window uses the persist:studio-boss partition,
    // so its app:// requests never reach a default-session handler — the
    // handler must be installed on every session that serves the app.
    const appProtocolHandler = (request) => {
      let url;
      try {
        url = new URL(request.url);
      } catch {
        return new Response("malformed app URL", { status: 400 });
      }
      if (url.host !== "studio-boss") {
        return new Response("unknown app host", { status: 404 });
      }

      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        return new Response("bad encoding", { status: 400 });
      }

      // Normalize: strip leading slash, collapse dot-segments. An empty or
      // root path means the app shell.
      if (pathname.startsWith("/")) pathname = pathname.slice(1);
      const segments = [];
      for (const seg of pathname.split("/")) {
        if (seg === "" || seg === ".") continue;
        if (seg === "..") {
          // traversal attempt — reject rather than clamp silently
          return new Response("path traversal rejected", { status: 400 });
        }
        segments.push(seg);
      }
      const normalized = segments.join("/") || "index.html";

      // SPA fallback contract: extensionless paths are client routes and
      // serve the shell unconditionally — crucially BEFORE existence checks,
      // since the route path itself never exists as a file. Asset-looking
      // paths must resolve to real files; a missing asset is an honest 404,
      // never silently HTML.
      const looksLikeAsset = /\.[a-z0-9]+$/i.test(normalized);
      if (!looksLikeAsset && normalized !== "index.html") {
        return net.fetch(pathToFileURL(path.join(DIST, "index.html")).toString());
      }

      const safePath = resolveSafePath(DIST, normalized);
      if (!safePath) {
        return new Response("not found", { status: 404 });
      }
      return net.fetch(pathToFileURL(safePath).toString());
    };
    protocol.handle("app", appProtocolHandler);
    if (customSession) {
      customSession.protocol.handle("app", appProtocolHandler);
    }

    // Minimal Mac menu (keeps Cmd+Q, Cmd+W, Cmd+R working)
    const menu = Menu.buildFromTemplate([
      {
        label: app.name,
        submenu: [
          { role: "about" },
          { type: "separator" },
          { role: "hide" },
          { role: "hideOthers" },
          { type: "separator" },
          { role: "quit" },
        ],
      },
      {
        label: "Edit",
        submenu: [
          { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
      {
        label: "View",
        submenu: [
          { role: "reload" },
          { role: "forceReload" },
          ...(IS_DEV ? [{ role: "toggleDevTools" }] : []),
          { type: "separator" },
          { role: "resetZoom" },
          { role: "zoomIn" },
          { role: "zoomOut" },
          { type: "separator" },
          { role: "togglefullscreen" },
        ],
      },
      {
        label: "Window",
        submenu: [{ role: "minimize" }, { role: "zoom" }, { type: "separator" }, { role: "front" }],
      },
    ]);
    Menu.setApplicationMenu(menu);

    await createWindow();

    // macOS: re-create window when clicking the dock icon if no windows are open
    app.on("activate", async () => {
      if (BrowserWindow.getAllWindows().length === 0) await createWindow();
    });
  } catch (error) {
    console.error("Failed to initialize app:", error);
    app.quit();
  }
});

app.on("web-contents-created", (event, contents) => {
  // Navigation restrictions must apply to EVERY webContents — binding them to
  // mainWindow.webContents alone lets newly created contents bypass them.
  installNavigationGuards(contents, {
    isDev: IS_DEV,
    openExternal: (url) => shell.openExternal(url),
  });

  contents.on("will-attach-webview", (event, webPreferences, params) => {
    // Delete preload scripts if any
    delete webPreferences.preload;
    // Disable node integration
    webPreferences.nodeIntegration = false;
    event.preventDefault(); // Default to preventing webview creation completely
  });
});

// Quit when all windows are closed (except on macOS)
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

// Clean up tray icon before quit
app.on("before-quit", () => {
  if (tray) {
    tray.destroy();
    tray = null;
  }
});
