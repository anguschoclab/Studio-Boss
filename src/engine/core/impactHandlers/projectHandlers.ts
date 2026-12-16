import { GameState } from "@/engine/types";
import type {
  ProjectsBatchUpdatedImpact,
  ProjectUpdateImpact,
  ProjectRemovedImpact,
  PilotGraduatedImpact,
} from "@/engine/types/state.types";

/**
 * Project-related impact handlers
 * Pure functions that apply project-related state impacts
 */

const RELEASED_STATES = new Set<string>(["released", "post_release", "archived"]);

export function handleProjectUpdated(state: GameState, impact: ProjectUpdateImpact): GameState {
  const { projectId, update } = impact.payload;
  if (!state.entities?.projects) return state;
  const projects = { ...state.entities.projects };
  const project = projects[projectId];
  if (project) {
    projects[projectId] = { ...project, ...update } as typeof project;
  }

  let releasedProjectIds = state.entities.releasedProjectIds;
  if (update && typeof update.state === "string") {
    const newState = update.state as string;
    const isInIndex = releasedProjectIds.indexOf(projectId) !== -1;
    if (RELEASED_STATES.has(newState)) {
      if (!isInIndex) {
        releasedProjectIds = [...releasedProjectIds, projectId];
      }
    } else if (isInIndex) {
      releasedProjectIds = releasedProjectIds.filter((id) => id !== projectId);
    }
  }

  return {
    ...state,
    entities: {
      ...state.entities,
      projects,
      releasedProjectIds,
    },
  };
}

export function handleProjectRemoved(state: GameState, impact: ProjectRemovedImpact): GameState {
  const { projectId } = impact.payload;
  if (!state.entities?.projects) return state;
  const projects = { ...state.entities.projects };
  delete projects[projectId];
  const releasedProjectIds = state.entities.releasedProjectIds.filter((id) => id !== projectId);
  return {
    ...state,
    entities: {
      ...state.entities,
      projects,
      releasedProjectIds,
    },
  };
}

export function handlePilotGraduated(state: GameState, impact: PilotGraduatedImpact): GameState {
  const { projectId, nextState } = impact.payload;
  const projects = { ...state.entities.projects };
  const project = projects[projectId];
  if (project) {
    // Remove stage and update state for graduating pilots
    const updatedProject = { ...project };
    if ("stage" in updatedProject) {
      delete updatedProject.stage; // stage is pilot-specific, but not in strict Project result
    }
    projects[projectId] = {
      ...updatedProject,
      state: nextState ?? "production",
      weeksInPhase: 0,
    };
  }
  return {
    ...state,
    entities: {
      ...state.entities,
      projects,
    },
  };
}

export function handleProjectCreated(
  state: GameState,
  impact: import("@/engine/types").StateImpact
): GameState {
  const { project } = impact.payload as { project: import("@/engine/types").Project };
  const projects = { ...state.entities.projects };
  projects[project.id] = project;
  // Keep the released index consistent with the batch-update handler: a
  // project created directly into a released-tier state registers exactly once.
  const isReleasedTier =
    project.state === "released" ||
    project.state === "post_release" ||
    project.state === "archived";
  const currentReleased = state.entities.releasedProjectIds ?? [];
  const releasedProjectIds =
    isReleasedTier && !currentReleased.includes(project.id)
      ? [...currentReleased, project.id]
      : state.entities.releasedProjectIds;
  return {
    ...state,
    entities: {
      ...state.entities,
      projects,
      releasedProjectIds,
    },
  };
}

export function handleProjectsBatchUpdated(
  state: GameState,
  impact: ProjectsBatchUpdatedImpact
): GameState {
  if (!state.entities?.projects) return state;
  const { updates } = impact.payload;
  if (!updates || updates.length === 0) return state;
  // ONE projects-map clone plus ONE releasedProjectIds pass for the batch.
  const projects = { ...state.entities.projects };
  let releasedProjectIds = state.entities.releasedProjectIds;
  let releasedChanged = false;
  let changed = false;
  for (const { projectId, update } of updates) {
    const project = projects[projectId];
    if (project) {
      projects[projectId] = { ...project, ...update } as typeof project;
      changed = true;
    }
    if (update && typeof update.state === "string") {
      const newState = update.state as string;
      const isInIndex = releasedProjectIds.indexOf(projectId) !== -1;
      if (RELEASED_STATES.has(newState)) {
        if (!isInIndex) {
          releasedProjectIds = [...releasedProjectIds, projectId];
          releasedChanged = true;
        }
      } else if (isInIndex) {
        releasedProjectIds = releasedProjectIds.filter((id) => id !== projectId);
        releasedChanged = true;
      }
    }
  }
  if (!changed && !releasedChanged) return state;
  return {
    ...state,
    entities: {
      ...state.entities,
      projects,
      releasedProjectIds,
    },
  };
}
