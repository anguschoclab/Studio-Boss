import {
  GameState,
  StateImpact,
  SimMemoryUpdatedImpact,
  EventLogAppendedImpact,
  AwardsRecordedImpact,
  RivalAddedImpact,
  RivalRemovedImpact,
  RivalsMergedImpact,
  DistressedOffersUpdatedImpact,
  FestivalSubmissionsUpdatedImpact,
} from "@/engine/types";
import { getContractsByTalentId } from "../../utils";
import { defaultSimMemory } from "../simMemory";
import { isPlayerOwner, isPlayerProject } from "../../utils/ownership";

/**
 * Industry-related impact handlers
 * Pure functions that apply industry-related state impacts
 */

export function handleScandalAdded(state: GameState, impact: StateImpact): GameState {
  const { scandal } = impact.payload as {
    scandal: import("@/engine/types/talent.types").Scandal;
  };

  const projectIds = new Set<string>();
  const scandalTalentContracts = getContractsByTalentId(
    state.entities.contractsByTalentId,
    state.entities.contracts || {},
    scandal.talentId
  );
  for (const c of scandalTalentContracts) {
    projectIds.add(c.projectId);
  }

  // Prestige damage is attachment-gated (BUG-017): scandals tarnish the
  // player studio only when the talent is contracted on a player project.
  // Industry scandals involving rival or unattached talent are tabloid
  // noise for the player — they never tax player prestige.
  let attachedToPlayerProject = false;
  for (const pid of projectIds) {
    const project = state.entities.projects[pid];
    if (project && isPlayerProject(state, project)) {
      attachedToPlayerProject = true;
      break;
    }
  }

  const prestigeHit = attachedToPlayerProject ? Math.floor((scandal.severity / 5) * 3.0) : 0;
  const newPrestige = Math.max(0, state.studio.prestige - prestigeHit);

  let projects = state.entities.projects;

  if (projectIds.size > 0) {
    projects = { ...projects };

    for (const pid of projectIds) {
      const project = projects[pid];
      if (project) {
        const format = project.format;
        const genre = project.genre ? project.genre.toLowerCase() : "";
        if (format === "unscripted" || genre.includes("horror")) {
          projects[pid] = {
            ...project,
            buzz: Math.min(100, (project.buzz || 0) + scandal.severity * 3.0),
          };
        } else {
          projects[pid] = {
            ...project,
            buzz: Math.max(0, (project.buzz || 0) - Math.floor(scandal.severity)),
          };
        }
      }
    }
  }

  return {
    ...state,
    studio: {
      ...state.studio,
      prestige: newPrestige,
    },
    entities: {
      ...state.entities,
      projects,
    },
    industry: {
      ...state.industry,
      scandals: [...(state.industry.scandals || []), scandal],
    },
  };
}

export function handleScandalRemoved(state: GameState, impact: StateImpact): GameState {
  const { scandalId } = impact.payload as { scandalId: string };
  return {
    ...state,
    industry: {
      ...state.industry,
      scandals: (state.industry.scandals || []).filter((s) => s.id !== scandalId),
    },
  };
}

export function handleRivalUpdated(state: GameState, impact: StateImpact): GameState {
  const { rivalId, update, deltas } = impact.payload as {
    rivalId: string;
    update: Partial<import("@/engine/types").RivalStudio>;
    deltas?: { prestige?: number; strength?: number };
  };
  if (!state.entities?.rivals) return state;
  const rivals = { ...state.entities.rivals };
  if (rivals[rivalId]) {
    const merged = { ...rivals[rivalId], ...update };
    if (deltas) {
      if (typeof deltas.prestige === "number") {
        merged.prestige = Math.min(100, Math.max(0, merged.prestige + deltas.prestige));
      }
      if (typeof deltas.strength === "number") {
        merged.strength = Math.min(100, Math.max(0, merged.strength + deltas.strength));
      }
    }
    rivals[rivalId] = merged;
  }
  return {
    ...state,
    entities: {
      ...state.entities,
      rivals,
    },
  };
}

