import type { PersistenceBackend } from "./types";

const REQUEST_TIMEOUT_MS = 15_000;

interface WorkerResponse {
  type: string;
  requestId: number;
  payload?: unknown;
  message?: string;
}

/**
 * OPFS worker persistence backend (Phase 8 item 3).
 *
 * Transport-only worker protocol: the worker serializes/writes and reads raw
 * envelope JSON strings; semantic validation lives in the shared facade.
 *
 * Crash-safety honesty (Phase 8 item 5): OPFS sync-access-handle writes are
 * NOT atomic — a crash mid-write can leave a truncated file. What is true:
 * writes are fully serialized per slot through the single-threaded worker,
 * and a truncated/corrupt payload is detected by the facade's validation on
 * next load and surfaced honestly rather than silently accepted. No stronger
 * claim is made.
 */
type WorkerFactory = (url: URL, opts: WorkerOptions) => Worker;

/** Test seam — the worker constructor is injectable because jsdom's Worker
 * global is non-configurable and cannot be stubbed. */
export function createOpfsBackend(workerFactory?: WorkerFactory): PersistenceBackend | null {
  if (typeof window === "undefined" || !("Worker" in window)) return null;
  if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) return null;

  let worker: Worker;
  try {
    const factory = workerFactory ?? ((url, opts) => new Worker(url, opts));
    worker = factory(new URL("./saveWorker.ts", import.meta.url), { type: "module" });
  } catch {
    return null;
  }

  let requestCounter = 0;
  const pending = new Map<
    number,
    {
      resolve: (data: unknown) => void;
      reject: (err: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();

  worker.onmessage = (e: MessageEvent<WorkerResponse>) => {
    const { type, requestId, payload, message } = e.data;
    const entry = pending.get(requestId);
    if (!entry) return;
    pending.delete(requestId);
    clearTimeout(entry.timer);
    if (type === "SUCCESS") {
      entry.resolve(payload);
    } else {
      entry.reject(new Error(message ?? "worker error"));
    }
  };

  function request<T>(type: string, args: Record<string, unknown>): Promise<T> {
    const requestId = ++requestCounter;
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(requestId);
        reject(new Error(`[OPFS] ${type} request ${requestId} timed out`));
      }, REQUEST_TIMEOUT_MS);
      pending.set(requestId, {
        resolve: (data) => resolve(data as T),
        reject,
        timer,
      });
      worker.postMessage({ type, requestId, ...args });
    });
  }

  return {
    kind: "opfs",
    durabilityNote:
      "Serialized writes in origin-private storage; not atomic — corruption is detected on load",
    async save(slot, envelopeJson) {
      await request("SAVE_GAME", { slotId: slot, envelopeJson });
    },
    async load(slot) {
      return (await request<string | null>("LOAD_GAME", { slotId: slot })) ?? null;
    },
    async list() {
      return (await request<number[]>("LIST_SAVES", {})) ?? [];
    },
    async delete(slot) {
      await request("DELETE_SAVE", { slotId: slot });
    },
  };
}
