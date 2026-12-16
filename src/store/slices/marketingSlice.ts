import { StateCreator } from "zustand";
import { applyImpacts } from "@/engine/core/impactReducer";
import { impacts as I } from "@/engine/core/impacts";
import { GameStore } from "../gameStore";
import { RandomGenerator } from "@/engine/utils/rng";
import { launchAwardsCampaign as launchAwardsCampaignEngine } from "@/engine/systems/awards/AwardsCampaign";

export interface CampaignTier {
  cost: number;
  buzz: number;
  risk: number;
  type: "awards" | "marketing";
}

export const CAMPAIGN_TIERS: Record<string, CampaignTier> = {
  // Awards Campaigns (FYC)
  Grassroots: { cost: 250_000, buzz: 5, risk: 0, type: "awards" },
  Trade: { cost: 1_000_000, buzz: 15, risk: 2, type: "awards" },
  Blitz: { cost: 5_000_000, buzz: 40, risk: 12, type: "awards" },

  // Marketing Campaigns (Revenue/Buzz)
  Standard: { cost: 2_000_000, buzz: 10, risk: 1, type: "marketing" },
  Tentpole: { cost: 10_000_000, buzz: 25, risk: 3, type: "marketing" },
  Saturation: { cost: 50_000_000, buzz: 60, risk: 8, type: "marketing" },
};

export interface MarketingSlice {
  launchAwardsCampaign: (
    projectId: string,
    tierKey: "Grassroots" | "Trade" | "Blitz",
    targetCategories?: string[]
  ) => void;
}

export const createMarketingSlice: StateCreator<GameStore, [], [], MarketingSlice> = (
  set,
  get
) => ({
  launchAwardsCampaign: (projectId, tierKey, targetCategories) => {
    const state = get().gameState;
    if (!state) return;

    const rng = new RandomGenerator(state.rngState);
    const result = launchAwardsCampaignEngine(state, projectId, tierKey, rng, targetCategories);
    if (!result) return;

    // The engine emits typed NEWS_ADDED impacts — harvesting the legacy bag
    // field here silently dropped every campaign-backlash headline.
    const newsEvents: import("@/engine/types").NewsEvent[] = [];
    for (const impact of result.impacts) {
      if (impact.type === "NEWS_ADDED") {
        newsEvents.push(impact.payload as import("@/engine/types").NewsEvent);
      }
    }

    set((s) => {
      if (!s.gameState) return s;

      // Single typed write path — the cost deduction and campaign activation
      // reduce once through shared handlers.
      const impacts: import("@/engine/types").StateImpact[] = [
        I.fundsDeducted(result.cost),
        I.studioUpdated({
          activeCampaigns: {
            ...s.gameState!.studio.activeCampaigns,
            [projectId]: result.campaign,
          },
        }),
      ];
      const next = applyImpacts(s.gameState, impacts);

      return {
        gameState: {
          ...next,
          rngState: result.rngState,
        },
      };
    });

    // Side effects must run outside the set() updater — updaters can re-run.
    if (newsEvents.length > 0) {
      get().appendNewsEvents(newsEvents);
    }
  },
});
