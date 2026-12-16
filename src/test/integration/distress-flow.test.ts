import { describe, it, expect, beforeEach, vi } from "vitest";
import { useUIStore } from "@/store/uiStore";
import { useGameStore } from "@/store/gameStore";
import { useSettingsStore } from "@/store/settingsStore";
import { advanceWeek } from "@/engine/core/weekAdvance";

// Mock only the heavy engine tick — the modal routing bridge inside
// doAdvanceWeek (decision events -> adapter -> ui.enqueueModal) runs for real.
vi.mock("@/engine/core/weekAdvance", () => ({
  advanceWeek: vi.fn(),
  resetAdvanceWeekCache: vi.fn(),
}));
vi.mock("@/persistence/autosave", () => ({
  queueAutosave: vi.fn(),
  invalidateAutosaves: vi.fn(),
}));

describe("distress flow: modal bridge (real doAdvanceWeek)", () => {
  beforeEach(() => {
    vi.mocked(advanceWeek).mockReturnValue({
      newState: { week: 2, entities: { rivals: {} } } as any,
      summary: { fromWeek: 1, toWeek: 2 } as any,
      impacts: [
        {
          type: "DECISION_CREATED",
          payload: {
            decision: {
              id: "distressed-offer-o1",
              type: "DISTRESSED_ASSET_OFFER",
              payload: { offerId: "o1" },
              createdWeek: 1,
            },
          },
        },
      ],
    } as any);
    useUIStore.setState({ activeModal: null, modalQueue: [] } as any);
    useGameStore.setState({ gameState: { week: 1 } } as any);
    useSettingsStore.setState({ autosaveFrequency: "off" } as any);
  });

  it("a DECISION_CREATED impact enqueues the offer modal with offerId in payload", () => {
    useGameStore.getState().doAdvanceWeek();

    // the SUMMARY entry leads; the decision modal follows in the queue
    const state = useUIStore.getState();
    const offer =
      state.activeModal?.type === "DISTRESSED_ASSET_OFFER"
        ? state.activeModal
        : state.modalQueue.find((m) => m.type === "DISTRESSED_ASSET_OFFER");
    expect(offer).toBeDefined();
    expect((offer!.payload as { offerId: string }).offerId).toBe("o1");
    expect(offer!.decisionId).toBe("distressed-offer-o1");
  });
});
