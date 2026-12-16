import { Project } from "@/engine/types";
import { StateImpact } from "../types/state.types";

export function calculateIPValue(project: Project): number {
  if (
    project.state === "development" ||
    project.state === "pitching" ||
    project.state === "needs_greenlight"
  ) {
    return project.budget * 0.1; // Base speculative value
  }

  // Real value comes from box office and buzz
  let value = project.revenue * 0.4; // 40% of theatrical as baseline catalog value

  if (project.awardsProfile && project.awardsProfile.prestigeScore > 80) {
    value *= 1.5; // Prestige titles hold more long-term value
  }

  if (project.genre === "Sci-Fi" || project.genre === "Horror" || project.genre === "Animation") {
    value *= 1.25; // Franchise friendly genres hold more value
  }

  return value;
}

export function checkRightsExpiry(project: Project, currentWeek: number): string | null {
  if (project.ipRights && project.ipRights.reversionWeek) {
    const weeksLeft = project.ipRights.reversionWeek - currentWeek;
    if (weeksLeft === 4) {
      return `WARNING: Rights to "${project.title}" revert in 4 weeks. Exploit or renew now!`;
    }
    if (weeksLeft === 0) {
      return `CRITICAL: Rights to "${project.title}" have reverted. You no longer control this IP.`;
    }
  }
  return null;
}

// ⚡ Bolt Optimization: Accept Record instead of array to avoid Object.values allocation
export function advanceIPRights(
  projects: Record<string, Project>,
  currentWeek: number
): StateImpact[] {
  const impacts: StateImpact[] = [];
  const projectUpdates: { projectId: string; update: Partial<Project> }[] = [];

  for (const id in projects) {
    if (!Object.prototype.hasOwnProperty.call(projects, id)) continue;
    const p = projects[id];
    if (p.ipRights && p.ipRights.reversionWeek !== undefined) {
      if (currentWeek >= p.ipRights.reversionWeek) {
        impacts.push({
          type: "NARRATIVE_EVENT",
          payload: {
            type: "general",
            title: `You lost the exclusive IP rights to ${p.title}.`,
            description: `You lost the exclusive IP rights to ${p.title}.`,
            severity: "low",
            projectId: p.id,
          },
        });
        projectUpdates.push({
          projectId: p.id,
          update: {
            ipRights: {
              ...p.ipRights,
              rightsOwner: "external" as const,
            },
          },
        });
        continue;
      }
    }

    if (p.ipRights && p.ipRights.rightsOwner === "studio") {
      projectUpdates.push({
        projectId: p.id,
        update: {
          ipRights: {
            ...p.ipRights,
            catalogValue: calculateIPValue(p),
          },
        },
      });
    }
  }

  // The catalog-value refresh touches every studio-owned IP weekly — batched
  // into one impact instead of per-project fan-out.
  if (projectUpdates.length > 0) {
    impacts.push({ type: "PROJECTS_BATCH_UPDATED", payload: { updates: projectUpdates } });
  }

  return impacts;
}

// ⚡ Bolt Optimization: Accept Record instead of array to avoid Object.values allocation
export function catalogValue(projects: Record<string, Project>): number {
  let total = 0;
  for (const id in projects) {
    if (!Object.prototype.hasOwnProperty.call(projects, id)) continue;
    const p = projects[id];
    if (p.ipRights) {
      if (p.ipRights.rightsOwner === "studio") {
        total += p.ipRights.catalogValue || calculateIPValue(p);
      } else if (p.ipRights.rightsOwner === "shared") {
        total += (p.ipRights.catalogValue || calculateIPValue(p)) * 0.5;
      }
    }
  }
  return total;
}