// News is carried on typed NEWS_ADDED impacts and collected by
// WeekCoordinator.buildSummary into WeekSummary.newsEvents. Handlers must not
// write a state.news field — that shape was removed, and writing it is a dead
// store that drops headlines from the feed.
export function handleHeadlinePosted(state: GameState, _impact: StateImpact): GameState {
  return state;
}

export function handleIndustryRumorsUpdated(state: GameState, impact: StateImpact): GameState {
  const { rumors } = impact.payload as {
    rumors: import("@/engine/types/engine.types").Rumor[];
  };
  return {
    ...state,
    industry: {
      ...state.industry,
      rumors: rumors || state.industry.rumors || [],
    },
  };
}

export function handleSimMemoryUpdated(
  state: GameState,
  impact: SimMemoryUpdatedImpact
): GameState {
  // Defensive: canonical state always carries simMemory, but reducer-boundary
  // tolerance keeps impact application total for legacy-shaped test states.
  const base = state.simMemory ?? (defaultSimMemory() as GameState["simMemory"]);
  return {
    ...state,
    simMemory: { ...base, ...impact.payload.update },
  };
}

export function handleEventLogAppended(
  state: GameState,
  impact: EventLogAppendedImpact
): GameState {
  const { domain, entries } = impact.payload;
  if (entries.length === 0) return state;
  const base = state.simMemory ?? (defaultSimMemory() as GameState["simMemory"]);
  const existing = (base.eventLogs?.[domain] ?? []) as unknown[];
  return {
    ...state,
    simMemory: {
      ...base,
      eventLogs: {
        ...base.eventLogs,
        [domain]: [...existing, ...entries],
      },
    },
  };
}

export function handleAwardsRecorded(state: GameState, impact: AwardsRecordedImpact): GameState {
  if (impact.payload.awards.length === 0) return state;
  // Canonical record on industry.awards, plus per-project append so project
  // entities carry their own award history (absorbed from the former bag
  // adapter's newAwards branch — one typed write path for both).
  const projects = { ...state.entities.projects };
  let projectsChanged = false;
  for (const award of impact.payload.awards) {
    const project = projects[award.projectId];
    if (project) {
      projects[award.projectId] = {
        ...project,
        awards: [...(project.awards || []), award],
      };
      projectsChanged = true;
    }
  }
  return {
    ...state,
    entities: projectsChanged ? { ...state.entities, projects } : state.entities,
    industry: {
      ...state.industry,
      awards: [...(state.industry.awards ?? []), ...impact.payload.awards],
    },
  };
}

export function handleRivalAdded(state: GameState, impact: RivalAddedImpact): GameState {
  const { rival } = impact.payload;
  if (!rival?.id) return state;
  return {
    ...state,
    entities: {
      ...state.entities,
      rivals: { ...state.entities.rivals, [rival.id]: rival },
    },
  };
}

export function handleRivalRemoved(state: GameState, impact: RivalRemovedImpact): GameState {
  const { rivalId } = impact.payload;
  if (!state.entities.rivals[rivalId]) return state;
  const nextRivals = { ...state.entities.rivals };
  delete nextRivals[rivalId];
  return {
    ...state,
    entities: { ...state.entities, rivals: nextRivals },
  };
}

export function handleDistressedOffersUpdated(
  state: GameState,
  impact: DistressedOffersUpdatedImpact
): GameState {
  return {
    ...state,
    industry: { ...state.industry, distressedOffers: impact.payload.offers },
  };
}

export function handleFestivalSubmissionsUpdated(
  state: GameState,
  impact: FestivalSubmissionsUpdatedImpact
): GameState {
  return {
    ...state,
    industry: { ...state.industry, festivalSubmissions: impact.payload.submissions },
  };
}

