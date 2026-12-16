import { applyImpacts } from "@/engine/core/impactReducer";
import { impacts as I } from "@/engine/core/impacts";
import type { StateImpact } from "@/engine/types";
import { StateCreator } from "zustand";
import { GameStore } from "../gameStore";
import {
  Contract,
  Talent,
  TalentPact,
  TalentCommitment,
  TalentRole,
  RivalStudio,
  CharacterArchetype,
  FilmProject,
  SeriesProject,
  NewsEvent,
} from "@/engine/types";
import {
  type ContractId,
  type StudioId,
  type PactId,
  type NewsId,
} from "@/engine/types/shared.types";
import { buildProjectAndContracts, CreateProjectParams, applyStateImpact } from "../storeUtils";
import { calculateLiveCounterBid } from "@/engine/systems/ai/biddingEngine";
import { RandomGenerator } from "@/engine/utils/rng";
import { TalentAgentInteractionEngine } from "@/engine/systems/talent/talentAgentInteractions";
import { getPlayerId } from "@/engine/utils/ownership";
import { validateTVRecommendationAcceptance } from "@/engine/systems/talent/tvRecommendationAcceptance";
import { TV_FORMATS, TV_FAMILY_TO_PROJECT_GENRE } from "@/engine/data/tvFormats";

export interface TalentSlice {
  signContract: (talentId: string, projectId: string) => void;
  offerFirstLook: (talentId: string, duration: number, fee: number) => boolean;
  removeTalentFromProject: (talentId: string, projectId: string) => void;
  signBreakoutTalent: (talentId: string, premiumFee: number) => void;
  acquireOpportunity: (oppId: string) => void;
  placeBid: (oppId: string, amount: number) => void;
  getTalentFilmography: (talentId: string) => Talent["filmography"];
  getTalentCareerStats: (talentId: string) => {
    careerGross: number;
    highestSalaryMovie?: Talent["highestSalaryMovie"];
    highestSalaryTv?: Talent["highestSalaryTv"];
    starMeter: number;
  } | null;
  calculateStarMeter: (talentId: string) => number;
  /** Accept a TV recommendation — creates a SERIES development project around
   * the talent through the canonical project/casting economics (Phase 10).
   * Returns the validation outcome so the UI can surface honest failures. */
  acceptTVRecommendation: (
    recommendationId: string
  ) => import("@/engine/systems/talent/tvRecommendationAcceptance").TVAcceptanceValidation;
}

