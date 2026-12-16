/**
 * Electron DEV-MODE smoke test (Phase 9 item 8, first half).
 *
 * Launches the node_modules Electron binary in development mode against the
 * running vite dev server (must already be up on 127.0.0.1:8081 — the
 * strict-port contract) and verifies:
 *   1. window boots and loads the dev server
 *   2. no console errors during boot
 *   3. save/load roundtrip through the real IPC contract
 *   4. external navigation denied (dev-mode guards still block non-localhost)
 *
 * Same raw-CDP harness as the packaged smoke — see that file for the why.
 */
import { spawn } from "child_process";
import path from "path";
import fs from "fs";
import os from "os";
import http from "http";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, "..");

const electronBin = path.join(
  root,
  "node_modules",
  "electron",
  "dist",
  "Electron.app",
  "Contents",
  "MacOS",
  "Electron"
);
if (!fs.existsSync(electronBin)) {
  console.error("SMOKE FAIL: electron binary not found at", electronBin);
  process.exit(1);
}

// dev server must already be up — strict-port contract
const viteUp = await new Promise((resolve) => {
  http
    .get("http://127.0.0.1:8081/", (res) => resolve(res.statusCode === 200))
    .on("error", () => resolve(false));
});
if (!viteUp) {
  console.error("SMOKE FAIL: vite dev server not running on 127.0.0.1:8081 — start it first");
  process.exit(1);
}

const PORT = 9444;
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-boss-devsmoke-"));
const cleanEnv = { ...process.env, NODE_ENV: "development" };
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
    if (result.exceptionDetails)
      throw new Error(
        "evaluate exception: " + JSON.stringify(result.exceptionDetails).slice(0, 200)
      );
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

console.log("launching dev-mode electron...");
const child = spawn(
  electronBin,
  [root, `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDataDir}`],
  {
    env: cleanEnv,
    stdio: ["ignore", "pipe", "pipe"],
  }
);
const stderrChunks = [];
child.stderr.on("data", (d) => stderrChunks.push(d.toString()));

let cdp = null;
try {
  let target = null;
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    try {
      const list = await getJson(`http://127.0.0.1:${PORT}/json/list`);
      const page = list.find((t) => t.type === "page" && t.url.startsWith("http://127.0.0.1:8081"));
      if (page) {
        target = page;
        break;
      }
    } catch {}
    await sleep(500);
  }
  if (!target) throw new Error("no dev-server page target appeared within 45s");

  cdp = new Cdp(target.webSocketDebuggerUrl);
  await cdp.ready;
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");
  await sleep(4500);

  const title = await cdp.evaluate(`document.querySelector("h1")?.textContent ?? null`);
  check(
    "dev shell renders (title h1)",
    typeof title === "string" && title.includes("STUDIO"),
    String(title).slice(0, 40)
  );

  const events = cdp.drainEvents();
  const exceptions = events
    .filter((e) => e.method === "Runtime.exceptionThrown")
    .map((e) => e.params.exceptionDetails.text);
  const logErrors = events
    .filter((e) => e.method === "Log.entryAdded" && e.params.entry.level === "error")
    .map((e) => e.params.entry.text)
    .filter(
      (t) =>
        !t.includes("gpu") &&
        !t.includes("GPU") &&
        !t.includes("Network service") &&
        !t.includes("vite") &&
        !t.includes("hmr") &&
        !t.includes("HMR")
    );
  check(
    "no console errors on dev boot",
    logErrors.length === 0 && exceptions.length === 0,
    [...logErrors, ...exceptions].slice(0, 2).join(" | ").slice(0, 140)
  );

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
    "save/load IPC roundtrip in dev",
    persistenceProbe?.roundtrip === true,
    persistenceProbe?.error ?? "ok"
  );

  await cdp.evaluate(`window.location.href = "https://example.com"`).catch(() => {});
  await sleep(1500);
  const afterNav = await cdp.evaluate("window.location.href");
  check(
    "external navigation denied in dev",
    String(afterNav).includes("127.0.0.1") || String(afterNav).startsWith("chrome-error"),
    String(afterNav).slice(0, 50)
  );

  const failed = results.filter((r) => !r.ok);
  console.log(
    `\nDEV SMOKE ${failed.length === 0 ? "PASS" : "FAIL"} — ${results.length - failed.length}/${results.length} checks green`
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
