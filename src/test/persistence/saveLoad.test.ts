import { describe, it, expect, beforeEach, vi } from "vitest";
import { saveGame, saveGameManual, loadGame, getSaveSlots } from "../../persistence/saveLoad";
import { initializeGame } from "../../engine/core/gameInit";
import type { GameState } from "../../engine/types";

/**
 * Persistence facade contract tests (Phase 8).
 *
 * The backend interface is mocked at the transport boundary — everything
 * above it (envelope construction, schema validation, slot semantics) is the
 * real production code path shared by both backends.
 */

const store = new Map<number, string>();

vi.mock("../../persistence/backends", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../persistence/backends")>();
  return {
    ...original,
    getPersistenceBackend: () => ({
      kind: "opfs" as const,
      durabilityNote: "test",
      save: vi.fn(async (slot: number, json: string) => {
        store.set(slot, json);
      }),
      load: vi.fn(async (slot: number) => store.get(slot) ?? null),
      list: vi.fn(async () => [...store.keys()]),
      delete: vi.fn(async (slot: number) => {
        store.delete(slot);
      }),
    }),
  };
});

describe("persistence facade via saveLoad", () => {
  beforeEach(() => {
    store.clear();
  });

  it("returns null when loading an empty slot", async () => {
    expect(await loadGame(1)).toBeNull();
  });

  it("round-trips a real game state bit-identically", async () => {
    const state = initializeGame("Save Studio", "major", 42);
    const result = await saveGame(1, state);
    expect(result.ok).toBe(true);

    const loaded = await loadGame(1);
    expect(loaded).toEqual(state);
  });

  it("rejects invalid slot numbers on both write and read", async () => {
    const state = initializeGame("Slot Studio", "major", 42);
    const write = await saveGame(5, state);
    expect(write.ok).toBe(false);
    expect(await loadGame(5)).toBeNull();
    expect(await loadGame(-1)).toBeNull();
    expect(await loadGame(99)).toBeNull();
  });

  it("manual saves refuse the autosave-owned slot 0", async () => {
    const state = initializeGame("Manual Studio", "major", 42);
    const result = await saveGameManual(0, state);
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toBe("wrong-slot");
    // and nothing was written
    expect(await loadGame(0)).toBeNull();
  });

  it("autosave-path writes to slot 0 succeed (ownership is path-based)", async () => {
    const state = initializeGame("Auto Studio", "major", 42);
    const result = await saveGame(0, state);
    expect(result.ok).toBe(true);
    expect(await loadGame(0)).toEqual(state);
  });

  it("rejects saves missing required containers — no silent backfill", async () => {
    const state = initializeGame("Backfill Studio", "indie", 42) as GameState;
    const { simMemory: _dropped, ...incomplete } = state;
    // simulate a hand-written partial payload reaching the load path
    const envelope = {
      format: "studio-boss-save",
      saveVersion: 4,
      savedAt: Date.now(),
      state: incomplete,
    };
    store.set(1, JSON.stringify(envelope));
    // zero-backcompat: rejected, not migrated
    expect(await loadGame(1)).toBeNull();
  });

  it("rejects wrong-version envelopes", async () => {
    const state = initializeGame("Version Studio", "major", 42);
    const envelope = { format: "studio-boss-save", saveVersion: 3, savedAt: Date.now(), state };
    store.set(1, JSON.stringify(envelope));
    expect(await loadGame(1)).toBeNull();
  });

  it("rejects payloads with prototype-pollution keys — never stripped-accepted", async () => {
    const state = initializeGame("Pollution Studio", "major", 42);
    const envelope = { format: "studio-boss-save", saveVersion: 4, savedAt: Date.now(), state };
    const json = JSON.stringify(envelope);
    // inject a pollution key into an entity record
    const poisoned = json.replace('"contracts":{}', '"contracts":{"__proto__":{"polluted":true}}');
    if (poisoned !== json) {
      store.set(1, poisoned);
      expect(await loadGame(1)).toBeNull();
    }
  });

  it("rejects corrupt JSON honestly", async () => {
    store.set(1, "{not valid json");
    expect(await loadGame(1)).toBeNull();
    store.set(1, '{"format":"studio-boss-save","saveVersion":4'); // truncated mid-write
    expect(await loadGame(1)).toBeNull();
  });

  it("slot metadata is honest — occupied/corrupt/preview fields", async () => {
    const state = initializeGame("Meta Studio", "major", 42);
    await saveGame(1, state);
    store.set(2, "{corrupt");

    const slots = await getSaveSlots();
    expect(slots).toHaveLength(3);
    expect(slots[0].occupied).toBe(false);
    expect(slots[0].ownership).toBe("autosave");
    expect(slots[1].occupied).toBe(true);
    expect(slots[1].ownership).toBe("manual");
    expect(slots[1].studioName).toBe("Meta Studio");
    expect(slots[1].week).toBe(1);
    expect(slots[1].corrupt).toBe(false);
    expect(slots[2].occupied).toBe(true);
    expect(slots[2].corrupt).toBe(true);
  });
});
