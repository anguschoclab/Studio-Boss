import { GameState, StateImpact, WeekSummary, GameEvent } from "../types";
import { RandomGenerator, deriveSeed } from "../utils/rng";
import { applyImpacts } from "../core/impactReducer";
import { setDeterministicSeed } from "../utils";
import { impacts as I } from "../core/impacts";
import { defaultSimMemory } from "../core/simMemory";

// System Imports
import { tickProduction } from "../systems/productionEngine";
import { tickScriptDevelopment } from "../systems/production/ScriptDraftingSystem";
import { tickPlatforms } from "../systems/television/platformEngine";
import { tickAIMinds } from "../systems/ai/motivationEngine";
import { tickRivalAwardsCampaigns } from "../systems/ai/RivalAwardsCampaigner";
import { tickAgencies } from "../systems/ai/AgentBrain";
import { tickAuctions } from "../systems/ai/biddingEngine";
import { tickWorldEvents } from "../systems/ai/WorldSimulator";
import { tickTelevision } from "../systems/television/televisionTick";
import { tickFinance } from "../systems/finance/financeTick";
import { advanceTrends } from "../systems/trends";
import { advanceMarketEvents } from "../systems/marketEvents";
import { advanceScandals, generateScandals } from "../systems/scandals";
import { advanceBuyers } from "../systems/buyerMergers";
import { tickBuyerMandates } from "../systems/ai/BuyerBrain";
import { tickTalentMinds } from "../systems/ai/TalentMind";

// New Industry Systems
import { tickVerticalIntegration } from "../systems/industry/VerticalIntegrationProcessor";
import { tickIndustryUpstarts } from "../systems/industry/IndustryUpstarts";
import { tickConsolidation } from "../systems/industry/ConsolidationEngine";
import { tickRivalSpawner, tickHardBankruptcy } from "../systems/industry/RivalSpawner";
import { tickAntitrust } from "../systems/industry/Antitrust";
import { tickDistressCascade, tickDistressedOffers } from "../systems/industry/DistressCascade";
import { tickShingleSystem } from "../systems/deals/ShingleSystem";
import { tickShinglePitchRouter } from "../systems/deals/ShinglePitchRouter";
import { InterestRateSimulator } from "../systems/market/InterestRateSimulator";
import { tickLoans } from "../systems/finance/LoanSystem";
import { tickReleaseStrategy } from "../systems/ReleaseStrategySystem";
import { tickStudioIdentity } from "../systems/StudioIdentitySystem";
import { checkAchievements } from "../systems/AchievementsSystem";

// New Game Systems
import { tickPostProduction } from "../systems/PostProductionSystem";
import { tickMorale } from "../systems/talent/MoraleTick";

// Talent Lifecycle Systems
import { tickRelationshipSystem } from "../systems/talent/RelationshipSystem";
import { tickCliqueSystem } from "../systems/talent/CliqueSystem";
import { tickTalentDiscoverySystem } from "../systems/talent/TalentDiscoverySystem";
import { tickDeathSystem } from "../systems/talent/DeathSystem";
import { tickDynastySystem } from "../systems/talent/DynastySystem";
import { tickOrganicEvents } from "../systems/talent/OrganicEventEnhancer";
import { tickMarketingPromotionSystem } from "../systems/talent/MarketingPromotionSystem";
import { tickBiographyGenerator } from "../systems/talent/BiographyGenerator";
import { tickProductionEnhancementSystem } from "../systems/talent/ProductionEnhancementSystem";
import { tickMarketing } from "../systems/marketing/MarketingSystem";
import { tickTVRecommendationSystem } from "../systems/talent/TVRecommendationSystem";

// Production Support Systems
import { checkAndTriggerCrisis } from "../systems/crises";
import { advanceRivals } from "../systems/rivals";
import { runAwardsCeremony } from "../systems/awards/CeremonyRunner";
import { processRazzies } from "../systems/awards/RazzieProcessor";
import { tickPilots } from "../systems/television/pilotEvaluator";
import { runUpfronts } from "../systems/television/upfrontsEngine";

