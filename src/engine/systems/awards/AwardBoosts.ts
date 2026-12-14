import { Award, Talent } from "@/engine/types";
import {
  isCannesEquivalentFestival,
  isSundanceEquivalentFestival,
  isMajorCategoryNomination,
  isSupportingCategoryNomination,
} from "./AwardValidationSlice";

export interface AwardBoosts {
  feeMultiplier: number;
  egoBoost: number;
  prestigeBoost: number;
  drawBoost: number;
}

/**
 * Computes the permanent stat boosts a talent receives from an award
 * nomination or win. Canonical home of the career-impact logic salvaged from
 * the dead legacy talentStats module — the live ceremony previously prestiged
 * only studios, so awards never actually advanced talent careers.
 *
 * Boost magnitudes are the original design values; economy-wide tuning is
 * validated in the Phase 7 simulation pass.
 */
export function computeAwardBoosts(
  talent: Talent,
  award: Award,
  multiplier: number,
  isPrestige: boolean
): AwardBoosts {
  void talent; // Boosts are talent-independent in the current design; kept for future archetype sensitivity.
  let prestigeBoost = 0;
  let drawBoost = 0;
  let feeMultiplier = 1.0;
  let egoBoost = 0;

  const isCannesEquivalent = isCannesEquivalentFestival(award.body);
  const isSundanceEquivalent = isSundanceEquivalentFestival(award.body);
  const isMajorCategory = isMajorCategoryNomination(award.category);
  const isSupportingCategory = isSupportingCategoryNomination(award.category);

  // Massive individual achievements hit harder than ensemble/general categories.
  const individualCategoryMultiplier = isMajorCategory ? 1.8 : isSupportingCategory ? 1.4 : 1.0;
  const finalMultiplier = multiplier * individualCategoryMultiplier;

  if (award.status === "won") {
    if (isPrestige || isCannesEquivalent) {
      if (isMajorCategory) {
        prestigeBoost += 45 * finalMultiplier;
        egoBoost += 75 * finalMultiplier;
        drawBoost += 20 * finalMultiplier;
        feeMultiplier += 5.0 * finalMultiplier;
      } else {
        prestigeBoost += 35 * finalMultiplier;
        egoBoost += 60 * finalMultiplier;
        drawBoost += 15 * finalMultiplier;
        feeMultiplier += 4.0 * finalMultiplier;
      }
    } else if (isSundanceEquivalent) {
      if (isMajorCategory) {
        prestigeBoost += 20 * finalMultiplier;
        egoBoost += 50 * finalMultiplier;
        drawBoost += 40 * finalMultiplier;
        feeMultiplier += 3.0 * finalMultiplier;
      } else {
        prestigeBoost += 15 * finalMultiplier;
        egoBoost += 40 * finalMultiplier;
        drawBoost += 35 * finalMultiplier;
        feeMultiplier += 2.5 * finalMultiplier;
      }
    } else {
      prestigeBoost += 10 * finalMultiplier;
      egoBoost += 20 * finalMultiplier;
      drawBoost += 8 * finalMultiplier;
      feeMultiplier += 1.0 * finalMultiplier;
    }
  } else {
    // nominated
    if (isPrestige || isCannesEquivalent) {
      prestigeBoost += 10 * finalMultiplier;
      egoBoost += 25 * finalMultiplier;
      drawBoost += 5 * finalMultiplier;
      feeMultiplier += 1.0 * finalMultiplier;
    } else if (isSundanceEquivalent) {
      prestigeBoost += 8 * finalMultiplier;
      egoBoost += 15 * finalMultiplier;
      drawBoost += 12 * finalMultiplier;
      feeMultiplier += 0.6 * finalMultiplier;
    } else {
      prestigeBoost += 4 * finalMultiplier;
      egoBoost += 10 * finalMultiplier;
      drawBoost += 2 * finalMultiplier;
      feeMultiplier += 0.3 * finalMultiplier;
    }
  }

  return {
    feeMultiplier,
    egoBoost,
    prestigeBoost,
    drawBoost,
  };
}

const ROLE_SPECIFIC_PATTERN = /Director|Actor|Actress|Screenplay/;

/**
 * Determines whether a talent qualifies for a category-specific boost and at
 * what multiplier: role-matched categories apply fully, general categories
 * (Best Picture etc.) apply partially to everyone attached.
 */
export function awardMultiplierForTalent(talent: Talent, award: Award): number {
  const category = award.category;
  let qualifies: boolean;
  if (category.includes("Director")) {
    qualifies = talent.roles.includes("director");
  } else if (
    category.includes("Actor") ||
    category.includes("Actress") ||
    category.includes("Ensemble")
  ) {
    qualifies = talent.roles.includes("actor");
  } else if (category.includes("Screenplay")) {
    qualifies = talent.roles.includes("writer");
  } else {
    qualifies = true; // Best Picture etc. lift everyone attached.
  }

  if (!qualifies) return 0;
  return ROLE_SPECIFIC_PATTERN.test(category) ? 1.0 : 0.5;
}

/** Bodies whose wins carry outsized career weight. */
export function isPrestigeAwardBody(body: string): boolean {
  return ["Academy Awards", "Cannes Film Festival", "Venice Film Festival"].includes(body);
}
