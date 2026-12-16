import { describe, it, expect, vi } from "vitest";
import { createOpfsBackend } from "@/persistence/backends/opfsBackend";

/**
 * OPFS backend request-correlation hardening (Phase 8 successor to the
 * PersistenceService race tests).
 *
 * The backend multiplexes concurrent requests over one worker channel —
 * responses must correlate by requestId regardless of completion order.
 */

class MockWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  posted: unknown[] = [];
  postMessage = vi.fn(
    (data: { type: string; requestId: number; slotId?: number; envelopeJson?: string }) => {
      this.posted.push(data);
      // respond out of order: higher requestIds first — correlation must hold
      setTimeout(
        () => {
          this.onmessage?.({
            data: {
              type: "SUCCESS",
              requestId: data.requestId,
              payload: data.type === "LOAD_GAME" ? `json-for-slot-${data.slotId}` : true,
            },
          });
        },
        data.requestId % 2 === 0 ? 1 : 10
      );
    }
  );
}

describe("OPFS backend request correlation", () => {
  it("correlates concurrent responses by requestId regardless of order", async () => {
    (navigator as any).storage = { getDirectory: vi.fn() };

    const backend = createOpfsBackend(() => new MockWorker() as unknown as Worker);
    expect(backend).not.toBeNull();

    const results = await Promise.all([
      backend!.save(0, "{}"),
      backend!.save(1, "{}"),
      backend!.save(2, "{}"),
    ]);
    expect(results).toEqual([undefined, undefined, undefined]);

    const loads = await Promise.all([backend!.load(0), backend!.load(1)]);
    expect(loads[0]).toBe("json-for-slot-0");
    expect(loads[1]).toBe("json-for-slot-1");
  });

  it("returns null when the worker cannot be constructed — honest unavailability", () => {
    (navigator as any).storage = { getDirectory: vi.fn() };
    expect(
      createOpfsBackend(() => {
        throw new Error("no workers here");
      })
    ).toBeNull();
  });
});