// AI Competition Systems
import { tickTalentCompetition } from "../systems/ai/bidding/CompetitionModule";
import { runFestivalMarket } from "../systems/festivals/festivalAuctionEngine";
import { WorldAssessment, buildWorldAssessment } from "../systems/ai/WorldAssessment";
import { tickRivalPlans } from "../systems/ai/rival/RivalBrain";
import { tickRivalSlate } from "../systems/ai/rival/RivalSlateExecutor";
import { RivalPlan } from "../systems/ai/rival/plan.types";

// IP Systems
import { tickIPVault } from "../systems/ip/IPVaultManager";
import { advanceIPRights } from "../systems/ipRetention";
import { evaluateFranchiseHubs } from "../systems/ip/franchiseCoordinator";
import { evaluateReleaseProgression } from "../systems/talent/CareerProgression";
import { generateMarketBanScandal } from "../systems/scandals/RatingEventsModule";
import { isPlayerProject } from "../utils/ownership";
import { AnnualScans } from "./filters/AnnualScans";
import { RegulatorSystem } from "../systems/industry/RegulatorSystem";

// Market Systems
import { advanceRumors } from "../systems/rumors";
import { OpportunitySystem } from "../systems/market/OpportunitySystem";

// Scheduling & Festivals
import { SchedulingEngine } from "../systems/schedulingEngine";
import { resolveFestivals } from "../systems/festivals";

// Talent Systems (ported from dead TalentFilter)
import { TalentLifecycleSystem } from "../systems/talent/TalentLifecycleSystem";
import { tickCastingConstraintSystem } from "../systems/talent/CastingConstraintSystem";
import { TalentMoraleSystem } from "../systems/talent/TalentMoraleSystem";
import {
  shouldTalentHireAgent,
  selectAgentForTalent,
  shouldTalentFireAgent,
  createAgentHiringEvent,
  createAgentFiringEvent,
} from "../systems/talent/talentAgentEvents";
import { TalentAgentInteractionEngine } from "../systems/talent/talentAgentInteractions";
import { Agency } from "../types/talent.types";

// Rival Systems
import { RivalRevenueCalculator } from "../systems/rivals/RivalRevenueCalculator";
import { getBudgetInflation } from "../systems/industry/MacroCycle";
import { processPactLifecycle } from "../systems/deals/PactLifecycleSystem";
import { processRetention } from "../systems/lifecycle/RetentionSystem";
import { WEEK_SUMMARIES_RETAINED } from "../systems/lifecycle/retentionPolicy";

/**
 * Studio Boss - Simulation Tick Context
 * Travels through the pipeline to ensure 100% determinism.
 */
export interface TickContext {
  week: number;
  tickCount: number;
  rng: RandomGenerator;
  timestamp: number;
  impacts: StateImpact[];
  events: GameEvent[];
  /** Shared per-tick world facts read by every AI brain. */
  world: WorldAssessment;
  /** Per-rival weekly plans; executors consume these rather than re-deciding. */
  rivalPlans: Record<string, RivalPlan>;
}

/**
 * The "Pipe and Filter" Orchestrator.
 * Deconstructs the monolithic simulation into discrete, testable stages.
 */
export const TICK_PHASE_TIMINGS: Record<string, number> = {};
function timePhase<T>(label: string, fn: () => T): T {
  const t0 = performance.now();
  const out = fn();
  TICK_PHASE_TIMINGS[label] = (TICK_PHASE_TIMINGS[label] ?? 0) + (performance.now() - t0);
  return out;
}

