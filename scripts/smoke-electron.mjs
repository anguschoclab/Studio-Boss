/**
 * Electron packaged-app smoke test (Phase 9 item 8).
 *
 * Harness: launches the unsigned electron-builder --dir binary directly with
 * --remote-debugging-port and speaks raw CDP over the page target's websocket
 * (playwright's electron launcher and connectOverCDP both fail to handshake
 * with this Electron 45 / macOS arm64 stack — raw CDP is the honest minimal
 * mechanism and has no framework dependency).
 *
 * Verifies the plan-mandated proof points:
 *   1. real JS/CSS asset loading through the app:// protocol
 *   2. no console errors during boot
 *   3. save/load roundtrip through the real IPC contract
 *   4. strict slot rejection
 *   5. external navigation denial
 *   6. SPA fallback / foreign-host / traversal protocol behavior
 *
 * Distribution signing/notarization is intentionally out of scope — unsigned
 * local packaging evidence only.
 *
 * Usage: node scripts/smoke-electron.mjs
 */
import { spawn } from "child_process";
import path from "path";
import fs from "fs";
import os from "os";
import http from "http";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

function findPackagedExecutable() {
  const releaseDir = path.join(root, "release");
  if (process.platform === "darwin" && fs.existsSync(releaseDir)) {
    for (const dir of fs.readdirSync(releaseDir)) {
      const candidate = path.join(
        releaseDir,
        dir,
        "Studio Boss.app",
        "Contents",
        "MacOS",
        "Studio Boss"
      );
      if (fs.existsSync(candidate)) return candidate;
    }
  }
  return null;
}

const executablePath = process.argv[2] || findPackagedExecutable();
if (!executablePath) {
  console.error("SMOKE FAIL: no packaged executable — run electron-builder --dir first");
  process.exit(1);
}

const PORT = 9333;
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-boss-smoke-"));
const cleanEnv = { ...process.env, NODE_ENV: "production" };
delete cleanEnv.ELECTRON_RUN_AS_NODE;

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function getJson(url) {
  return new Promise((resolve, reject) => {
    http
      .get(url, (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(body));
          } catch (e) {
            reject(e);
          }
        });
      })
      .on("error", reject);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Minimal CDP client over node's built-in WebSocket. */
class Cdp {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
    this.ready = new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    };
  }
  async send(method, params = {}) {
    const id = this.nextId++;
    const promise = new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
    this.ws.send(JSON.stringify({ id, method, params }));
    return promise;
  }
  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(
        "evaluate exception: " + JSON.stringify(result.exceptionDetails).slice(0, 200)
      );
    }
    return result.result.value;
  }
  drainEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }
  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

console.log("launching packaged app...");
const child = spawn(
  executablePath,
  [`--remote-debugging-port=${PORT}`, `--user-data-dir=${userDataDir}`],
  { env: cleanEnv, stdio: ["ignore", "pipe", "pipe"] }
);
const stderrChunks = [];
child.stderr.on("data", (d) => stderrChunks.push(d.toString()));

