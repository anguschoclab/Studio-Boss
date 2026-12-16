import { GameState, Scandal, ScandalType, StateImpact } from "@/engine/types";
import { RandomGenerator } from "../../utils/rng";
import { getContractsByTalentId } from "../../utils";
import { isPlayerProject } from "../../utils/ownership";
import { BardResolver } from "../bardResolver";

/**
 * Weekly scandal generation.
 *
 * Harmonized canonical implementation: the modular generator's seeded RNG,
 * bard-resolved headlines, studio-size pressure scaling, and crisis modals —
 * combined with the legacy flat file's correct player-ownership filtering so
 * rival projects never produce player-facing crises.
 */
export function generateScandals(state: GameState, rng: RandomGenerator): StateImpact[] {
  const impacts: StateImpact[] = [];

  const contractsDict = state.entities.contracts || {};
  const talentIdx = state.entities.contractsByTalentId || {};
  const projectsDict = state.entities.projects || {};

  const talentToProjectMap = new Map<string, string>();
  let numPlayerContracts = 0;
  let numPlayerProjects = 0;
  for (const talentId in talentIdx) {
    if (!Object.prototype.hasOwnProperty.call(talentIdx, talentId)) continue;
    const talentContracts = getContractsByTalentId(talentIdx, contractsDict, talentId);
    for (const c of talentContracts) {
      const project = projectsDict[c.projectId];
      // Only player-project attachments generate player-facing crises.
      if (project && isPlayerProject(state, project)) {
        talentToProjectMap.set(c.talentId, c.projectId);
        numPlayerContracts++;
      }
    }
  }
  for (const projectId in projectsDict) {
    if (
      Object.prototype.hasOwnProperty.call(projectsDict, projectId) &&
      isPlayerProject(state, projectsDict[projectId])
    ) {
      numPlayerProjects++;
    }
  }

  // Larger studios attract more tabloid attention — scaled by the PLAYER
  // studio's footprint, which is what tabloids actually cover.
  const sizeModifier = 1.0 + numPlayerContracts * 0.5 + numPlayerProjects * 0.75;

  const talentPool = state.entities.talents || {};
  for (const talentId in talentPool) {
    if (!Object.prototype.hasOwnProperty.call(talentPool, talentId)) continue;
    const talent = talentPool[talentId];
    const risk = talent.psychology?.scandalRisk || 5;
    // The size modifier amplifies attention on the player studio's own talent
    // only — industry-wide talents roll at their base rate.
    const isPlayerAttached = talentToProjectMap.has(talent.id);
    const effectiveRisk = isPlayerAttached ? risk * sizeModifier : risk;
    if (rng.next() * 1000 >= effectiveRisk) continue;

    const types: ScandalType[] = ["financial", "personal", "onset_behavior", "legal", "feud"];
    const type = types[Math.floor(rng.next() * types.length)];

    const scandal: Scandal = {
      id: rng.uuid("SND"),
      talentId: talent.id,
      severity: 20 + Math.floor(rng.next() * 80),
      type,
      weeksRemaining: 4 + Math.floor(rng.next() * 8),
    };

    impacts.push({
      type: "SCANDAL_ADDED",
      payload: { scandal },
    });

    impacts.push({
      type: "NEWS_ADDED",
      payload: {
        id: rng.uuid("NWS"),
        week: state.week,
        type: "CRISIS",
        headline: BardResolver.resolve({
          domain: "Industry",
          subDomain: "Scandal",
          intensity: scandal.severity,
          tone: "Trade",
          context: { actor: talent.name, type },
          rng,
        }),
        description: BardResolver.resolve({
          domain: "Industry",
          subDomain: "Scandal",
          intensity: scandal.severity,
          tone: "Tabloid",
          context: { actor: talent.name, type },
          rng,
        }),
        talentId: talent.id,
        ...(talentToProjectMap.get(talent.id) && { projectId: talentToProjectMap.get(talent.id) }),
      },
    });

    const projectId = talentToProjectMap.get(talent.id);
    if (projectId && projectsDict[projectId]) {
      const project = projectsDict[projectId];
      const crisisId = rng.uuid("CRS");

      const crisisPayload = {
        id: crisisId,
        crisisId,
        triggeredWeek: state.week,
        haltedProduction: false,
        description: BardResolver.resolve({
          domain: "Crisis",
          subDomain: "PR",
          intensity: scandal.severity,
          context: { actor: talent.name, project: project.title, type },
          rng,
        }),
        resolved: false,
        severity: scandal.severity > 75 ? ("high" as const) : ("medium" as const),
        options: [
          {
            text: "Fire Them",
            effectDescription: "Remove talent from project, +2 week delay, preserve reputation.",
            weeksDelay: 2,
            removeTalentId: talent.id,
          },
          {
            text: "Pay off the Press",
            effectDescription: `Deduct $${(scandal.severity * 10000).toLocaleString()} to bury the story. Keep talent.`,
            cashPenalty: scandal.severity * 10000,
            reputationPenalty: 2,
          },
          {
            text: "Double Down",
            effectDescription: "Cost nothing, but lose 10% reputation and tank project buzz.",
            reputationPenalty: 10,
            buzzPenalty: 30,
          },
        ],
      };

      impacts.push({
        type: "PROJECT_UPDATED",
        payload: {
          projectId,
          update: { activeCrisis: crisisPayload },
        },
      });

      impacts.push({
        type: "DECISION_CREATED",
        payload: {
          decision: {
            // keyed on the crisis entity — one decision per crisis, stable
            // across ticks until the player resolves it.
            id: `crisis-${crisisPayload.crisisId}`,
            type: "CRISIS",
            payload: {
              projectId,
              crisis: crisisPayload,
            },
            createdWeek: state.week,
            priority: 100,
          } as never,
        },
      });
    }
  }

  return impacts;
}