export class WeekCoordinator {
  /**
   * Main entry point for the weekly simulation tick.
   */
  static execute(state: GameState): {
    newState: GameState;
    summary: WeekSummary;
    impacts: StateImpact[];
  } {
    // 1. Preparation Phase (The Valve). The tick stream is domain-separated
    // from world generation and player actions, derived from the canonical
    // week being produced — never ad hoc addition, never a silent fallback.
    const targetWeek = state.week + 1;
    const tickSeed = deriveSeed(state.gameSeed, "week", targetWeek);
    setDeterministicSeed(tickSeed);

    const context: TickContext = {
      week: targetWeek,
      tickCount: (state.tickCount || 0) + 1,
      rng: new RandomGenerator(tickSeed),
      timestamp: 1713552000000 + state.week * 604800000, // Deterministic: 2024-04-20 + weeks
      impacts: [],
      events: [],
      world: buildWorldAssessment(state),
      rivalPlans: {},
    };

    // Rival planning happens once, before any filter runs: the slate executor
    // (production filter) and the auction/awards/talent executors (AI filter)
    // all consume the same plans so a rival's week is coherent.
    context.rivalPlans = timePhase("tickRivalPlans", () => tickRivalPlans(state, context));

    // 2. The Filter Pipeline
    timePhase("runMarketFilter", () => this.runMarketFilter(state, context));
    timePhase("runProductionFilter", () => this.runProductionFilter(state, context));
    timePhase("runTalentFilter", () => this.runTalentFilter(state, context));
    timePhase("runIPFilter", () => this.runIPFilter(state, context));
    timePhase("runAIFilter", () => this.runAIFilter(state, context));
    timePhase("runScandalFilter", () => this.runScandalFilter(state, context));
    timePhase("runFinanceFilter", () => this.runFinanceFilter(state, context));

    // 2.6 Achievements Check
    timePhase("checkAchievements", () => context.impacts.push(...checkAchievements(state)));

    // 3. Consolidation Phase (The Merge)
    let nextState = timePhase("applyImpacts-main", () => applyImpacts(state, context.impacts));

    // 3.5 Check for franchise breakouts on newly released projects
    // ⚡ The Framerate Fanatic: Replaced Object.values().filter() with a direct for...in loop
    // ⚡ The Framerate Fanatic: Batched processing to avoid O(N*M) dictionary cloning
    const newlyReleasedProjects = [];
    for (const id in nextState.entities.projects) {
      const p = nextState.entities.projects[id];
      if (
        p.state === "released" &&
        (p.releaseWeek === context.week || p.releaseWeek === context.week - 1) &&
        !p.franchiseId
      ) {
        newlyReleasedProjects.push(p);
      }
    }

    if (newlyReleasedProjects.length > 0) {
      const franchiseImpacts = evaluateFranchiseHubs(nextState, newlyReleasedProjects, context.rng);
      if (franchiseImpacts.length > 0) {
        nextState = applyImpacts(nextState, franchiseImpacts);
        context.impacts.push(...franchiseImpacts);
      }
    }

    // 3.6 Contract-aware talent career progression for everything released this
    // tick. Scoped to releaseWeek === week so each release progresses exactly once.
    const releasedThisWeek = [];
    for (const id in nextState.entities.projects) {
      const p = nextState.entities.projects[id];
      if (p.state === "released" && p.releaseWeek === context.week) {
        releasedThisWeek.push(p);
      }
    }
    if (releasedThisWeek.length > 0) {
      const progressionImpacts = evaluateReleaseProgression(
        nextState,
        releasedThisWeek,
        context.week
      );
      if (progressionImpacts.length > 0) {
        nextState = applyImpacts(nextState, progressionImpacts);
        context.impacts.push(...progressionImpacts);
      }

      // Market bans are real now that regional penalties apply — a banned
      // player release is a prestige event, reported once per film.
      for (const releasedProject of releasedThisWeek) {
        if (!isPlayerProject(nextState, releasedProject)) continue;
        const bannedMarkets = (releasedProject.regionalRatings ?? [])
          .filter((r) => r.isBanned)
          .map((r) => r.market);
        const banImpacts = generateMarketBanScandal(
          releasedProject,
          bannedMarkets,
          context.week,
          nextState,
          context.rng
        );
        if (banImpacts.length > 0) {
          // NEWS_ADDED rides the impact list into the weekly summary, but
          // PRESTIGE_CHANGED mutates state and must be applied like the
          // franchise/progression impacts above.
          nextState = applyImpacts(nextState, banImpacts);
          context.impacts.push(...banImpacts);
        }
      }
    }

    // 2.7 Player-agency hook (Plan 2): prompt a greenlight decision for any
    // project that has reached the greenlight-ready state. The decision id is
    // stable per project, so re-emission across weeks dedupes canonically
    // instead of piling duplicate modals into the queue.
    for (const id in nextState.entities.projects) {
      const p = nextState.entities.projects[id];
      if (p.state === "needs_greenlight") {
        context.impacts.push(
          I.decisionCreated(
            `greenlight-${p.id}`,
            "GREENLIGHT_DECISION",
            { projectId: p.id },
            context.week,
            60
          )
        );
      }
    }

    // 2.75 Pact lifecycle (Phase 7): exactly-once weekly overhead charging,
    // canonical endDate expiry, and retirement/death termination — the single
    // production pact lifecycle.
    const pactImpacts = processPactLifecycle(nextState);
    if (pactImpacts.length > 0) {
      nextState = applyImpacts(nextState, pactImpacts);
      context.impacts.push(...pactImpacts);
    }

    // 2.8 Retention pass (Phase 7): bounded lifecycle for generated records —
    // expired promotions/recommendations prune and the summary window compacts
    // through typed impacts BEFORE finalization, so canonical state entering
    // the summary is already within retention bounds.
    const retentionImpacts = processRetention(nextState, context.week);
    if (retentionImpacts.length > 0) {
      nextState = applyImpacts(nextState, retentionImpacts);
      context.impacts.push(...retentionImpacts);
    }

    const finalizedState: GameState = {
      ...nextState,
      week: context.week,
      tickCount: context.tickCount,
      eventHistory: [...(state.eventHistory || []), ...context.events].slice(-500),
      simMemory: {
        ...(nextState.simMemory ?? defaultSimMemory()),
        lastProcessedTickCount: state.tickCount || 0,
      },
    };

    const summary = this.buildSummary(state, finalizedState, context);

    const stateWithSummary: GameState = {
      ...finalizedState,
      weekSummaries: [...(finalizedState.weekSummaries || []), summary].slice(
        -WEEK_SUMMARIES_RETAINED
      ),
    };

    return {
      newState: stateWithSummary,
      summary,
      impacts: context.impacts,
    };
  }

