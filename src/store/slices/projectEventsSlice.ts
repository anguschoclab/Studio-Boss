import { StateCreator } from "zustand";
import { GameStore } from "../gameStore";
import { applyStateImpact } from "../storeUtils";
import { releaseDirectorsCut } from "@/engine/systems/ratings/directorsCuts";
import { requestStudioEdit } from "@/engine/systems/ratings/ratingEditing";
import { hasCreativeControl } from "@/engine/systems/directors";
import { useUIStore } from "@/store/uiStore";
import { enqueueModalImpacts } from "../storeUtils";
import { ContentFlag } from "@/engine/types";
import { RandomGenerator } from "@/engine/utils/rng";
import { getContractsByProjectId } from "@/engine/utils";
import { MarketingCampaign, MarketingAngle } from "@/engine/types";
import { type ProjectId, type StudioId } from "@/engine/types/shared.types";
export interface ProjectEventsSlice {
  lockMarketingCampaign: (
    projectId: ProjectId,
    level: "none" | "basic" | "blockbuster",
    primaryAngle?: MarketingAngle,
    secondaryAngle?: MarketingAngle
  ) => void;
  releaseDirectorsCutAction: (projectId: ProjectId) => void;
  requestStudioEditAction: (projectId: ProjectId, flagToRemove: ContentFlag) => void;
  resolveMerger: (
    accept: boolean,
    attackerId: StudioId,
    targetId: StudioId,
    offerAmount: number
  ) => void;
}

export const createProjectEventsSlice: StateCreator<GameStore, [], [], ProjectEventsSlice> = (
  set,
  _get
) => ({
  releaseDirectorsCutAction: (projectId) => {
    set((s) => {
      const state = s.gameState;
      if (!state) return s;
      const project = state.entities.projects[projectId as ProjectId];
      if (!project) return s;
      const rng = new RandomGenerator(state.rngState ?? state.gameSeed);
      const projectContracts = getContractsByProjectId(
        state.entities.contractsByProjectId,
        state.entities.contracts,
        projectId
      );
      const directorContract = projectContracts.find((c) => c.role === "director");
      const directorId = directorContract?.talentId ?? null;
      const impacts = releaseDirectorsCut(project, directorId, rng);
      const newState = applyStateImpact(state, impacts);
      newState.rngState = rng.getState();
      return { gameState: newState };
    });
  },

  requestStudioEditAction: (projectId, flagToRemove) => {
    set((s) => {
      const state = s.gameState;
      if (!state) return s;
      const project = state.entities.projects[projectId as ProjectId];
      if (!project) return s;
      // Studio edits are a privilege of ownership — never applicable to rival films.
      if (project.ownerId && project.ownerId !== state.studio.id) return s;
      // Ratings are locked once a film is released to the market.
      if (project.state === "released" || project.state === "post_release") return s;

      const rng = new RandomGenerator(state.rngState ?? state.gameSeed);
      const projectContracts = getContractsByProjectId(
        state.entities.contractsByProjectId,
        state.entities.contracts,
        projectId
      );
      const directorContract = projectContracts.find((c) => c.role === "director");
      const directorId = directorContract?.talentId ?? null;
      const director = directorId ? state.entities.talents[directorId] : null;

      const impacts = requestStudioEdit(
        {
          projectId,
          flagToRemove,
          directorId,
          directorHasFinalCut: hasCreativeControl(projectId, state),
          directorArchetype: director?.directorArchetype ?? null,
        },
        project,
        state,
        rng
      );
      if (impacts.length === 0) return s;

      const newState = applyStateImpact(state, impacts);
      newState.rngState = rng.getState();
      // Player-triggered impacts never pass through advanceWeek's modal
      // routing, so surface crisis/buyout modals here.
      enqueueModalImpacts(impacts, useUIStore.getState().enqueueModal as never);
      return { gameState: newState };
    });
  },

  resolveMerger: (accept, attackerId, targetId, offerAmount) => {
    set((s) => {
      const state = s.gameState;
      if (!state) return s;
      if (accept) {
        const newState = applyStateImpact(state, [
          {
            type: "FUNDS_CHANGED",
            payload: { amount: offerAmount },
          },
          {
            type: "INDUSTRY_UPDATE",
            payload: { mergedRivalId: targetId, acquirerId: attackerId },
          },
        ]);
        return { gameState: newState };
      }
      return s;
    });
  },

  lockMarketingCampaign: (projectId, level, primaryAngle, secondaryAngle) => {
    set((s) => {
      const state = s.gameState;
      if (!state) return s;

      const project = state.entities.projects[projectId as ProjectId];
      if (!project) return s;

      let cost = 0;
      let buzzGain = 0;

      if (level === "basic") {
        cost = Math.floor(project.budget * 0.1);
        buzzGain = 15;
      } else if (level === "blockbuster") {
        cost = Math.floor(project.budget * 0.5);
        buzzGain = 40;
      }

      if (state.finance.cash < cost) return s;

      const campaign: MarketingCampaign = {
        primaryAngle: primaryAngle ?? "SELL_THE_STORY",
        secondaryAngle,
        domesticBudget: cost * 0.6,
        foreignBudget: cost * 0.4,
        weeksInMarketing: 1,
      };

      return {
        gameState: applyStateImpact(state, [
          {
            type: "FUNDS_DEDUCTED",
            payload: { amount: cost },
          },
          {
            type: "PROJECT_UPDATED",
            payload: {
              projectId,
              update: {
                marketingLevel: level,
                marketingBudget: cost,
                marketingCampaign: campaign,
                buzz: Math.min(100, project.buzz + buzzGain),
              },
            },
          },
        ]),
      };
    });
  },
});
