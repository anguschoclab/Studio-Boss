/**
 * ProjectAttribution — production career-attribution logic (Phase 7 item 6).
 *
 * Extracted from simulation/HeadlessController: this is live gameplay logic
 * (how a project's performance shapes the prestige/momentum/legacy of attached
 * talent), used by RivalSlateExecutor in the real tick. It never belonged in
 * the autopilot simulation harness.
 */
import type { GameState, Project } from "../../types";
import type { StateImpact } from "../../types/state.types";
import type { RandomGenerator } from "../../utils/rng";

export function attributeTalent(
  state: GameState,
  project: Project,
  revenue: number,
  rng: RandomGenerator,
  isHit: boolean,
  ratingScore: number
): StateImpact[] {
  const impacts: StateImpact[] = [];
  // ⚡ Bolt Optimization: Replace Object.values() with direct for...in loop to avoid array allocation
  const pool: (typeof state.entities.talents)[keyof typeof state.entities.talents][] = [];
  const talentsObj = state.entities.talents || {};
  for (const key in talentsObj) {
    if (!Object.prototype.hasOwnProperty.call(talentsObj, key)) continue;
    pool.push(talentsObj[key]);
  }
  if (pool.length === 0) return impacts;
  const totalCost = (project.budget || 0) + (project.marketingBudget || 0);
  const ROI = totalCost > 0 ? revenue / totalCost : 0;
  const isTv = project.format === "tv" || project.type === "SERIES";

  // Budget factor — bigger project = bigger cultural footprint for its talent.
  const budgetFactor = Math.log10(Math.max(10_000_000, project.budget || 10_000_000)) / 7.2;

  let basePrestige = 0;
  if (isTv) {
    // TV: prestige tied to ratingScore rather than ROI.
    if (ratingScore >= 85) basePrestige = 10;
    else if (ratingScore >= 70) basePrestige = 6;
    else if (ratingScore >= 50) basePrestige = 2;
    else if (ratingScore >= 30) basePrestige = -1;
    else basePrestige = -3;
  } else {
    if (ROI > 6.0) basePrestige = 14;
    else if (ROI > 4.0) basePrestige = 9;
    else if (ROI > 2.0) basePrestige = 5;
    else if (ROI > 1.0) basePrestige = 2;
    else if (ROI < 0.4) basePrestige = -4;
    else if (ROI < 0.8) basePrestige = -2;
  }
  const delta = basePrestige * budgetFactor;
  if (delta === 0) return impacts;

  // Pick 3-5 attached talents weighted by existing prestige (so the already-rising ones
  // keep accumulating — mirrors the real industry's winner-take-most dynamic).
  const crewSize = rng.rangeInt(3, 5);
  // Heavier prestige concentration (winner-take-most): high-prestige talents get
  // repeat picks, driving breakout careers into the 80-99 band. For big-budget
  // projects, the top ~10 talents get weighted even harder (A-list attachment).
  const isBlockbuster = ((project.budget as number) || 0) > 80_000_000;
  const weights = pool.map((t) => {
    const p = t.prestige || 0;
    const base = 1 + Math.pow(p / 10, 2.2);
    return isBlockbuster && p >= 50 ? base * 3 : base;
  });
  const picked: typeof pool = [];
  for (let i = 0; i < crewSize && pool.length > 0; i++) {
    const total = weights.reduce((s, w) => s + w, 0);
    let r = rng.next() * total;
    let idx = 0;
    for (; idx < pool.length; idx++) {
      r -= weights[idx];
      if (r <= 0) break;
    }
    if (idx >= pool.length) idx = pool.length - 1;
    picked.push(pool[idx]);
    pool.splice(idx, 1);
    weights.splice(idx, 1);
  }

  // Marquee breakout: repeated blockbuster hits compound (streak bonus).
  for (const t of picked) {
    // Streak/momentum-aware bonus. Talents above 70 with strong momentum get
    // outsized prestige pushes on hits (Spielberg/Sheridan dynamic).
    let bonus = 0;
    if (isHit && (t.momentum || 50) > 50) {
      if ((t.prestige || 0) >= 50) bonus += 3;
      if ((t.prestige || 0) >= 65) bonus += 4;
      if ((t.prestige || 0) >= 80) bonus += 5;
    }
    // Franchise-launch / marquee uncap: an outsized hit on an already-strong talent
    // pushes into the 90-99 band (Spielberg/Shonda/Sheridan). Only a handful of picks
    // clear all three gates over a 50-year run.
    if (isHit && ROI > 3.0 && (t.prestige || 0) >= 60) {
      bonus += 4;
    }
    // Mid-career bump: unknown hit moves a mid-career talent (40-65 prestige) up meaningfully.
    if (isHit && (t.prestige || 0) >= 40 && (t.prestige || 0) < 60) {
      bonus += 2;
    }
    const newPrestige = Math.max(0, Math.min(99, (t.prestige || 50) + delta + bonus));
    const newMomentum = Math.max(
      0,
      Math.min(100, (t.momentum || 50) + (isHit ? 6 : delta < 0 ? -4 : 1))
    );
    // Sticky legacy: each hit locks in a fraction of the current peak as a non-decayable
    // floor. Mirrors real Oscar/Emmy/franchise-creator credit — once earned, never lost.
    const priorLegacy = t.legacyPrestige || 0;
    let legacyGain = 0;
    if (isHit) {
      if (ROI > 3.0 && newPrestige >= 60) legacyGain = 3;
      else if (isTv && ratingScore >= 85) legacyGain = 3;
      else if (newPrestige >= 50) legacyGain = 1;
    }
    const newLegacy = Math.min(90, priorLegacy + legacyGain);
    impacts.push({
      type: "TALENT_UPDATED",
      payload: {
        talentId: t.id,
        update: {
          prestige: Math.max(newPrestige, newLegacy),
          momentum: newMomentum,
          lastReleaseWeek: state.week,
          legacyPrestige: newLegacy,
        },
      },
    });
  }
  return impacts;
}