  private static runMarketFilter(state: GameState, context: TickContext) {
    context.impacts.push(...timePhase("tickPlatforms", () => tickPlatforms(state, context.rng)));
    context.impacts.push(...InterestRateSimulator.advance(state));
    context.impacts.push(
      ...timePhase("tickWorldEvents", () => tickWorldEvents(state, context.rng))
    );
    context.impacts.push(...advanceTrends(state.market.trends || []));
    context.impacts.push(...advanceMarketEvents(state));
    context.impacts.push(...advanceBuyers(state));
    context.impacts.push(
      ...timePhase("tickBuyerMandates", () => tickBuyerMandates(state, context.rng, context.world))
    );

    // New Industry Filters
    context.impacts.push(
      ...timePhase("tickVerticalIntegration", () => tickVerticalIntegration(state, context.rng))
    );
    context.impacts.push(...tickIndustryUpstarts(state));
    context.impacts.push(...tickConsolidation(state, context.rivalPlans));
    context.impacts.push(...tickRivalSpawner(state));
    context.impacts.push(...tickDistressCascade(state));
    context.impacts.push(...tickDistressedOffers(state));
    context.impacts.push(
      ...timePhase("tickShingleSystem", () => tickShingleSystem(state, context.rng))
    );
    context.impacts.push(
      ...timePhase("tickShinglePitchRouter", () => tickShinglePitchRouter(state, context.rng))
    );
    context.impacts.push(...tickHardBankruptcy(state));
    context.impacts.push(...timePhase("tickAntitrust", () => tickAntitrust(state, context.rng)));
    context.impacts.push(...tickReleaseStrategy(state));
    context.impacts.push(...tickStudioIdentity(state));

    // Opportunity resolution (expired auctions + replenishment)
    context.impacts.push(...OpportunitySystem.tick(state, context.rng));

    // Rumors
    context.impacts.push(...advanceRumors(state, context.week, context.rng));
  }