let cdp = null;
try {
  // wait for the devtools endpoint, then for the app:// page target
  let targets = null;
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    try {
      const list = await getJson(`http://127.0.0.1:${PORT}/json/list`);
      const appPage = list.find((t) => t.type === "page" && t.url.startsWith("app://"));
      if (appPage) {
        targets = appPage;
        break;
      }
      // also accept about:blank pages still navigating — keep waiting for app://
    } catch {}
    await sleep(500);
  }
  if (!targets) throw new Error("no app:// page target appeared within 45s");

  cdp = new Cdp(targets.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send("Runtime.enable");
  await cdp.send("Network.enable");
  await cdp.send("Log.enable");
  await cdp.send("Page.enable");

  // reload so the full asset exchange is captured — attaching post-boot
  // otherwise misses the navigation's responses
  await cdp.send("Page.reload", {});
  await sleep(5000);

  // 1. shell renders — real asset proof
  const title = await cdp.evaluate(`document.querySelector("h1")?.textContent ?? null`);
  check(
    "app shell renders (title h1)",
    typeof title === "string" && title.includes("STUDIO"),
    String(title).slice(0, 40)
  );

  // collect network evidence from events since boot
  const events = cdp.drainEvents();
  const responses = events
    .filter((e) => e.method === "Network.responseReceived")
    .map((e) => e.params.response);
  const appAssetResponses = responses.filter((r) => r.url.startsWith("app://"));
  const okAssets = appAssetResponses.filter((r) => r.status === 200).length;
  const failedAssets = appAssetResponses.filter((r) => r.status >= 400);
  check("app:// assets loaded (>=2)", okAssets >= 2, `${okAssets} assets`);
  check(
    "no failed app:// asset responses",
    failedAssets.length === 0,
    failedAssets
      .map((f) => `${f.status}:${f.url}`)
      .slice(0, 2)
      .join(", ")
  );

  // 2. console errors — from Log domain + Runtime exceptions
  const logErrors = events
    .filter((e) => e.method === "Log.entryAdded" && e.params.entry.level === "error")
    .map((e) => e.params.entry.text)
    .filter((t) => !t.includes("gpu") && !t.includes("GPU") && !t.includes("Network service"));
  const exceptions = events
    .filter((e) => e.method === "Runtime.exceptionThrown")
    .map((e) => e.params.exceptionDetails.text);
  check(
    "no console errors on boot",
    logErrors.length === 0 && exceptions.length === 0,
    [...logErrors, ...exceptions].slice(0, 2).join(" | ").slice(0, 140)
  );

  // 3. persistence roundtrip through the real IPC contract
  const persistenceProbe = await cdp.evaluate(`(async () => {
    if (!window.electronAPI) return { error: "electronAPI missing" };
    if (window.electronAPI.apiVersion !== 2) return { error: "apiVersion " + window.electronAPI.apiVersion };
    const probeJson = JSON.stringify({ format: "probe", data: "roundtrip" });
    const saved = await window.electronAPI.saveGame(1, probeJson);
    if (!saved) return { error: "save rejected" };
    const loaded = await window.electronAPI.loadGame(1);
    await window.electronAPI.deleteSave(1);
    return { roundtrip: loaded === probeJson };
  })()`);
  check(
    "save/load IPC roundtrip",
    persistenceProbe?.roundtrip === true,
    persistenceProbe?.error ?? "ok"
  );

  // 4. strict slots
  const badSlot = await cdp.evaluate(`(async () => {
    try { return await window.electronAPI.saveGame(7, "{}"); } catch { return "threw"; }
  })()`);
  check("invalid slot 7 rejected", badSlot === false || badSlot === "threw", String(badSlot));

  // 5. external navigation denial
  const beforeNav = await cdp.evaluate("window.location.href");
  await cdp.evaluate(`window.location.href = "https://example.com"`).catch(() => {});
  await sleep(1500);
  const afterNav = await cdp.evaluate("window.location.href");
  check(
    "external navigation denied",
    String(afterNav).startsWith("app://"),
    `${String(beforeNav).slice(0, 30)} → ${String(afterNav).slice(0, 40)}`
  );

  // 6. protocol behavior probes
  const protocolProbe = await cdp.evaluate(`(async () => {
    const probe = async (url) => {
      try { const r = await fetch(url); return r.status; } catch { return "error"; }
    };
    return {
      routeFallback: await probe("app://studio-boss/some/deep/route"),
      foreignHost: await probe("app://evil-host/index.html"),
      traversal: await probe("app://studio-boss/..%2F..%2Fetc%2Fpasswd"),
    };
  })()`);
  check(
    "SPA fallback serves shell (200)",
    protocolProbe?.routeFallback === 200,
    JSON.stringify(protocolProbe)
  );
  check(
    "foreign host rejected",
    protocolProbe?.foreignHost === 404 || protocolProbe?.foreignHost === "error",
    String(protocolProbe?.foreignHost)
  );
  check(
    "path traversal rejected",
    protocolProbe?.traversal === 400 || protocolProbe?.traversal === "error",
    String(protocolProbe?.traversal)
  );

  const failed = results.filter((r) => !r.ok);
  console.log(
    `\nSMOKE ${failed.length === 0 ? "PASS" : "FAIL"} — ${results.length - failed.length}/${results.length} checks green`
  );
  process.exitCode = failed.length === 0 ? 0 : 1;
} catch (e) {
  console.error("SMOKE ERROR:", String(e).slice(0, 300));
  console.error("app stderr tail:", stderrChunks.join("").slice(-400));
  process.exitCode = 1;
} finally {
  if (cdp) cdp.close();
  child.kill("SIGTERM");
  setTimeout(() => {
    child.kill("SIGKILL");
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {}
    process.exit(process.exitCode ?? 0);
  }, 2500).unref();
}
