import { describe, it, expect, beforeEach, vi } from "vitest";
import { saveGame, loadGame, getSaveSlots } from "../../persistence/saveLoad";
import { persistenceService } from "../../persistence/PersistenceService";
import {} from "../../engine/types";
import { initializeGame } from "../../engine/core/gameInit";

// Mock the persistenceService
vi.mock("../../persistence/PersistenceService", () => ({
  persistenceService: {
    save: vi.fn(),
    load: vi.fn(),
    exists: vi.fn(),
  },
}));

describe("saveLoad", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns null when loading an empty slot", async () => {
    vi.mocked(persistenceService.load).mockResolvedValue(null);
    const result = await loadGame(1);
    expect(result).toBeNull();
  });

  it("handles malformed or missing save data from persistence service", async () => {
    vi.mocked(persistenceService.load).mockRejectedValue(new Error("Disk Error"));
    const result = await loadGame(1);
    expect(result).toBeNull();
  });

  it("returns null when the worker payload is structurally unexpected", async () => {
    // Wrong-version saves never reach loadGame — the envelope schema rejects
    // them inside the worker (see saveSchema.canonical.test.ts). What loadGame
    // must survive is a payload that isn't an envelope at all.
    vi.mocked(persistenceService.load).mockResolvedValue({ not: "an envelope" });

    const result = await loadGame(1);

    expect(result).toBeNull();
  });

  it("backfills simMemory when loading a save that lacks it", async () => {
    const state = initializeGame("Backfill Studio", "indie");
    const { simMemory: _dropped, ...withoutSimMemory } = state;
    vi.mocked(persistenceService.load).mockResolvedValue({
      version: 3,
      savedAt: 1713552000000,
      state: withoutSimMemory,
    });

    const result = await loadGame(1);

    expect(result).not.toBeNull();
    expect(result?.simMemory).toBeDefined();
  });

  it("saves and loads game state correctly", async () => {
    const mockState = initializeGame("Save Studio", "major");
    vi.mocked(persistenceService.save).mockResolvedValue(true);
    vi.mocked(persistenceService.load).mockResolvedValue({
      version: 3,
      savedAt: 1713552000000,
      state: mockState,
    });

    await saveGame(0, mockState);
    // Runtime state is passed through untouched — the worker owns enveloping.
    expect(persistenceService.save).toHaveBeenCalledWith(0, mockState);

    const loaded = await loadGame(0);
    expect(loaded).toEqual(mockState);
    expect(loaded?.studio.name).toBe("Save Studio");
  });

  it("retrieves save slots info asynchronously", async () => {
    const mockState = initializeGame("Save Studio", "major");

    // Setup: Slot 1 exists, Slot 0 and 2 do not
    vi.mocked(persistenceService.load).mockImplementation(async (slot) => {
      if (slot === 1) return { version: 3, savedAt: 1713552000000, state: mockState };
      return null;
    });

    const slots = await getSaveSlots();

    expect(slots).toHaveLength(3);
    expect(slots[0].exists).toBe(false);
    expect(slots[1].exists).toBe(true);
    expect(slots[1].studioName).toBe("Save Studio");
    expect(slots[2].exists).toBe(false);
  });

  it("logs errors when save fails", async () => {
    const mockState = initializeGame("Error Studio", "indie");
    vi.mocked(persistenceService.save).mockRejectedValue(new Error("Write failure"));

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const result = await saveGame(5, mockState);

    expect(result.ok).toBe(false);
    expect(consoleSpy).toHaveBeenCalledWith(
      expect.stringContaining("Failed to save game state"),
      expect.any(Error)
    );
    consoleSpy.mockRestore();
  });

  it("reports worker-unavailable without logging an error", async () => {
    const mockState = initializeGame("Workerless Studio", "indie");
    const err = new Error("no worker");
    err.name = "PersistenceUnavailableError";
    vi.mocked(persistenceService.save).mockRejectedValue(err);

    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await saveGame(5, mockState);

    expect(result).toMatchObject({ ok: false, reason: "worker-unavailable" });
    expect(consoleSpy).not.toHaveBeenCalled();
    consoleSpy.mockRestore();
  });

  it("returns ok on successful save", async () => {
    const mockState = initializeGame("Ok Studio", "indie");
    vi.mocked(persistenceService.save).mockResolvedValue(true);
    expect(await saveGame(5, mockState)).toEqual({ ok: true });
  });
});