  private static runProductionFilter(state: GameState, context: TickContext) {
    // 0. Rival production — the single unified slate lifecycle (pitching →
    // buyer → greenlight → production → marketing → release), driven by this
    // week's rival plans. Replaces tickRivalProduction; there is no second
    // headless pipeline.
    context.impacts.push(
      ...timePhase("tickRivalSlate", () => tickRivalSlate(state, context.rng, context.rivalPlans))
    );

    // 0.5 Marketing awareness accrual — runs before core production so released
    // projects carry up-to-date awareness into release simulation. Rival spend
    // is the plan-declared campaign spend (share-of-voice pressure).
    let rivalSpend = 0;
    for (const rid in context.rivalPlans) {
      rivalSpend += context.rivalPlans[rid].rivalSpend;
    }
    context.impacts.push(
      ...timePhase("tickMarketing", () => tickMarketing(state, context.rng, rivalSpend))
    );

    // 0. Production Enhancement (on-set chemistry bonuses) — runs before core production
    context.impacts.push(
      ...timePhase("tickProductionEnhancementSystem", () =>
        tickProductionEnhancementSystem(state, context.rng)
      )
    );

    // 1. Core Production Tick
    context.impacts.push(...timePhase("tickProduction", () => tickProduction(state, context.rng)));
    context.impacts.push(
      ...timePhase("tickPostProduction", () => tickPostProduction(state, context.rng))
    );

    // 1a. Crisis auto-trigger for active production projects
    // ⚡ The Framerate Fanatic: Replaced Object.values() with a direct for...in loop
    for (const id in state.entities.projects) {
      const project = state.entities.projects[id];
      if (project.state === "production") {
        const crisis = checkAndTriggerCrisis(project);
        if (crisis) context.impacts.push(...crisis);
      }
    }

    // 2. Script Evolution Tick (Only for Studio Projects in Development)
    // ⚡ The Framerate Fanatic: Replaced Object.values() with a direct for...in loop
    for (const id in state.entities.projects) {
      const project = state.entities.projects[id];
      if (project.state === "development") {
        context.impacts.push(...tickScriptDevelopment(project, context.rng));
      }
    }

    context.impacts.push(
      ...timePhase("tickTelevision", () => tickTelevision(state, context.rng, context.rivalPlans))
    );

    // 3. Pilot Evaluator
    context.impacts.push(...timePhase("tickPilots", () => tickPilots(state, context.rng)));

    // 4. TV Recommendations
    context.impacts.push(...tickTVRecommendationSystem(state, undefined, context.rng));

    // 5. Upfronts — once per year (every 52 weeks)
    if (context.week % 52 === 0) {
      context.impacts.push(...runUpfronts(state, context.rng));
    }

    // 6. Awards ceremonies — run every week (CeremonyRunner checks internal calendar)
    const awardsYear = Math.floor((context.week - 1) / 52) + 1;
    const awardsImpacts = runAwardsCeremony(state, context.week, awardsYear, context.rng);
    context.impacts.push(...awardsImpacts);

    // 7. Razzies — once per year
    if (context.week % 52 === 2) {
      context.impacts.push(...processRazzies(state, context.week, context.rng));
    }

    // 8. Scheduling conflicts (ported from dead ProductionFilter)
    context.impacts.push(...SchedulingEngine.tick(state, context.rng));

    // 9. Festival resolution (ported from dead IndustryFilter)
    context.impacts.push(...resolveFestivals(state));
  }