export function handleRivalsMerged(state: GameState, impact: RivalsMergedImpact): GameState {
  const mergedRivalId = impact.payload.mergedRivalId;
  const acquirerId = impact.payload.acquirerId;
  let nextState = { ...state };
  {
    const target = state.entities.rivals[mergedRivalId];
    if (target) {
      if (acquirerId === "player" || acquirerId === "PLAYER" || isPlayerOwner(state, acquirerId)) {
        const mergedVault = nextState.ip.vault.map((asset) => {
          if (asset.ownerStudioId === mergedRivalId) {
            return {
              ...asset,
              rightsOwner: "STUDIO" as const,
              ownerStudioId: undefined,
            } as import("@/engine/types").IPAsset;
          }
          return asset;
        });

        // Transfer the absorbed rival's slate and platforms to the player.
        // Live slates live in entities.projects (ownerId = rival id) — the
        // target.projects parallel map is dead and often empty.
        const playerId = state.studio.id;
        const transferredProjects = { ...nextState.entities.projects };
        for (const pid in transferredProjects) {
          if (transferredProjects[pid].ownerId === mergedRivalId) {
            transferredProjects[pid] = { ...transferredProjects[pid], ownerId: playerId };
          }
        }
        for (const pid in target.projects) {
          if (!transferredProjects[pid]) {
            transferredProjects[pid] = { ...target.projects[pid], ownerId: playerId };
          }
        }

        nextState = {
          ...nextState,
          entities: { ...nextState.entities, projects: transferredProjects },
          studio: {
            ...nextState.studio,
            ownedPlatforms: [
              ...(nextState.studio.ownedPlatforms || []),
              ...(target.ownedPlatforms || []),
            ],
          },
          ip: { ...nextState.ip, vault: mergedVault },
        };
      } else {
        const rivals = { ...nextState.entities.rivals };
        // Transfer the absorbed slate in canonical storage: flip ownerId on
        // every project the target owned (rival.projects is a dead map).
        const transferredProjects = { ...nextState.entities.projects };
        let slateCount = 0;
        for (const pid in transferredProjects) {
          if (transferredProjects[pid].ownerId === mergedRivalId) {
            transferredProjects[pid] = { ...transferredProjects[pid], ownerId: acquirerId };
            slateCount++;
          }
        }
        if (rivals[acquirerId]) {
          const acquirer = rivals[acquirerId];
          rivals[acquirerId] = {
            ...acquirer,
            projectCount: (acquirer.projectCount || 0) + slateCount,
            ownedPlatforms: [...(acquirer.ownedPlatforms || []), ...(target.ownedPlatforms || [])],
          };
        }

        const mergedVault = nextState.ip.vault.map((asset) => {
          if (asset.ownerStudioId === mergedRivalId) {
            return {
              ...asset,
              rightsOwner: "RIVAL" as const,
              ownerStudioId: acquirerId,
            } as import("@/engine/types").IPAsset;
          }
          return asset;
        });

        nextState = {
          ...nextState,
          entities: {
            ...nextState.entities,
            projects: transferredProjects,
            rivals,
          },
          ip: { ...nextState.ip, vault: mergedVault },
        };
      }

      const rivals = { ...nextState.entities.rivals };
      delete rivals[mergedRivalId];
      nextState = { ...nextState, entities: { ...nextState.entities, rivals } };
    }
  }
  return nextState;
}

export function handleScandalUpdated(
  state: GameState,
  impact: import("@/engine/types").StateImpact
): GameState {
  const { scandalUpdates } = impact.payload as {
    scandalUpdates: import("@/engine/types/state.types").ScandalUpdate[];
  };
  if (!scandalUpdates || scandalUpdates.length === 0) return state;

  const updatesMap = new Map(scandalUpdates.map((u) => [u.scandalId, u.update]));

  return {
    ...state,
    industry: {
      ...state.industry,
      scandals: (state.industry.scandals || []).map((sc) => {
        const update = updatesMap.get(sc.id);
        if (update) {
          return { ...sc, ...update };
        }
        return sc;
      }),
    },
  };
}
