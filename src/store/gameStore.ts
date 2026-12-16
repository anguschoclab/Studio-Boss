import { create } from "zustand";
import { GameState, WeekSummary, ArchetypeKey } from "@/engine/types";
import { initializeGame } from "@/engine/core/gameInit";
import { advanceWeek, resetAdvanceWeekCache } from "@/engine/core/weekAdvance";
import { applyImpacts } from "@/engine/core/impactReducer";
import {
  saveGame,
  saveGameManual,
  loadGame,
  getSaveSlots,
  SaveSlotInfo,
} from "@/persistence/saveLoad";
import { mapImpactsToModalEntries, rehydrateDecisionEntries } from "@/store/decisionEventAdapter";
import { toast } from "sonner";
import { useUIStore, registerDecisionResolutionListener } from "./uiStore";
import { useSettingsStore } from "./settingsStore";

import { createProjectSlice, ProjectSlice } from "./slices/projectSlice";
import { createFinanceSlice, FinanceSlice } from "./slices/financeSlice";
import { createTalentSlice, TalentSlice } from "./slices/talentSlice";
import { createRivalSlice, RivalSlice } from "./slices/rivalSlice";
import { createNewsSlice, NewsSlice } from "./slices/newsSlice";
import { createSnapshotSlice, SnapshotSlice } from "./slices/snapshotSlice";
import { createLoanSlice, LoanSlice } from "./slices/loanSlice";
import { createBookmarkSlice, BookmarkSlice } from "./slices/bookmarkSlice";
import { createDistressSlice, DistressSlice } from "./slices/distressSlice";
import { createMarketingSlice, MarketingSlice } from "./slices/marketingSlice";
import { createProjectEventsSlice, ProjectEventsSlice } from "./slices/projectEventsSlice";

/**
 * The main game store interface, combining multiple slices for state management.
 * Manages the top-level game state, week advancement, and persistence.
 */
export interface GameStore
  extends
    ProjectSlice,
    FinanceSlice,
    TalentSlice,
    RivalSlice,
    NewsSlice,
    SnapshotSlice,
    LoanSlice,
    BookmarkSlice,
    DistressSlice,
    MarketingSlice,
    ProjectEventsSlice {
  /** The current game state object. Null if no game is in progress. */
  gameState: GameState | null;
  /** Initializes a new game with the given studio name and archetype. */
  newGame: (studioName: string, archetype: ArchetypeKey) => Promise<void>;
  /** Advances the game world by one week, resolving all systems and projects. */
  doAdvanceWeek: () => WeekSummary;
  /** Saves the current game state to a specific slot. */
  saveToSlot: (slot: number) => Promise<void>;
  /** Loads the game state from a specific slot. */
  loadFromSlot: (slot: number) => Promise<boolean>;
  /** Retrieves metadata for all available save slots. */
  getSaveSlots: () => Promise<SaveSlotInfo[]>;
  /** Clears the current game state from the store. */
  clearGame: () => void;
  /** Developer utility to automatically initialize a game for testing. */
  devAutoInit: (archetype?: ArchetypeKey) => void;
  /** True while autosave writes are failing — honest persistent degraded
   * indicator; cleared by the next successful write (Phase 8 item 8). */
  autosaveDegraded: boolean;
}

// The Tech Supervisor: Background autosave — coalesced to the latest queued state.
// Consecutive queued autosaves all target slot 0, so only the newest matters.
// `autosaveEpoch` identifies the active game session; bumping it on
// newGame/loadFromSlot/clearGame invalidates every queued write so a stale
// autosave can never overwrite a freshly started or loaded game.
let autosaveEpoch = 0;
let pendingAutosave: { state: GameState; epoch: number } | null = null;
let isSaving = false;
let saveRun: Promise<void> = Promise.resolve();
// Honest autosave-failure surfacing (Phase 8 item 8): failures are reported
// to the player ONCE per game session — not silently swallowed, and not one
// toast per week. The flag lives on the store so UI can render a persistent
// degraded indicator; a successful write clears it.
let autosaveFailureReported = false;
const processSaveQueue = () => {
  if (isSaving) return;
  isSaving = true;
  saveRun = (async () => {
    try {
      while (pendingAutosave) {
        const { state: stateToSave, epoch } = pendingAutosave;
        pendingAutosave = null;
        if (epoch !== autosaveEpoch) continue; // superseded — drop stale save
        try {
          const result = await saveGame(0, stateToSave);
          if (!result.ok) {
            console.error("[GameStore] Background autosave failed:", result.error ?? result.reason);
            useGameStore.setState({ autosaveDegraded: true });
            if (!autosaveFailureReported) {
              autosaveFailureReported = true;
              toast.error(
                result.reason === "unavailable"
                  ? "Autosave unavailable in this environment — progress is not being persisted. Use export if you need a backup."
                  : "Autosave is failing — your progress may not be persisted.",
                { duration: 8000 }
              );
            }
          } else if (useGameStore.getState().autosaveDegraded) {
            useGameStore.setState({ autosaveDegraded: false });
          }
        } catch (err) {
          console.error("[GameStore] Background autosave failed:", err);
          useGameStore.setState({ autosaveDegraded: true });
        }
      }
    } finally {
      isSaving = false;
    }
  })();
};
const invalidateAutosaves = () => {
  autosaveEpoch++;
  pendingAutosave = null;
  autosaveFailureReported = false;
};
const queueAutosave = (stateToSave: GameState) => {
  pendingAutosave = { state: stateToSave, epoch: autosaveEpoch };
  processSaveQueue();
};

