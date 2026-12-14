import { GameState, Project, Franchise, StateImpact } from "../../types";
import { clamp } from "../../utils";
import { calculateFranchiseEquity } from "./EquityCalculator";
import { RandomGenerator } from "../../utils/rng";

/**
 * Franchise Coordinator — canonical pipe-and-filter implementation.
 *
 * Evaluates finished projects and emits typed impacts that create or update
 * Franchise Hubs. Harmonized from the two legacy implementations:
 * - creation thresholds and base synergy progression from the live coordinator
 *   (the tuning headless simulation balance was validated against), and
 * - the deeper maintenance dynamics from the dormant HubManager: relevance
 *   swings on hits/flops, loyalty rewards for long-dormant franchise revivals,
 *   and oversaturation penalties — the only writers of the audienceLoyalty and
 *   relevanceScore fields that fatigueEngine/EquityCalculator already read.
 *
 * All randomness flows through the per-tick seeded generator; the weekly tick
 * applies these impacts through the canonical reducer instead of mutating
 * state outside the pipeline.
 */

function isHit(project: Project): boolean {
  const isBreakout = project.revenue > project.budget * 1.6;
  const isPrestigeHit = (project.awardsProfile?.prestigeScore || 0) > 80;
  return isBreakout || isPrestigeHit;
}

function createFranchiseImpacts(
  state: GameState,
  project: Project,
  franchiseId: string
): StateImpact[] {
  const newFranchise: Franchise = {
    id: franchiseId,
    name: project.title,
    description: `The ${project.title} Universe`,
    relevanceScore: 100,
    fatigueLevel: 0,
    audienceLoyalty: 50,
    totalEquity: Math.floor(project.revenue * 0.2),
    synergyMultiplier: 1.0,
    assetIds: [`ip-${project.id}`],
    activeProjectIds: [],
    lastReleaseWeeks: [project.releaseWeek || state.week],
    creationWeek: state.week,
  };

  return [
    {
      type: "FRANCHISE_UPDATED",
      payload: { franchiseId, update: newFranchise },
    },
    {
      type: "PROJECT_UPDATED",
      payload: { projectId: project.id, update: { franchiseId } },
    },
  ];
}

function maintainFranchiseImpacts(
  state: GameState,
  project: Project,
  hub: Franchise
): StateImpact[] {
  const newAssetId = `ip-${project.id}`;
  // Idempotency: an already-linked project was already evaluated.
  if (hub.assetIds.includes(newAssetId)) return [];

  const hit = isHit(project);
  const flop = !hit && project.revenue < project.budget;

  const nextAssetIds = [...hub.assetIds, newAssetId];
  const relevantAssets = state.ip.vault.filter((a) => a.id && nextAssetIds.includes(a.id));

  const lastRelease =
    hub.lastReleaseWeeks.length > 0 ? Math.max(...hub.lastReleaseWeeks) : state.week;
  const yearsSince = (state.week - lastRelease) / 52;

  // --- Loyalty: temporal revival rewards and oversaturation fatigue ---
  let loyalty = hub.audienceLoyalty;
  if (hit) {
    if (yearsSince >= 12) loyalty += 30;
    else if (yearsSince >= 7) loyalty += 20;
  } else if (flop) {
    if (yearsSince >= 12) loyalty -= 25;
    else if (yearsSince >= 7) loyalty -= 15;
    // Franchises run into the ground with quick flops lose the audience entirely.
    else if (yearsSince >= 5) loyalty -= 25;
  }
  if (hub.activeProjectIds.length >= 3) loyalty -= 5;
  loyalty = clamp(loyalty, 0, 100);

  // --- Synergy: base diversity gain, plus legacy-revival bonuses ---
  let synergy = clamp(hub.synergyMultiplier + 0.1, 1.0, 2.5);
  if (hit && yearsSince >= 7) {
    synergy = clamp(synergy + (yearsSince >= 12 ? 0.85 : 0.5), 1.0, 3.5);
    if (yearsSince >= 15) synergy = clamp(synergy + 0.75, 1.0, 3.5);
  }

  // --- Relevance: hits restore, flops erode, overcrowded slates dilute ---
  let relevance = hub.relevanceScore;
  if (hit) relevance += 10;
  else if (flop) relevance -= 10;
  if (hub.activeProjectIds.length >= 5) relevance -= 15;
  relevance = clamp(relevance, 0, 100);

  const totalEquity = calculateFranchiseEquity(
    { ...hub, synergyMultiplier: synergy, relevanceScore: relevance },
    relevantAssets,
    state.entities.projects
  );

  return [
    {
      type: "FRANCHISE_UPDATED",
      payload: {
        franchiseId: hub.id,
        update: {
          assetIds: nextAssetIds,
          lastReleaseWeeks: [...hub.lastReleaseWeeks, project.releaseWeek || state.week],
          audienceLoyalty: loyalty,
          synergyMultiplier: synergy,
          relevanceScore: relevance,
          totalEquity,
        },
      },
    },
  ];
}

/**
 * Evaluates a batch of finished projects, emitting FRANCHISE_UPDATED and
 * PROJECT_UPDATED impacts for hub creation and maintenance.
 */
export function evaluateFranchiseHubs(
  state: GameState,
  projects: Project[],
  rng: RandomGenerator
): StateImpact[] {
  const impacts: StateImpact[] = [];

  for (const project of projects) {
    const franchiseId = project.franchiseId;

    if (!franchiseId && isHit(project)) {
      impacts.push(...createFranchiseImpacts(state, project, rng.uuid("hub")));
    } else if (franchiseId && state.ip.franchises[franchiseId]) {
      impacts.push(...maintainFranchiseImpacts(state, project, state.ip.franchises[franchiseId]));
    }
  }

  return impacts;
}
