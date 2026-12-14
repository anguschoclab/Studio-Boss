import { GameState, StateImpact } from "@/engine/types";
import { isPlayerProject } from "../../utils/ownership";

/**
 * Weekly scandal lifecycle: decrement timers through one batched
 * SCANDAL_UPDATED impact, remove expiring scandals, and drain buzz on
 * player projects whose attached talent is in a scandal — including the
 * scandal's final week, since the press cycle is still active then.
 */
export function advanceScandals(state: GameState): StateImpact[] {
  const impacts: StateImpact[] = [];
  const currentScandals = state.industry.scandals || [];
  if (currentScandals.length === 0) return impacts;

  const activeScandalTalent = new Set<string>();
  const scandalUpdates: { scandalId: string; update: { weeksRemaining: number } }[] = [];
  const removals: StateImpact[] = [];

  for (const s of currentScandals) {
    // Active for project penalties both while continuing and in the week they expire.
    activeScandalTalent.add(s.talentId);

    if (s.weeksRemaining > 1) {
      scandalUpdates.push({
        scandalId: s.id,
        update: { weeksRemaining: s.weeksRemaining - 1 },
      });
    } else {
      removals.push({
        type: "SCANDAL_REMOVED",
        payload: { scandalId: s.id },
      });
    }
  }

  if (scandalUpdates.length > 0) {
    impacts.push({
      type: "SCANDAL_UPDATED",
      payload: { scandalUpdates },
    });
  }
  impacts.push(...removals);

  const projectsMap = state.entities.projects || {};
  const contractsMap = state.entities.contracts || {};
  const penalizedProjectIds = new Set<string>();
  for (const cid in contractsMap) {
    if (!Object.prototype.hasOwnProperty.call(contractsMap, cid)) continue;
    const c = contractsMap[cid];
    const proj = projectsMap[c.projectId];
    if (activeScandalTalent.has(c.talentId) && proj && isPlayerProject(state, proj)) {
      penalizedProjectIds.add(c.projectId);
    }
  }

  for (const projectId of penalizedProjectIds) {
    const p = projectsMap[projectId];
    if (p) {
      impacts.push({
        type: "PROJECT_UPDATED",
        payload: {
          projectId,
          update: { buzz: Math.max(0, p.buzz - 2) },
        },
      });
    }
  }

  return impacts;
}