export const createTalentSlice: StateCreator<GameStore, [], [], TalentSlice> = (set, get) => ({
  signContract: (talentId, projectId) => {
    set((s) => {
      const state = s.gameState;
      if (!state) return s;

      const talent = state.entities.talents[talentId];
      if (!talent) return s;

      const p = state.entities.projects[projectId];
      if (!p) return s;

      let finalFee = talent.fee;
      if (state.deals?.activeDeals?.some((d) => d.talentId === talentId)) {
        finalFee = talent.fee * 0.5;
      }

      let relationshipBonus: number;
      if (talent.agentId) {
        const relationship = state.talentAgentRelationships?.[`${talentId}-${talent.agentId}`];
        if (relationship) {
          relationshipBonus = TalentAgentInteractionEngine.getLoyaltyBonus(relationship);
          finalFee = finalFee * (1 - relationshipBonus / 100);
        }
      }

      const currentCash = state.finance.cash;
      if (currentCash < finalFee) return s;

      const rng = new RandomGenerator(state.rngState);

      const contract: Contract = {
        id: rng.uuid("CON") as ContractId,
        projectId,
        talentId,
        fee: finalFee,
        ownerId: state.studio.id as StudioId,
        backendPercent: talent.accessLevel === "dynasty" ? 10 : 5,
        creativeControl:
          talent.accessLevel === "dynasty" || talent.prestige > 85 ? true : undefined,
        sequelOption: talent.accessLevel === "dynasty" || talent.prestige > 75 ? true : undefined,
        backendEscalator: talent.accessLevel === "dynasty" ? 5 : undefined,
        role: (talent.role || "actor") as TalentRole,
      };

      const estimatedWeeks = 40;
      const role: string = contract.role || "actor";
      const commitment: TalentCommitment = {
        projectId,
        projectTitle: p.title,
        startWeek: state.week,
        endWeek: state.week + (p.productionWeeks || estimatedWeeks),
        role,
        format: p.format === "film" ? "feature" : p.format === "tv" ? "series" : "unscripted",
      };

      const updatedTalent: Talent = {
        ...talent,
        commitments: [...(talent.commitments || []), commitment],
      };

      const updatedRelationships = { ...state.talentAgentRelationships };
      if (talent.agentId) {
        const relationshipId = `${talentId}-${talent.agentId}`;
        const relationship = updatedRelationships[relationshipId];
        if (relationship) {
          updatedRelationships[relationshipId] = TalentAgentInteractionEngine.updateRelationship(
            relationship,
            true,
            finalFee
          );
        }
      }

      // Single typed write path: the reducer owns contract insertion, both
      // indexes, the talent update, and the cash deduction exactly once.
      const impacts: StateImpact[] = [
        I.fundsDeducted(finalFee),
        I.contractAdded(contract),
        I.talentUpdated(talentId, { commitments: updatedTalent.commitments }),
      ];
      const next = applyImpacts(state, impacts);

      return {
        gameState: {
          ...next,
          talentAgentRelationships: updatedRelationships,
          rngState: rng.getState(),
        },
      };
    });
  },

  offerFirstLook: (talentId, duration, fee) => {
    let success = false;
    const collectedNews: NewsEvent[] = [];
    set((s) => {
      const state = s.gameState;
      if (!state) return s;

      const talent = state.entities.talents[talentId];
      if (!talent) return s;

      const lockFee = fee || talent.fee * 2;
      if (state.finance.cash < lockFee) return s;

      const rng = new RandomGenerator(state.rngState);
      const acceptanceChance = 70;
      const accepted = rng.next() * 100 <= acceptanceChance;

      if (accepted) {
        success = true;
        const deal: TalentPact = {
          id: rng.uuid("PCT") as PactId,
          talentId,
          studioId: getPlayerId(state) as StudioId,
          type: "first_look",
          startDate: state.week,
          endDate: state.week + duration,
          weeklyOverhead: Math.floor(lockFee * 0.05),
          exclusivity: true,
          status: "active",
        };
        collectedNews.push({
          id: rng.uuid("NWS") as NewsId,
          week: state.week,
          type: "STUDIO_EVENT" as const,
          headline: `${talent.name} signs first-look pact with ${state.studio.name}.`,
          description: `${talent.name} has signed an exclusive first-look deal.`,
          talentId,
        });

        // Single typed write path: pact addition and the lock-fee deduction
        // reduce through shared handlers.
        const impacts: StateImpact[] = [I.fundsDeducted(lockFee), I.dealAdded(deal)];
        return {
          gameState: {
            ...applyImpacts(state, impacts),
            rngState: rng.getState(),
          },
        };
      } else {
        collectedNews.push({
          id: rng.uuid("NWS") as NewsId,
          week: state.week,
          type: "STUDIO_EVENT" as const,
          headline: `${talent.name} passes on first-look deal with ${state.studio.name}.`,
          description: `${talent.name} has declined an exclusive first-look pact.`,
          talentId,
        });

        return {
          gameState: {
            ...state,
            rngState: rng.getState(),
          },
        };
      }
    });
    if (collectedNews.length > 0) {
      get().appendNewsEvents(collectedNews);
    }
    return success;
  },

  removeTalentFromProject: (talentId, projectId) => {
    set((s) => {
      const state = s.gameState;
      if (!state) return s;

      const talent = state.entities.talents[talentId];
      if (!talent) return s;

      const project = state.entities.projects[projectId];
      if (!project) return s;

      let penalty = 0;
      if (project.state === "production") {
        penalty = Math.floor(project.budget * 0.2);
      }

      const updatedCommitments = (talent.commitments || []).filter(
        (c) => c.projectId !== projectId
      );

      // Single typed write path: one pair-keyed removal impact deletes the
      // contract entity and keeps both indexes synchronized — no handwritten
      // index maintenance.
      const impacts: StateImpact[] = [
        I.contractRemoved(projectId, talentId),
        I.talentUpdated(talentId, { commitments: updatedCommitments }),
      ];
      if (penalty > 0) {
        impacts.unshift(I.fundsDeducted(penalty));
      }

      return {
        gameState: applyImpacts(state, impacts),
      };
    });
  },

  signBreakoutTalent: (talentId, premiumFee) => {
    const collectedNews: NewsEvent[] = [];
    set((s) => {
      const state = s.gameState;
      if (!state) return s;
      const talent = state.entities.talents[talentId];
      if (!talent) return s;
      if (state.finance.cash < premiumFee) return s;
      const rng = new RandomGenerator(state.rngState);
      const deal: TalentPact = {
        id: rng.uuid("PCT") as PactId,
        talentId,
        studioId: getPlayerId(state) as StudioId,
        type: "first_look",
        startDate: state.week,
        endDate: state.week + 52,
        weeklyOverhead: Math.floor(premiumFee * 0.02),
        exclusivity: true,
        status: "active",
      };
      const newsEntry = {
        id: rng.uuid("NWS"),
        week: state.week,
        type: "STUDIO_EVENT" as const,
        headline: `${state.studio.name} wins bidding war, signs breakout star ${talent.name}.`,
        description: `${talent.name} signed amid heavy rival interest.`,
        talentId,
      };
      collectedNews.push(newsEntry);
      // Single typed write path: pact addition, talent fee update, and the
      // premium deduction all reduce through shared handlers.
      const impacts: StateImpact[] = [
        I.fundsDeducted(premiumFee),
        I.talentUpdated(talentId, { fee: premiumFee }),
        I.dealAdded(deal),
      ];
      return {
        gameState: {
          ...applyImpacts(state, impacts),
          rngState: rng.getState(),
        },
      };
    });
    if (collectedNews.length > 0) {
      get().appendNewsEvents(collectedNews);
    }
  },

  acquireOpportunity: (oppId) => {
    set((s) => {
      const state = s.gameState;
      if (!state) return s;

      const oppIndex = state.market.opportunities.findIndex((o) => o.id === oppId);
      if (oppIndex === -1) return s;

      const opp = state.market.opportunities[oppIndex];
      const rng = new RandomGenerator(state.rngState);
      let currentHighest = 0;
      if (opp.bids) {
        for (const bidId in opp.bids) {
          if (opp.bids[bidId].amount > currentHighest) {
            currentHighest = opp.bids[bidId].amount;
          }
        }
      }
      const isWinner = opp.highestBidderId === "PLAYER";
      const isExpired = state.week >= opp.expirationWeek;

      if (opp.costToAcquire === 0 && (!isWinner || !isExpired)) return s;

      const cost = opp.costToAcquire > 0 ? opp.costToAcquire : currentHighest;

      if (state.finance.cash < cost + 100000) return s;

      const params: CreateProjectParams = {
        title: opp.title,
        format: opp.format,
        genre: opp.genre,
        budgetTier: opp.budgetTier,
        targetAudience: opp.targetAudience,
        flavor: opp.flavor,
        tvFormat: opp.tvFormat,
        unscriptedFormat: opp.unscriptedFormat,
        episodes: opp.episodes,
        releaseModel: opp.releaseModel,
        initialBuzzBonus: opp.qualityBonus,
      };

      const { project, newContracts, talentFees } = buildProjectAndContracts(state, params, rng);

      if (params.format !== "unscripted") {
        const roles: CharacterArchetype[] = [
          "protagonist",
          "antagonist",
          "mentor",
          "love_interest",
        ];
        const activeRoles: CharacterArchetype[] = roles.slice(
          0,
          project.budgetTier === "blockbuster" ? 4 : 3
        );

        if (project.type === "FILM") {
          const film = project as FilmProject;
          film.scriptHeat = 50;
          film.activeRoles = activeRoles;
          film.scriptEvents = [];
        } else if (project.type === "SERIES") {
          const series = project as SeriesProject;
          series.scriptHeat = 50;
          series.activeRoles = activeRoles;
          series.scriptEvents = [];
        }
      }
      const updatedOpportunities = [...state.market.opportunities];
      updatedOpportunities.splice(oppIndex, 1);

      // Single typed write path — cash, project creation, contract insertion
      // with both indexes, and opportunity removal all reduce once.
      const impacts: StateImpact[] = [
        I.fundsDeducted(cost + talentFees),
        I.projectCreated(project),
        ...newContracts.map((contract) => I.contractAdded(contract)),
        I.opportunitiesUpdated(updatedOpportunities),
      ];
      const next = applyImpacts(state, impacts);

      return {
        gameState: {
          ...next,
          rngState: rng.getState(),
        },
      };
    });
  },

  placeBid: (oppId, amount) => {
    set((s) => {
      const state = s.gameState;
      if (!state) return s;

      const oppIndex = state.market.opportunities.findIndex((o) => o.id === oppId);
      if (oppIndex === -1) return s;

      const opp = state.market.opportunities[oppIndex];
      if (state.finance.cash < amount) return s;

      const studioId = state.studio.id as StudioId;
      const updatedBids = { ...opp.bids, [studioId]: { amount, terms: "standard" } };
      const bidHistory = [
        ...(opp.bidHistory || []),
        { rivalId: studioId, amount, week: state.week },
      ];

      let nextState = {
        ...state,
        market: {
          ...state.market,
          opportunities: state.market.opportunities.map((o) =>
            o.id === oppId ? { ...o, bids: updatedBids, highestBidderId: studioId, bidHistory } : o
          ),
        },
      };

      const rng = new RandomGenerator(state.rngState);
      const aggressiveRivals: RivalStudio[] = [];
      for (const rId in state.entities.rivals) {
        const r = state.entities.rivals[rId];
        if (r.cash > amount * 1.5 && r.prestige > 40) {
          aggressiveRivals.push(r);
        }
      }

      if (aggressiveRivals.length > 0) {
        const rivalIdx = Math.floor(rng.next() * aggressiveRivals.length);
        const rival = aggressiveRivals[rivalIdx];
        const counterImpact = calculateLiveCounterBid(opp, amount, rival, rng);

        if (counterImpact) {
          nextState = applyStateImpact(nextState, [counterImpact]);
        }
      }

      nextState.rngState = rng.getState();
      return { gameState: nextState };
    });
  },

  getTalentFilmography: (talentId) => {
    const s = get();
    if (!s.gameState) return [];
    const talent = s.gameState.entities.talents[talentId];
    return talent?.filmography || [];
  },

  getTalentCareerStats: (talentId) => {
    const s = get();
    if (!s.gameState) return null;
    const talent = s.gameState.entities.talents[talentId];
    if (!talent) return null;

    return {
      careerGross: talent.careerGross || 0,
      highestSalaryMovie: talent.highestSalaryMovie,
      highestSalaryTv: talent.highestSalaryTv,
      starMeter: talent.starMeter || 50,
    };
  },

  acceptTVRecommendation: (recommendationId) => {
    const s = get();
    if (!s.gameState) return { ok: false, blocker: "not-found" as const, reason: "No active game" };

    // single validation source — the UI's disabled state reads the same function
    const validation = validateTVRecommendationAcceptance(s.gameState, recommendationId);
    if (!validation.ok) return validation;

    const rec = s.gameState.tvRecommendations.recommendations[recommendationId];
    const talent = s.gameState.entities.talents[rec.talentId];

    set((current) => {
      if (!current.gameState) return current;
      const state = current.gameState;
      const rng = new RandomGenerator(state.rngState);

      // SERIES project draft through the canonical project/casting economics —
      // same constructor the manual project flow uses, with the concrete
      // tvFormat/episodes/releaseModel the recommendation carries.
      const formatData = TV_FORMATS[rec.format];
      const title = rec.suggestedShowTitles[0] ?? `Untitled ${talent.name} Series`;
      const params: CreateProjectParams = {
        title,
        format: "tv",
        genre: TV_FAMILY_TO_PROJECT_GENRE[rec.family] ?? "Drama",
        budgetTier: "low",
        targetAudience: "General Audience",
        flavor: `${talent.name} stars in this ${formatData?.name ?? rec.format} series.`,
        attachedTalentIds: [rec.talentId],
        tvFormat: rec.format,
        episodes: formatData?.defaultEpisodes ?? 8,
        releaseModel: rec.releaseModel,
      };

      const { project, newContracts, talentFees } = buildProjectAndContracts(state, params, rng, {
        [rec.talentId]: validation.role!,
      });

      // All five effects as explicit typed impacts in one atomic batch (item 5):
      // project creation, contract addition, fee deduction, recommendation
      // acceptance, news — with the RNG stream consumed exactly once.
      const newsPayload = {
        headline: `${talent.name} to headline new series "${title}"`,
        description: `${talent.name} signs on as ${validation.role} for the upcoming ${formatData?.name ?? rec.format} series in development.`,
        type: "STUDIO_EVENT" as const,
        talentId: rec.talentId,
        projectId: project.id,
      };
      const impacts: StateImpact[] = [
        I.fundsDeducted(talentFees),
        I.projectCreated(project),
        ...newContracts.map((contract) => I.contractAdded(contract)),
        I.tvRecommendationAccepted(
          recommendationId,
          rec.talentId,
          `${talent.name} attached to new series ${title}`
        ),
        I.newsAdded(newsPayload),
      ];
      const next = applyImpacts(state, impacts);
      return {
        gameState: {
          ...next,
          rngState: rng.getState(),
        },
      };
    });

    // Player-initiated actions append news outside the weekly coordinator
    // harvest for immediate visibility — the established marketingSlice /
    // rivalSlice pattern. Side effects run outside the set() updater because
    // updaters can re-run.
    const acceptedState = get().gameState;
    if (acceptedState) {
      const series = Object.values(acceptedState.entities.projects ?? {}).find(
        (proj) => proj.title === rec.suggestedShowTitles[0]
      );
      get().appendNewsEvents([
        {
          id: `tv-accept-${recommendationId}-${acceptedState.week}`,
          week: acceptedState.week,
          headline: `${talent.name} to headline new series "${rec.suggestedShowTitles[0]}"`,
          description: `${talent.name} signs on as ${validation.role} for the upcoming series in development.`,
          type: "STUDIO_EVENT",
          talentId: rec.talentId,
          projectId: series?.id,
        },
      ]);
    }

    // the pre-acceptance validation IS the success receipt — it carries the
    // honest cost and role the acceptance committed to
    return validation;
  },

  calculateStarMeter: (talentId) => {
    const s = get();
    if (!s.gameState) return 50;
    const talent = s.gameState.entities.talents[talentId];
    if (!talent) return 50;

    const filmography = talent.filmography || [];
    const recentProjects = filmography.slice(0, 3);
    const momentum =
      recentProjects.length > 0
        ? recentProjects.reduce((sum, p) => sum + (p.gross > 50000000 ? 100 : 50), 0) /
          recentProjects.length
        : 50;

    return Math.floor(talent.prestige * 0.4 + talent.draw * 0.4 + momentum * 0.2);
  },
});
