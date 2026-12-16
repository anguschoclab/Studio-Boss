import { GameState, StateImpact, Talent, TalentTier } from "../../types";
import { RandomGenerator } from "../../utils/rng";
import { generateTalent } from "../../generators/talent/index";
import { TalentDriftEngine, DEFAULT_DRIFT_CONFIG } from "./driftEngine";
import { calculateTalentTier } from "./CareerProgression";

/**
 * Talent Lifecycle System
 * Handles aging, retirement, and recruitment to maintain a steady-state talent pool.
 */
export const TalentLifecycleSystem = {
  tick(state: GameState, rng: RandomGenerator): StateImpact[] {
    const impacts: StateImpact[] = [];
    const talentUpdates: { talentId: string; update: Partial<import("@/engine/types").Talent> }[] = [];
    const isYearEnd = state.week % 52 === 0;

    // Process archetype/personality drift
    const driftResults = TalentDriftEngine.processAllDrift(
      state.entities.talents,
      DEFAULT_DRIFT_CONFIG,
      rng
    );

    // Apply drift changes
    for (const talentId in driftResults.driftResults) {
      if (!Object.prototype.hasOwnProperty.call(driftResults.driftResults, talentId)) continue;
      const driftResult = driftResults.driftResults[talentId];
      if (
        driftResult.archetypeChanged ||
        driftResult.personalityChanged ||
        driftResult.careerTrajectoryChanged
      ) {
        const updatedTalent = TalentDriftEngine.applyDriftChanges(
          state.entities.talents[talentId],
          driftResult
        );
        talentUpdates.push({ talentId, update: updatedTalent });

        // Add news event for age-based archetype transitions
        if (driftResult.archetypeChanged && updatedTalent.role === "actor") {
          const ageTransitions = ["kid_actor", "young_adult", "veteran"];
          const isAgeTransition = ageTransitions.some(
            (t) => driftResult.changes.oldArchetype === t || driftResult.changes.newArchetype === t
          );

          if (isAgeTransition) {
            const oldArchetype = driftResult.changes.oldArchetype || "unknown";
            const newArchetype = driftResult.changes.newArchetype || "unknown";
            const talentName = updatedTalent.name;
            const talentAge = updatedTalent.demographics.age;

            let headline = `${talentName} transitions from ${oldArchetype} to ${newArchetype}`;
            let description = `At age ${talentAge}, ${talentName} is evolving their career archetype.`;

            // Special messages for key transitions
            if (oldArchetype === "kid_actor") {
              headline = `${talentName} transitions from child star to adult roles`;
              description = `After starting as a child actor, ${talentName} (now ${talentAge}) is taking on more mature roles and has adopted the ${newArchetype} archetype.`;
            } else if (newArchetype === "veteran") {
              headline = `${talentName} enters veteran phase of career`;
              description = `With decades of experience, ${talentName} (age ${talentAge}) has transitioned to the veteran archetype, taking on mentorship and character roles.`;
            }

            impacts.push({
              type: "NEWS_ADDED",
              payload: {
                id: `archetype-transition-${talentId}-${state.week}`,
                headline,
                description,
                category: "talent",
                publication: "Variety",
                talentId,
              },
            });
          }
        }
      }
    }

    const retiredIds: string[] = [];
    let currentSize = 0;

    // ⚡ Bolt Optimization: Replaced Object.values().forEach() with a direct for...in loop
    // to prevent expensive O(N) array allocation containing ~2,500 talent objects every single tick.
    for (const talentId in state.entities.talents || {}) {
      const talent = state.entities.talents[talentId];
      currentSize++;
      // 0. Medical leave expiry
      if (
        talent.onMedicalLeave &&
        talent.medicalLeaveEndsWeek !== undefined &&
        state.week >= talent.medicalLeaveEndsWeek
      ) {
        talentUpdates.push({
            talentId: talent.id,
            update: { onMedicalLeave: false, medicalLeaveEndsWeek: undefined },
          });
        continue; // skip rest of processing while recovering
      }
      if (talent.onMedicalLeave) continue; // still on leave

      // 0b. Fatigue accumulation from active commitments
      const activeCommitments = (talent.commitments || []).filter(
        (c) => !c.isHoldingDeal && c.startWeek <= state.week && c.endWeek >= state.week
      );
      if (activeCommitments.length > 0) {
        const fatigueGain = activeCommitments.some((c) => c.format === "animation") ? 10 : 20;
        const newFatigue = Math.min(100, (talent.fatigue ?? 0) + fatigueGain * 0.1); // incremental weekly gain
        talentUpdates.push({ talentId: talent.id, update: { fatigue: newFatigue } });

        // 0c. Burnout check
        if (newFatigue > 90 && rng.next() < 0.25) {
          impacts.push({
            type: "MEDICAL_LEAVE_TRIGGERED",
            payload: { talentId: talent.id, weeks: 8 },
          });
          impacts.push({
            type: "NEWS_ADDED",
            payload: {
              id: `burnout-${talent.id}-${state.week}`,
              headline: `${talent.name} steps back citing exhaustion`,
              description: `The talent will be on medical leave for approximately 8 weeks.`,
              category: "talent",
              publication: "The Hollywood Reporter",
              talentId: talent.id,
            },
          });
          continue;
        }
      } else {
        // Natural fatigue recovery when not committed
        const recovery = Math.min(talent.fatigue ?? 0, 5);
        if (recovery > 0) {
          talentUpdates.push({
              talentId: talent.id,
              update: { fatigue: Math.max(0, (talent.fatigue ?? 0) - recovery) },
            });
        }
      }

      // 1. Annual Aging & Prestige Decay
      if (isYearEnd) {
        // Gentle idle decay — the marquee-breakout goal needs the curve to lean up,
        // not down. Legacy prestige (sticky floor below) makes prior hits permanent.
        const weeksSinceLastRelease = state.week - (talent.lastReleaseWeek || 0);
        let decay = 0;
        if (weeksSinceLastRelease > 52) {
          decay = talent.tier === "A_LIST" ? -1 : -0.5;
        }
        const legacy = talent.legacyPrestige || 0;
        const raw = (talent.prestige || 50) + decay;
        const nextPrestige = Math.max(legacy, Math.max(0, raw));

        talentUpdates.push({
            talentId: talent.id,
            update: {
              demographics: { ...talent.demographics, age: (talent.demographics.age || 40) + 1 },
              prestige: nextPrestige,
            },
          });
      }

      // 2. Retirement Evaluation
      const age = talent.demographics.age || 40;
      let retirementChance = 0;

      if (age > 75) retirementChance = 0.5;
      else if (age > 65) retirementChance = 0.05;
      else if (age > 55) retirementChance = 0.01;

      // Momentum Traps: Burnout and Blacklisting for failing talent
      if (talent.momentum < 20 && talent.prestige < 30) {
        retirementChance += 0.02; // Significant increase for the "Momentum Trap"
      }

      if (rng.next() < 0.0001) retirementChance = 1.0;

      if (talent.tier === "A_LIST") {
        retirementChance *= 0.2;
      }

      if (rng.next() < retirementChance) {
        impacts.push({
          type: "TALENT_REMOVED",
          payload: { talentId: talent.id },
        });
        retiredIds.push(talent.id);
      }
    }

    // 3. Replenishment (Maintain ~2,500 talent pool).
    // Bounded per week so a depleted pool refills gradually instead of
    // generating thousands of talents in a single synchronous tick.
    const targetPoolSize = 2500;
    const maxWeeklyReplenishment = 100;
    currentSize = currentSize - retiredIds.length;
    const needsReplacement = Math.min(
      maxWeeklyReplenishment,
      Math.max(0, targetPoolSize - currentSize)
    );

    if (needsReplacement > 0) {
      const newTalents: Talent[] = [];
      for (let i = 0; i < needsReplacement; i++) {
        const tierRoll = rng.next();
        let tier: TalentTier = "NEWCOMER";
        if (tierRoll > 0.9) tier = "C_LIST";

        const roleRoll = rng.next();
        const role =
          roleRoll > 0.7
            ? "director"
            : roleRoll > 0.5
              ? "writer"
              : roleRoll > 0.4
                ? "producer"
                : "actor";

        newTalents.push(
          generateTalent({ role: role as "actor" | "director" | "writer" | "producer", tier })
        );
      }
      impacts.push({
        type: "TALENT_ADDED",
        payload: { talents: newTalents },
      });
    }

    // One batched impact for the whole pass — replaces the per-entity fan-out
    // that cloned the ~2,500-entry talents map once per update.
    // Canonical tier maintenance (Phase 7 item 9): talent.tier is a stored
    // cache of calculateTalentTier(prestige), but it was only re-derived on
    // release events — measured 73% of the steady-state pool diverged from
    // their prestige-derived tier, and tier gates fees, TV recommendations,
    // and casting. Re-derive weekly here (one cheap pass over the pool) so
    // every reader of the stored field stays correct.
    const pendingByTalent = new Map<string, Partial<Talent>>();
    for (const u of talentUpdates) {
      const existing = pendingByTalent.get(u.talentId) ?? {};
      pendingByTalent.set(u.talentId, { ...existing, ...u.update });
    }
    for (const talentId in state.entities.talents || {}) {
      if (!Object.prototype.hasOwnProperty.call(state.entities.talents, talentId)) continue;
      const talent = state.entities.talents[talentId];
      const pending = pendingByTalent.get(talentId);
      const effectivePrestige = (pending?.prestige as number | undefined) ?? talent.prestige ?? 50;
      const effectiveLegacy = (pending?.legacyPrestige as number | undefined) ?? talent.legacyPrestige ?? 0;
      const derived = calculateTalentTier(Math.max(effectivePrestige, effectiveLegacy));
      if (derived !== talent.tier) {
        if (pending) {
          pending.tier = derived;
        } else {
          talentUpdates.push({ talentId, update: { tier: derived } });
        }
      }
    }
    // Merge the in-place tier mutations back into the update list shape.
    if (pendingByTalent.size > 0) {
      const merged: typeof talentUpdates = [];
      const seen = new Set<string>();
      for (const u of talentUpdates) {
        if (seen.has(u.talentId)) continue;
        seen.add(u.talentId);
        const merged2 = pendingByTalent.get(u.talentId);
        merged.push({ talentId: u.talentId, update: merged2 ?? u.update });
      }
      talentUpdates.length = 0;
      talentUpdates.push(...merged);
    }

    if (talentUpdates.length > 0) {
      impacts.push({
        type: "TALENTS_BATCH_UPDATED",
        payload: { updates: talentUpdates },
      });
    }

    return impacts;
  },
};
