import { StateCreator } from "zustand";
import { GameStore } from "../gameStore";
import { RandomGenerator } from "@/engine/utils/rng";
import {
  executeAcquisition,
  executeSabotage,
  executePoach,
  evaluatePlayerAcquisition,
  type AcquisitionPreview,
} from "@/engine/systems/mergers";

export interface RivalSlice {
  previewAcquisition: (targetId: string) => AcquisitionPreview | null;
  acquireRival: (targetId: string) => void;
  corporateSabotage: (targetId: string) => void;
  poachExec: (targetId: string) => void;
}

export const createRivalSlice: StateCreator<GameStore, [], [], RivalSlice> = (set, get) => ({
  previewAcquisition: (targetId) => {
    const state = get().gameState;
    if (!state) return null;
    return evaluatePlayerAcquisition(state, targetId);
  },

  acquireRival: (targetId) => {
    const s = get();
    if (!s.gameState) return;
    const rng = new RandomGenerator(s.gameState.rngState);
    const result = executeAcquisition(s.gameState, targetId, rng);
    set({ gameState: { ...result.state, rngState: rng.getState() } });
    if (result.newsEvents.length > 0) {
      get().appendNewsEvents(result.newsEvents);
    }
  },

  corporateSabotage: (targetId) => {
    set((s) => {
      if (!s.gameState) return s;
      const rng = new RandomGenerator(s.gameState.rngState);
      const next = executeSabotage(s.gameState, targetId, rng);
      return { gameState: { ...next, rngState: rng.getState() } };
    });
  },

  poachExec: (targetId) => {
    const s = get();
    if (!s.gameState) return;
    const rng = new RandomGenerator(s.gameState.rngState);
    const result = executePoach(s.gameState, targetId, rng);
    set({ gameState: { ...result.state, rngState: rng.getState() } });
    if (result.newsEvents.length > 0) {
      get().appendNewsEvents(result.newsEvents);
    }
  },
});