  private static runTalentFilter(state: GameState, context: TickContext) {
    // Talent motivation layer — activates the dormant currentMotivation/
    // motivationImpulse fields that willingness/poach systems already read.
    context.impacts.push(
      ...timePhase("tickTalentMinds", () => tickTalentMinds(state, context.rng, context.world))
    );

    // Talent lifecycle systems — all follow (state, rng) → StateImpact[] pattern
    context.impacts.push(
      ...timePhase("tickRelationshipSystem", () => tickRelationshipSystem(state, context.rng))
    );
    context.impacts.push(
      ...timePhase("tickCliqueSystem", () => tickCliqueSystem(state, context.rng))
    );
    context.impacts.push(
      ...timePhase("tickTalentDiscoverySystem", () => tickTalentDiscoverySystem(state, context.rng))
    );
    context.impacts.push(
      ...timePhase("tickDeathSystem", () => tickDeathSystem(state, context.rng))
    );
    context.impacts.push(
      ...timePhase("tickDynastySystem", () => tickDynastySystem(state, context.rng))
    );
    context.impacts.push(
      ...timePhase("tickOrganicEvents", () => tickOrganicEvents(state, context.rng))
    );
    context.impacts.push(
      ...timePhase("tickMarketingPromotionSystem", () =>
        tickMarketingPromotionSystem(state, context.rng)
      )
    );
    context.impacts.push(
      ...timePhase("tickBiographyGenerator", () => tickBiographyGenerator(state, context.rng))
    );
    context.impacts.push(...timePhase("tickMorale", () => tickMorale(state, context.rng)));

    // Ported from dead TalentFilter.ts:
    // Talent lifecycle (aging/retirement)
    context.impacts.push(
      ...timePhase("TalentLifecycleSystem.tick", () =>
        TalentLifecycleSystem.tick(state, context.rng)
      )
    );

    // Casting constraints
    context.impacts.push(
      ...timePhase("tickCastingConstraintSystem", () =>
        tickCastingConstraintSystem(state, context.rng)
      )
    );

    // Weekly morale updates via TalentMoraleSystem
    const talentDict = state.entities.talents;
    const projectsDict = state.entities.projects;
    const contractsDict = state.entities.contracts;
    const moraleUpdates = TalentMoraleSystem.processWeeklyMorale(
      talentDict,
      projectsDict,
      contractsDict
    );
    // One batched impact for the whole pool — the morale pass touches most
    // active talents weekly, and per-entity fan-out here was the dominant
    // impact amplification (thousands of full-map clones per tick).
    if (moraleUpdates.length > 0) {
      context.impacts.push({
        type: "TALENTS_BATCH_UPDATED",
        payload: {
          updates: moraleUpdates.map((u) => ({ talentId: u.talentId, update: u.update })),
        },
      });
    }

    // Talent-Agent hiring/firing + relationship evolution
    const agencyMap = new Map<string, Agency>(
      (state.industry.agencies || []).map((a) => [a.id, a])
    );
    // Batched per Phase 6/7 fan-out discipline: the per-talent agent-evolution
    // pass emitted hundreds of singular RELATIONSHIP_UPDATED impacts weekly
    // (measured 464 in one mature tick), each cloning the full relationships
    // record. Entries collect here and emit as one batch after the loop.
    const agentRelationshipUpdates: { relationshipId: string; relationship: unknown }[] = [];
    for (const talentId in talentDict) {
      const talent = talentDict[talentId];
      if (!Object.prototype.hasOwnProperty.call(talentDict, talentId)) continue;

      const hiringCheck = shouldTalentHireAgent(talent);
      if (hiringCheck.shouldHire) {
        const newAgent = selectAgentForTalent(talent, state, context.rng);
        if (newAgent) {
          if (talent.agentId) {
            context.impacts.push({
              type: "TALENT_UPDATED",
              payload: { talentId, update: { agentId: undefined, agencyId: undefined } },
            });
          }

          const agentPersonality =
            newAgent.personality || this.derivePersonalityFromAgent(newAgent, agencyMap);
          const agency = newAgent.agencyId ? agencyMap.get(newAgent.agencyId) : undefined;
          const newRelationship = TalentAgentInteractionEngine.createRelationship(
            talentId,
            newAgent.id,
            (talent.personality as import("../types/talent.types").TalentPersonality) ||
              "pragmatic",
            agentPersonality,
            agency?.tier
          );
          agentRelationshipUpdates.push({
            relationshipId: `${talentId}-${newAgent.id}`,
            relationship: newRelationship,
          });

          context.impacts.push({
            type: "TALENT_UPDATED",
            payload: { talentId, update: { agentId: newAgent.id, agencyId: newAgent.agencyId } },
          });

          context.impacts.push({
            type: "NEWS_ADDED",
            payload: createAgentHiringEvent(talent, newAgent, context.week),
          });
        }
      }

      if (talent.agentId) {
        const relationship = state.talentAgentRelationships?.[`${talentId}-${talent.agentId}`];
        if (relationship && shouldTalentFireAgent(talent, relationship)) {
          context.impacts.push({
            type: "NEWS_ADDED",
            payload: createAgentFiringEvent(talent, talent.agentId, context.week),
          });

          context.impacts.push({
            type: "TALENT_UPDATED",
            payload: { talentId, update: { agentId: undefined, agencyId: undefined } },
          });
        }
      }

      // Weekly relationship evolution
      if (talent.agentId) {
        const relationshipId = `${talentId}-${talent.agentId}`;
        const relationship = state.talentAgentRelationships?.[relationshipId];
        if (relationship) {
          const evolved = TalentAgentInteractionEngine.evolveRelationship(
            relationship,
            0,
            context.rng
          );
          if (evolved !== relationship) {
            agentRelationshipUpdates.push({ relationshipId, relationship: evolved });
          }
        }
      }
    }
    if (agentRelationshipUpdates.length > 0) {
      context.impacts.push({
        type: "RELATIONSHIPS_BATCH_UPDATED",
        payload: { agentRelationships: agentRelationshipUpdates },
      });
    }
  }

