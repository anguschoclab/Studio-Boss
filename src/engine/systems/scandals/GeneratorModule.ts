import { GameState, Scandal, ScandalType, StateImpact } from "@/engine/types";
import { RandomGenerator } from "../../utils/rng";
import { getContractsByTalentId } from "../../utils";
import { isPlayerProject } from "../../utils/ownership";
import { BardResolver } from "../bardResolver";
import { createScandal } from "./createScandal";

/**
 * Weekly ambient scandal generation.
 *
 * BUG-017 rebalance — the design bible frames scandals as rare, memorable
 * collision moments, but the pre-fix flat roll (scandalRisk/1000 per talent
 * per week, uniform 0-99 risk) equilibrated at ~37% of the pool
 * simultaneously scandalized. The retuned model:
 *
 *   baseProb = (scandalRisk/100) x (fame/100) x AMBIENT_SCANDAL_RATE
 *
 * - fame (starMeter ?? draw ?? 50) weights tabloid attention toward stars —
 *   nobodies rarely make tabloids regardless of personal chaos.
 * - Talents already carrying an active scandal are skipped: the tabloid
 *   cycle is already covering them, so concurrent scandals never stack
 *   from the ambient channel.
 * - Player-attached talent roll amplified by the studio attention modifier
 *   (sub-linear in footprint — bounded, unlike the previous linear 10-50x).
 *
 * Event-driven emitters (talk-show, affair drama, director backlash) are
 * unaffected by this cadence — they are consequences, not noise.
 *
 * AMBIENT_SCANDAL_RATE calibrated empirically against mature-pool
 * measurement (see .consolidation-evidence): targets 4-6% equilibrium
 * coverage at mean 8-week durations.
 */
export const AMBIENT_SCANDAL_RATE = 0.025;

/** Sub-linear scaling factor for player-studio tabloid attention. */
export const STUDIO_ATTENTION_SQRT_FACTOR = 0.3;

/**
 * Tabloid attention multiplier for the player studio's own footprint.
 * Exactly 1 with no footprint; grows with the visible slate but bounded —
 * sqrt scaling keeps even very large studios inside single-digit multiples.
 */
export function computeStudioAttentionModifier(
  numPlayerContracts: number,
  numPlayerProjects: number
): number {
  return 1 + STUDIO_ATTENTION_SQRT_FACTOR * Math.sqrt(numPlayerContracts + numPlayerProjects);
}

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

  // Larger studios attract more tabloid attention — sub-linear and bounded.
  const sizeModifier = computeStudioAttentionModifier(numPlayerContracts, numPlayerProjects);

  // Talents already in an active scandal never re-roll: the tabloid cycle
  // is already covering them, so ambient scandals never stack concurrently.
  const alreadyScandalized = new Set<string>();
  for (const s of state.industry.scandals || []) {
    alreadyScandalized.add(s.talentId);
  }

  const talentPool = state.entities.talents || {};
  for (const talentId in talentPool) {
    if (!Object.prototype.hasOwnProperty.call(talentPool, talentId)) continue;
    const talent = talentPool[talentId];
    if (alreadyScandalized.has(talent.id)) continue;

    const risk = talent.psychology?.scandalRisk || 5;
    const fame = talent.starMeter ?? talent.draw ?? 50;
    const baseProb = (risk / 100) * (fame / 100) * AMBIENT_SCANDAL_RATE;
    // The size modifier amplifies attention on the player studio's own talent
    // only — industry-wide talents roll at their base rate.
    const isPlayerAttached = talentToProjectMap.has(talent.id);
    const effectiveProb = isPlayerAttached ? baseProb * sizeModifier : baseProb;
    if (rng.next() >= effectiveProb) continue;

    const types: ScandalType[] = ["financial", "personal", "onset_behavior", "legal", "feud"];
    const type = types[Math.floor(rng.next() * types.length)];

    const scandal: Scandal = createScandal({
      rng,
      week: state.week,
      talentId: talent.id,
      type,
      severity: 20 + Math.floor(rng.next() * 80),
      weeksRemaining: 4 + Math.floor(rng.next() * 8),
      description: `${talent.name} embroiled in a ${type.replace("_", " ")} scandal`,
    });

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
    const project = projectId ? projectsDict[projectId] : undefined;
    if (projectId && project) {
      // Clobber guard: a project already carrying an unresolved crisis keeps
      // it — resolveCrisis and CrisisModal both read the LIVE activeCrisis,
      // so overwriting would strand the first crisis's pending decision
      // resolving the wrong crisis's options. The scandal and its press
      // coverage above still emit; only the crisis surface is suppressed.
      const hasUnresolvedCrisis = project.activeCrisis && !project.activeCrisis.resolved;
      if (!hasUnresolvedCrisis) {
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
  }

  return impacts;
}
