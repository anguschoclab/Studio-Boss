import { GameState, Project, StateImpact, Talent, TalentTier } from "../../types";
import { clamp, getContractsByProjectId } from "../../utils";

/**
 * CareerProgression — the live game's contract-aware talent progression.
 *
 * Before consolidation, nothing in the live weekly pipeline moved talent
 * prestige/draw/fee/momentum when a real project released: the only two
 * implementations were the headless-only proxy `attributeTalent` (which fakes
 * attachments because the sim has no contracts) and the dead legacy
 * `TalentSystem.applyProjectResults`. This module harmonizes both:
 *
 * - budget-scaled prestige deltas, momentum, and the sticky legacyPrestige
 *   floor from the headless proxy, and
 * - per-talent draw shifts, fee multipliers, and tier recalculation from the
 *   legacy implementation (with ego correctly nested under psychology).
 *
 * Unlike the headless proxy, progression applies to every talent actually
 * contracted on the project — no random subset. Fully deterministic.
 */

export function calculateTalentTier(prestige: number): TalentTier {
  if (prestige >= 90) return "A_LIST";
  if (prestige >= 70) return "B_LIST";
  if (prestige >= 50) return "C_LIST";
  if (prestige >= 30) return "RISING_STAR";
  return "NEWCOMER";
}

interface ProgressionTiers {
  prestige: number;
  draw: number;
  feeMultiplier: number;
}

function filmTiers(roi: number): ProgressionTiers {
  if (roi > 6.0) return { prestige: 14, draw: 12, feeMultiplier: 1.6 };
  if (roi > 4.0) return { prestige: 9, draw: 12, feeMultiplier: 1.6 };
  if (roi > 2.0) return { prestige: 5, draw: 6, feeMultiplier: 1.3 };
  if (roi > 1.0) return { prestige: 2, draw: 2, feeMultiplier: 1.1 };
  if (roi < 0.4) return { prestige: -4, draw: -12, feeMultiplier: 0.75 };
  if (roi < 0.8) return { prestige: -2, draw: -6, feeMultiplier: 0.85 };
  return { prestige: 0, draw: 0, feeMultiplier: 1.0 };
}

function tvTiers(ratingScore: number): ProgressionTiers {
  if (ratingScore >= 85) return { prestige: 10, draw: 10, feeMultiplier: 1.5 };
  if (ratingScore >= 70) return { prestige: 6, draw: 6, feeMultiplier: 1.25 };
  if (ratingScore >= 50) return { prestige: 2, draw: 2, feeMultiplier: 1.1 };
  if (ratingScore >= 30) return { prestige: -1, draw: -3, feeMultiplier: 0.9 };
  return { prestige: -3, draw: -6, feeMultiplier: 0.8 };
}

const FEE_FLOOR = 10_000;
const FEE_CEILING = 75_000_000;

/**
 * Evaluates a batch of just-released projects and emits TALENT_UPDATED
 * impacts progressing every contracted talent's career stats.
 */
export function evaluateReleaseProgression(
  state: GameState,
  projects: Project[],
  week: number = state.week
): StateImpact[] {
  const impacts: StateImpact[] = [];

  for (const project of projects) {
    const projectContracts = getContractsByProjectId(
      state.entities.contractsByProjectId,
      state.entities.contracts,
      project.id
    );
    if (projectContracts.length === 0) continue;

    const totalCost = (project.budget || 0) + (project.marketingBudget || 0);
    const roi = totalCost > 0 ? (project.revenue || 0) / totalCost : 0;
    const isTv = project.format === "tv" || project.type === "SERIES";
    const ratingScore =
      ("tvDetails" in project ? project.tvDetails?.averageRating : undefined) ??
      project.reviewScore ??
      0;

    const tiers = isTv ? tvTiers(ratingScore) : filmTiers(roi);
    if (tiers.prestige === 0 && tiers.draw === 0 && tiers.feeMultiplier === 1.0) continue;

    const isHit = isTv ? ratingScore >= 50 : roi > 1.0;
    // Bigger projects carry a bigger cultural footprint for their talent.
    const budgetFactor = Math.log10(Math.max(10_000_000, project.budget || 10_000_000)) / 7.2;
    const prestigeDelta = tiers.prestige * budgetFactor;

    for (const contract of projectContracts) {
      const talent = state.entities.talents[contract.talentId];
      if (!talent) continue;

      // Deterministic streak bonuses (harmonized from the headless proxy):
      // hot talents compound hits into marquee careers.
      let bonus = 0;
      if (isHit && (talent.momentum || 50) > 50) {
        if ((talent.prestige || 0) >= 50) bonus += 3;
        if ((talent.prestige || 0) >= 65) bonus += 4;
        if ((talent.prestige || 0) >= 80) bonus += 5;
      }
      if (isHit && roi > 3.0 && (talent.prestige || 0) >= 60) bonus += 4;
      if (isHit && (talent.prestige || 0) >= 40 && (talent.prestige || 0) < 60) bonus += 2;

      const newPrestige = clamp((talent.prestige || 50) + prestigeDelta + bonus, 0, 99);
      const newMomentum = clamp(
        (talent.momentum || 50) + (isHit ? 6 : prestigeDelta < 0 ? -4 : 1),
        0,
        100
      );

      // Sticky legacy floor: once earned, never decayed away.
      const priorLegacy = talent.legacyPrestige || 0;
      let legacyGain = 0;
      if (isHit) {
        if (roi > 3.0 && newPrestige >= 60) legacyGain = 3;
        else if (isTv && ratingScore >= 85) legacyGain = 3;
        else if (newPrestige >= 50) legacyGain = 1;
      }
      const newLegacy = Math.min(90, priorLegacy + legacyGain);

      const update: Partial<Talent> = {
        prestige: Math.max(newPrestige, newLegacy),
        momentum: newMomentum,
        draw: clamp((talent.draw || 0) + tiers.draw, 0, 100),
        fee: Math.round(clamp((talent.fee || 0) * tiers.feeMultiplier, FEE_FLOOR, FEE_CEILING)),
        tier: calculateTalentTier(Math.max(newPrestige, newLegacy)),
        lastReleaseWeek: week,
        legacyPrestige: newLegacy,
      };

      impacts.push({
        type: "TALENT_UPDATED",
        payload: { talentId: talent.id, update },
      });
    }
  }

  return impacts;
}