  private static derivePersonalityFromAgent(
    agent: { negotiationTactic?: string; agencyId?: string },
    agencyMap: Map<string, Agency>
  ): import("../systems/talent/talentAgentInteractions").AgentPersonality {
    if (agent.negotiationTactic) {
      const tacticMap: Record<
        string,
        import("../systems/talent/talentAgentInteractions").AgentPersonality
      > = {
        SHARK: "shark",
        DIPLOMAT: "diplomat",
        VOLUME: "volume",
        PRESTIGE: "prestige",
      };
      return tacticMap[agent.negotiationTactic] || "diplomat";
    }
    if (agent.agencyId) {
      const agency = agencyMap.get(agent.agencyId);
      if (agency) {
        return TalentAgentInteractionEngine.mapArchetypeToPersonality(agency.archetype);
      }
    }
    return "diplomat";
  }

  private static runIPFilter(state: GameState, context: TickContext) {
    context.impacts.push(...tickIPVault(state));
    // ⚡ Bolt: Passed record directly instead of Object.values allocation
    context.impacts.push(...advanceIPRights(state.entities.projects, context.week));
    timePhase("AnnualScans", () => AnnualScans.execute(state, context));
  }

  private static runAIFilter(state: GameState, context: TickContext) {
    context.impacts.push(
      ...timePhase("tickAIMinds", () => tickAIMinds(state, context.rng, context.rivalPlans))
    );
    context.impacts.push(
      ...timePhase("tickRivalAwardsCampaigns", () =>
        tickRivalAwardsCampaigns(state, context.rng, context.rivalPlans)
      )
    );
    context.impacts.push(...timePhase("tickAgencies", () => tickAgencies(state, context.rng)));
    context.impacts.push(
      ...timePhase("tickAuctions", () => tickAuctions(state, context.rng, context.rivalPlans))
    );

    // Talent competition between rivals (plan intents + legacy fallback)
    context.impacts.push(
      ...timePhase("tickTalentCompetition", () =>
        tickTalentCompetition(state, context.rng, context.rivalPlans)
      )
    );

    // Festival market
    context.impacts.push(...runFestivalMarket(state, context.rng));

    // Rival studio status tick
    context.impacts.push(...advanceRivals(state));

    // Regulator warnings (ported from dead IndustryFilter)
    context.impacts.push(...RegulatorSystem.tick(state, context.rng));
  }

  private static runScandalFilter(state: GameState, context: TickContext) {
    context.impacts.push(...generateScandals(state, context.rng));
    context.impacts.push(...advanceScandals(state));
  }

  private static runFinanceFilter(state: GameState, context: TickContext) {
    context.impacts.push(
      ...timePhase("tickFinance", () => tickFinance(state, context.rng, context.impacts))
    );

    // Loan payments + bankruptcy check
    context.impacts.push(...timePhase("tickLoans", () => tickLoans(state, context.rng)));
    // Decrement weeksRemaining on loans and remove paid-off ones
    const currentLoans: import("@/engine/types").Loan[] = state.studio.loans || [];
    if (currentLoans.length > 0) {
      const updatedLoans = currentLoans
        .map((l) => ({ ...l, weeksRemaining: l.weeksRemaining - 1 }))
        .filter((l) => l.weeksRemaining > 0);
      context.impacts.push({
        type: "STUDIO_UPDATED",
        payload: { update: { loans: updatedLoans } },
      });
    }

    // Rival weekly revenue + overhead drain. Opening-weekend gross already bakes
    // in macro heat, so here we only apply inflation to overhead.
    const inflation = getBudgetInflation(context.week);
    // ⚡ The Framerate Fanatic: Replaced Object.values() with a direct for...in loop
    const rivalsMap = state.entities.rivals || {};
    for (const id in rivalsMap) {
      const rival = rivalsMap[id];
      const revenue = RivalRevenueCalculator.calculateWeeklyRevenue(
        rival,
        context.week,
        context.rng,
        state
      );
      const archetypeMult =
        rival.archetype === "major" ? 2.2 : rival.archetype === "mid-tier" ? 1.0 : 0.4;
      const overhead = 80_000 * archetypeMult * inflation;
      const net = revenue.total - overhead;
      if (net !== 0) {
        let history = rival.revenueHistory ? [...rival.revenueHistory] : [];
        history.push({ week: context.week, revenue: revenue.total, boxOffice: revenue.boxOffice });
        if (history.length > 52) history = history.slice(-52);
        context.impacts.push(I.financeTransaction(net, "Weekly revenue and overhead", rival.id), {
          type: "RIVAL_UPDATED",
          payload: {
            rivalId: rival.id,
            update: {
              revenueHistory: history,
            },
          },
        });
      }
    }
  }