export const useGameStore = create<GameStore>((set, get, ...args) => ({
  gameState: null,
  autosaveDegraded: false,

  ...createProjectSlice(set, get, ...args),
  ...createFinanceSlice(set, get, ...args),
  ...createTalentSlice(set, get, ...args),
  ...createRivalSlice(set, get, ...args),
  ...createNewsSlice(set, get, ...args),
  ...createSnapshotSlice(set, get, ...args),
  ...createLoanSlice(set, get, ...args),
  ...createBookmarkSlice(set, get, ...args),
  ...createDistressSlice(set, get, ...args),
  ...createMarketingSlice(set, get, ...args),
  ...createProjectEventsSlice(set, get, ...args),

  newGame: async (studioName, archetype) => {
    invalidateAutosaves();
    resetAdvanceWeekCache();
    await saveRun; // let any in-flight stale write settle before overwriting slot 0
    const gameState = initializeGame(studioName, archetype, Date.now()); // Added seed
    await saveGame(0, gameState);
    useUIStore.getState().resetModals();
    set({ gameState, snapshots: [] });
  },

  doAdvanceWeek: () => {
    // Simulation runs OUTSIDE the Zustand updater — set() updaters must be pure
    // (they can be re-invoked) and advanceWeek performs heavy sim work plus
    // queued side effects.
    const current = get().gameState;
    if (!current) throw new Error("No game in progress");
    const result = advanceWeek(current);
    const summary = result.summary;
    const nextState = result.newState;
    const weekImpacts = result.impacts;

    if (nextState === current) throw new Error("Failed to advance week");

    set({ gameState: nextState });

    // The Tech Supervisor: Queue the save in the decoupled while-loop worker
    // (unless autosave is disabled via settings — Plan 4).
    if (useSettingsStore.getState().autosaveFrequency !== "off") {
      queueAutosave(nextState);
    }

    // --- Modal Queue Integration ---
    // ONE adapter maps typed domain decision events to modal entries; the UI
    // store dedupes canonical decisions by id, so re-emitted decisions never
    // pile up and rehydrated ones never duplicate.
    const ui = useUIStore.getState();
    for (const entry of mapImpactsToModalEntries(weekImpacts, summary)) {
      ui.enqueueModal(entry.type as never, entry.payload as never, entry.decisionId);
    }

    // Yearly Snapshot (Sprint G)
    const weekSummary = summary as WeekSummary | null;
    if (weekSummary && weekSummary.fromWeek % 52 === 0 && weekSummary.fromWeek > 0) {
      get().captureSnapshot();
    }

    return summary;
  },

  saveToSlot: async (slot) => {
    const state = get().gameState;
    if (!state) return;
    const result = await saveGameManual(slot, state);
    if (!result.ok) {
      toast.error(
        result.reason === "wrong-slot"
          ? "That slot is reserved for autosave — choose slot 1 or 2."
          : result.reason === "unavailable"
            ? "Save unavailable: persistence is not supported in this environment."
            : "Save failed — your progress may not be persisted."
      );
    }
  },

  loadFromSlot: async (slot) => {
    invalidateAutosaves();
    resetAdvanceWeekCache();
    await saveRun;
    const state = await loadGame(slot);
    if (state) {
      const ui = useUIStore.getState();
      ui.resetModals();
      set({ gameState: state, snapshots: [] });
      // Rehydrate blocking decisions from canonical state — the modal queue
      // itself is ephemeral, but the decisions never are.
      for (const entry of rehydrateDecisionEntries(state.pendingDecisions ?? [])) {
        ui.enqueueModal(entry.type as never, entry.payload as never, entry.decisionId);
      }
      return true;
    }
    return false;
  },

  getSaveSlots: async () => await getSaveSlots(),

  clearGame: () => {
    invalidateAutosaves();
    resetAdvanceWeekCache();
    useUIStore.getState().resetModals();
    set((state) => {
      if (state.gameState === null) return state;
      return { gameState: null, snapshots: [] };
    });
  },

  devAutoInit: (archetype = "major") => {
    invalidateAutosaves();
    resetAdvanceWeekCache();
    useUIStore.getState().resetModals();
    const gameState = initializeGame("Alpha Studios", archetype);
    set({ gameState, snapshots: [] });
  },
}));

// Canonical decision cleanup is keyed to decision-modal closure. The engine
// re-emits still-open decisions idempotently each tick (stable ids), so
// deferred decisions re-surface while resolved/dismissed ones never return.
registerDecisionResolutionListener((decisionId) => {
  const state = useGameStore.getState().gameState;
  if (!state) return;
  if (!(state.pendingDecisions ?? []).some((d) => d.id === decisionId)) return;
  useGameStore.setState({
    gameState: applyImpacts(state, [
      { type: "DECISION_RESOLVED", payload: { decisionId } } as never,
    ]),
  });
});
