import { describe, it, expect, beforeEach, vi } from "vitest";

/**
 * OPFS worker transport tests (Phase 8).
 *
 * The worker is pure transport: it stores and returns raw envelope JSON
 * strings with no semantic judgment. Validation lives in the facade — these
 * tests pin the transport contract: writes serialize correctly, reads return
 * the raw string verbatim (even content that validation would later reject),
 * slots are strictly validated, list/delete behave honestly.
 */

function createMockFileSystem() {
  const files = new Map<string, string>();
  const makeAccessHandle = (name: string) => ({
    getSize: () => new TextEncoder().encode(files.get(name) ?? "").length,
    read: (dataView: DataView, opts?: { at: number }) => {
      const bytes = new TextEncoder().encode(files.get(name) ?? "");
      const offset = opts?.at ?? 0;
      for (let i = 0; i < bytes.length; i++) dataView.setInt8(offset + i, bytes[i]);
    },
    write: (buffer: Uint8Array, opts?: { at: number }) => {
      files.set(name, new TextDecoder().decode(buffer));
    },
    truncate: vi.fn(),
    flush: vi.fn(),
    close: vi.fn(),
  });
  const root = {
    getFileHandle: vi.fn(async (name: string, opts?: { create?: boolean }) => {
      if (!files.has(name) && !opts?.create) throw new Error("not found");
      return { createSyncAccessHandle: vi.fn(async () => makeAccessHandle(name)) };
    }),
    removeEntry: vi.fn(async (name: string) => {
      if (!files.has(name)) throw new Error("not found");
      files.delete(name);
    }),
    keys: vi.fn(async function* () {
      for (const k of files.keys()) yield k;
    }),
  };
  return { root, files };
}

type WorkerMessage = { type: string; requestId: number; payload?: unknown; message?: string };

async function createWorkerHarness() {
  const fs = createMockFileSystem();
  (navigator as any).storage = { getDirectory: vi.fn(async () => fs.root) };

  const posted: WorkerMessage[] = [];
  const listeners: ((e: MessageEvent) => void)[] = [];
  (globalThis as any).self = {
    postMessage: (msg: WorkerMessage) => posted.push(msg),
    set onmessage(fn) {
      listeners.push(fn);
    },
    get onmessage() {
      return listeners[0];
    },
  };

  vi.resetModules();
  await import("../../persistence/backends/saveWorker");

  const dispatch = async (msg: object) => {
    await listeners[0]!({ data: msg } as MessageEvent);
    return posted[posted.length - 1]!;
  };
  return { dispatch, posted, fs };
}

describe("OPFS saveWorker transport contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("round-trips envelope JSON verbatim — no semantic judgment", async () => {
    const { dispatch } = await createWorkerHarness();
    const json = '{"format":"studio-boss-save","saveVersion":4,"anything":"goes"}';
    const save = await dispatch({ type: "SAVE_GAME", slotId: 1, envelopeJson: json, requestId: 1 });
    expect(save.type).toBe("SUCCESS");

    const load = await dispatch({ type: "LOAD_GAME", slotId: 1, requestId: 2 });
    expect(load.type).toBe("SUCCESS");
    expect(load.payload).toBe(json);
  });

  it("returns null payload for empty slots", async () => {
    const { dispatch } = await createWorkerHarness();
    const load = await dispatch({ type: "LOAD_GAME", slotId: 2, requestId: 1 });
    expect(load.type).toBe("SUCCESS");
    expect(load.payload).toBeNull();
  });

  it("rejects out-of-range slots — strict three-slot contract", async () => {
    const { dispatch } = await createWorkerHarness();
    for (const bad of [3, 5, 99, -1]) {
      const res = await dispatch({
        type: "SAVE_GAME",
        slotId: bad,
        envelopeJson: "{}",
        requestId: bad,
      });
      expect(res.type).toBe("ERROR");
    }
  });

  it("rejects non-string save payloads", async () => {
    const { dispatch } = await createWorkerHarness();
    const res = await dispatch({
      type: "SAVE_GAME",
      slotId: 1,
      envelopeJson: { not: "a string" },
      requestId: 1,
    });
    expect(res.type).toBe("ERROR");
  });

  it("lists only valid slot files", async () => {
    const { dispatch, fs } = await createWorkerHarness();
    fs.files.set("slot_0.sb", "{}");
    fs.files.set("slot_2.sb", "{}");
    fs.files.set("slot_5.sb", "{}"); // out of contract — ignored
    fs.files.set("other.txt", "{}");
    const res = await dispatch({ type: "LIST_SAVES", requestId: 1 });
    expect(res.payload).toEqual([0, 2]);
  });

  it("deletes idempotently", async () => {
    const { dispatch, fs } = await createWorkerHarness();
    fs.files.set("slot_1.sb", "{}");
    const res = await dispatch({ type: "DELETE_SAVE", slotId: 1, requestId: 1 });
    expect(res.type).toBe("SUCCESS");
    expect(fs.files.has("slot_1.sb")).toBe(false);
    // second delete does not error
    const res2 = await dispatch({ type: "DELETE_SAVE", slotId: 1, requestId: 2 });
    expect(res2.type).toBe("SUCCESS");
  });

  it("even validation-rejectable content round-trips — judgment is the facade's", async () => {
    // corruption detection happens at the facade on load; the worker itself
    // must not editorialize, or backend parity becomes impossible to reason
    // about. A truncated payload is stored and returned verbatim.
    const { dispatch } = await createWorkerHarness();
    const truncated = '{"format":"studio-boss-save","saveVersion":4';
    await dispatch({ type: "SAVE_GAME", slotId: 0, envelopeJson: truncated, requestId: 1 });
    const load = await dispatch({ type: "LOAD_GAME", slotId: 0, requestId: 2 });
    expect(load.payload).toBe(truncated);
  });
});
