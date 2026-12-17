import { Project, ActiveCrisis, GameState } from "@/engine/types";
import { pick, rand, generateId } from "../utils";
import { StateImpact } from "../types/state.types";
import { CRISIS_POOLS } from "../data/crises.data";

export function generateCrisis(project: Project): StateImpact[] | null {
  const template = pick(CRISIS_POOLS);
  if (!template) return null;

  const crisis: ActiveCrisis = {
    crisisId: generateId("CRI"),
    triggeredWeek: 0,
    haltedProduction: false,
    description: template.description,
    options: template.options,
    resolved: false,
    severity: "medium",
  };

  return [
    {
      type: "PROJECT_UPDATED",
      payload: {
        projectId: project.id,
        update: { activeCrisis: crisis },
      },
    },
    {
      type: "NARRATIVE_EVENT",
      payload: {
        type: "crisis",
        title: `CRISIS: "${project.title}" - ${crisis.description}`,
        description: `CRISIS: "${project.title}" - ${crisis.description}`,
        severity: "high",
        projectId: project.id,
      },
    },
  ];
}

export function checkAndTriggerCrisis(project: Project): StateImpact[] | null {
  // Clobber guard: a project already carrying an unresolved crisis keeps
  // it — resolveCrisis and CrisisModal both read the LIVE activeCrisis, so
  // overwriting would strand the first crisis without a player decision.
  if (project.activeCrisis && !project.activeCrisis.resolved) return null;

  // 3% base chance of a production crisis per week
  if (rand() < 0.03) {
    return generateCrisis(project);
  }
  return null;
}

export function resolveCrisis(
  state: GameState,
  projectId: string,
  optionIndex: number
): StateImpact[] {
  const project = state.entities.projects[projectId];
  if (!project || !project.activeCrisis || project.activeCrisis.resolved) {
    return [];
  }

  const option = project.activeCrisis.options[optionIndex];
  if (!option) return [];

  const impacts: StateImpact[] = [];

  if (option.cashPenalty) {
    impacts.push({ type: "FUNDS_CHANGED", payload: { amount: -option.cashPenalty } });
  }
  if (option.reputationPenalty) {
    impacts.push({ type: "PRESTIGE_CHANGED", payload: { amount: -option.reputationPenalty } });
  }

  const projectUpdate: Partial<Project> = {
    activeCrisis: {
      ...project.activeCrisis,
      resolved: true,
    },
  };

  if (option.weeksDelay) {
    projectUpdate.productionWeeks = (project.productionWeeks || 0) + option.weeksDelay;
  }

  if (option.buzzPenalty) {
    projectUpdate.buzz = Math.max(0, project.buzz - option.buzzPenalty);
  }

  impacts.push({
    type: "PROJECT_UPDATED",
    payload: { projectId, update: projectUpdate },
  });

  if (option.removeTalentId) {
    impacts.push({
      type: "CONTRACT_REMOVED",
      payload: { projectId, talentId: option.removeTalentId },
    });
  }

  impacts.push({
    type: "NEWS_ADDED",
    payload: {
      id: generateId("HL"),
      week: state.week,
      category: "general",
      headline: `Crisis resolved for "${project.title}": ${option.text}`,
      description: "",
      type: "STUDIO_EVENT",
      projectId,
    },
  });

  impacts.push({
    type: "NEWS_ADDED",
    payload: {
      id: generateId("NEWS"),
      week: state.week,
      type: "CRISIS",
      headline: `Crisis at ${project.title}`,
      description: `The production faced a major setback: ${project.activeCrisis.description.slice(0, 100)}... Studio resolved it by: ${option.text}`,
      projectId,
    },
  });

  return impacts;
}
