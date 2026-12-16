import { GameState } from "../../types";
import { TickContext } from "./types";

// System Imports
import { detectCultClassic } from "../../systems/ip/ipValuation";
import { isEligibleAcquirer, shouldAttemptHostileTakeover } from "../../systems/ai/BehaviorEngine";
import { generateRebootProposal } from "../../systems/ip/ipRebootEngine";
import { isPlayerProject } from "../../utils/ownership";

/**
 * Annual Scans
 * Handles annual events like IP scans and M&A activity
 */
export const AnnualScans = {
  execute(state: GameState, context: TickContext): void {
    const weekOfYear = context.week % 52 || 52;

    // Annual IP Scan — Week 1
    if (weekOfYear === 1) {
      this.runAnnualIPScan(state, context);
    }

    // Annual M&A hostile takeover scan
    if (weekOfYear === 52) {
      this.runAnnualMAScan(state, context);
    }
  },

  /**
   * Annual scan for hostile takeover attempts between rivals.
   * Fires once per year (week % 52 === 0).
   */
  runAnnualMAScan(state: GameState, context: TickContext) {
    const rivalsObj = state.entities.rivals || {};
    const rivalKeys = Object.keys(rivalsObj);

    // ⚡ The Framerate Fanatic: pre-filter acquirable targets and ineligible
    // attackers so the inner loop runs over a fraction of the O(N^2) space.
    const acquirableKeys: string[] = [];
    for (let i = 0; i < rivalKeys.length; i++) {
      if (rivalsObj[rivalKeys[i]].isAcquirable) acquirableKeys.push(rivalKeys[i]);
    }
    if (acquirableKeys.length === 0) return;

    for (let i = 0; i < rivalKeys.length; i++) {
      const attacker = rivalsObj[rivalKeys[i]];
      if (!isEligibleAcquirer(attacker)) continue;
      for (let j = 0; j < acquirableKeys.length; j++) {
        if (acquirableKeys[j] === rivalKeys[i]) continue;
        const target = rivalsObj[acquirableKeys[j]];
        if (shouldAttemptHostileTakeover(attacker, target, state)) {
          context.impacts.push({
            type: "DECISION_CREATED",
            payload: {
              decision: {
                id: `bidding-war-${attacker.id}-${target.id}`,
                type: "BIDDING_WAR",
                priority: 60,
                createdWeek: context.week,
                payload: {
                  attackerId: attacker.id,
                  attackerName: attacker.name,
                  targetId: target.id,
                  targetName: target.name,
                  offerAmount: Math.round(target.cash * 2 + target.strength * 1_000_000),
                  week: context.week,
                },
              } as never,
            },
          });
          context.impacts.push({
            type: "NEWS_ADDED",
            payload: {
              headline: `${attacker.name} makes hostile bid for ${target.name}`,
              description: `Industry insiders confirm an unsolicited acquisition offer has been made.`,
              category: "market",
            },
          });
          break; // one hostile move per attacker per year
        }
      }
    }
  },

  /**
   * Annual scan for Cult Classics and Reboot opportunities.
   */
  runAnnualIPScan(state: GameState, context: TickContext) {
    // 1. Cult Classic Scan
    const vault = state.ip.vault || [];

    // internal.projectHistory was never appended to — resolve vault assets
    // against the canonical player-owned project map instead.
    const allProjects = state.entities.projects || {};

    vault.forEach((asset) => {
      const project = allProjects[asset.originalProjectId];
      if (
        project &&
        isPlayerProject(state, project) &&
        !project.isCultClassic &&
        detectCultClassic(project, context.week)
      ) {
        // Mark the project — project.isCultClassic drives the cult-classic
        // revenue multiplier (RivalRevenueCalculator/finance.ts theatrical decay).
        context.impacts.push({
          type: "PROJECT_UPDATED",
          payload: { projectId: project.id, update: { isCultClassic: true } },
        });
        context.impacts.push({
          type: "NEWS_ADDED",
          payload: {
            headline: `"${project.title}" achieves cult status!`,
            description: `Years later, fans have rediscovered this hidden gem. Catalog value is surging.`,
            category: "general",
          },
        });
      }
    });

    // 2. Reboot Proposal
    const internalIP = vault.filter((v) => v.rightsOwner === "STUDIO");
    if (internalIP.length > 0 && context.rng.next() < 0.2) {
      const proposal = generateRebootProposal(internalIP, context.rng);
      if (proposal) {
        context.impacts.push({
          type: "DECISION_CREATED",
          payload: {
            decision: {
              id: `reboot-${proposal.ipId}`,
              type: "REBOOT_OPPORTUNITY",
              priority: 30,
              createdWeek: context.week,
              payload: proposal,
            } as never,
          },
        });
      }
    }
  },
};