  private static buildSummary(
    before: GameState,
    after: GameState,
    context: TickContext
  ): WeekSummary {
    const newsImpacts: import("../types/state.types").StateImpact[] = [];
    const projectUpdates: string[] = [];
    let ledgerImpact: import("../types/state.types").StateImpact | undefined;
    const narrativeEvents: import("../types/engine.types").NarrativeEvent[] = [];

    for (const impact of context.impacts) {
      if (impact.type === "NEWS_ADDED") newsImpacts.push(impact);
      if (impact.type === "LEDGER_UPDATED" && !ledgerImpact) ledgerImpact = impact;
      if (impact.type === "PROJECT_UPDATED") {
        const payload = impact.payload as import("../types/state.types").ProjectUpdate;
        projectUpdates.push(payload.projectId);
      }
      if (impact.type === "PROJECTS_BATCH_UPDATED") {
        const payload =
          impact.payload as import("../types/state.types").ProjectsBatchUpdatedImpact["payload"];
        for (const u of payload.updates) projectUpdates.push(u.projectId);
      }
      if (impact.type === "NARRATIVE_EVENT") {
        narrativeEvents.push(impact.payload as import("../types/engine.types").NarrativeEvent);
      }
    }

    let totalRevenue = 0;
    let totalCosts = 0;

    if (ledgerImpact && ledgerImpact.type === "LEDGER_UPDATED") {
      const payload =
        ledgerImpact.payload as import("../types/state.types").LedgerImpact["payload"];
      const report = payload.report;
      totalRevenue = report.revenue.boxOffice + report.revenue.distribution + report.revenue.other;
      totalCosts =
        report.expenses.production + report.expenses.marketing + report.expenses.overhead;
    }

    // Build newsEvents from all sources
    const newsEventsFromImpacts: import("../types/engine.types").NewsEvent[] = newsImpacts.map(
      (i) => {
        const payload = i.payload as import("../types/state.types").NewsImpact["payload"];
        return {
          id: payload.id || context.rng.uuid("news"),
          week: context.week,
          type: payload.type || "STUDIO_EVENT",
          headline: payload.headline || "Unknown Event",
          description: payload.description || "",
          ...(payload.category && { category: payload.category }),
          ...(payload.impact && { impact: payload.impact }),
          ...(payload.publication && { publication: payload.publication }),
          ...(payload.talentId && { talentId: payload.talentId }),
          ...(payload.projectId && { projectId: payload.projectId }),
          ...(payload.rivalId && { rivalId: payload.rivalId }),
          ...(payload.buyerId && { buyerId: payload.buyerId }),
        };
      }
    );

    // Map compound headlines (NewsEvent = NewsEvent alias) to NewsEvent
    const allNewsEvents = newsEventsFromImpacts;

    // Quiet week detection
    const isQuietWeek =
      projectUpdates.length === 0 &&
      narrativeEvents.length === 0 &&
      newsImpacts.length <= 2 &&
      Math.abs(totalRevenue - totalCosts) < 500_000;

    return {
      fromWeek: before.week,
      toWeek: after.week,
      cashBefore: before.finance.cash,
      cashAfter: after.finance.cash,
      totalRevenue,
      totalCosts,
      projectUpdates: Array.from(new Set(projectUpdates)),
      newsEvents: allNewsEvents,
      events: context.events.map((e) => e.title),
      narrativeEvents,
      isQuietWeek,
    };
  }
}
