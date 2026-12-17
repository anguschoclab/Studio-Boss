import { PROMOTION_MEMORY_WEEKS } from "../lifecycle/retentionPolicy";
import { GameState, StateImpact, Talent, Project } from "../../types";
import { RandomGenerator } from "../../utils/rng";
import { createScandal } from "../scandals/createScandal";
import { getContractsByProjectId } from "../../utils";
import {
  TalkShowAppearance,
  TalkShowType,
  MagazinePhotoshoot,
  PhotoshootType,
  PressTour,
  FAMOUS_TALK_SHOWS,
  PRESTIGIOUS_MAGAZINES,
} from "../../types/marketing.types";
import { areRomantic } from "./RelationshipSystem";

/**
 * Marketing & Promotion System
 * Manages talk show appearances, magazine photoshoots, and press tours.
 * These boost Star Meter and can create viral moments or scandals.
 */

// Appearance generation thresholds
const TALK_SHOW_CHANCE = 0.08; // 8% per week per talent
const PHOTOSHOOT_CHANCE = 0.05; // 5% per week per talent
const PRESS_TOUR_CHANCE = 0.15; // 15% chance when releasing major film

const TALK_SHOW_TYPES: TalkShowType[] = [
  "late_night",
  "morning_show",
  "podcast",
  "variety",
  "comedy_central",
  "serious_interview",
];

const PHOTOSHOOT_TYPES: PhotoshootType[] = [
  "magazine_cover",
  "fashion_editorial",
  "promotional",
  "candid",
  "red_carpet",
  "controversial",
];

// Performance factors
const BASE_PERFORMANCE = 50;
const CHARISMA_BONUS = 15;
// BUG-017 calibration: trimmed 5 -> 1 so appearances scandalize rarely
// (difficult-personality/show-type modifiers still dominate the risk).
const SCANDAL_RISK_BASE = 1;

/**
 * Generate talk show appearance for a talent
 */
function generateTalkShowAppearance(
  talent: Talent,
  state: GameState,
  rng: RandomGenerator,
  project?: Project
): TalkShowAppearance | null {
  // Check if talent is available (not on medical leave, etc)
  if (talent.onMedicalLeave) return null;

  // Match show type to talent personality
  let preferredTypes = TALK_SHOW_TYPES;

  if (talent.personality === "charismatic") {
    preferredTypes = ["late_night", "variety", "comedy_central"];
  } else if (talent.prestige > 80) {
    preferredTypes = ["serious_interview", "morning_show"];
  }

  const showType = rng.pick(preferredTypes);
  const showName = rng.pick(FAMOUS_TALK_SHOWS[showType]);

  // Calculate performance
  let performance = BASE_PERFORMANCE;
  if (talent.personality === "charismatic") performance += CHARISMA_BONUS;
  if (talent.personality === "difficult") performance -= 10;
  performance += rng.rangeInt(-15, 25);
  performance = Math.max(0, Math.min(100, performance));

  // Viral moment chance (higher for high performance)
  const viralThreshold = 85;
  const viralMoment = performance > viralThreshold && rng.next() < 0.3;

  // Scandal risk (difficult personalities + live TV = risk)
  let scandalChance = SCANDAL_RISK_BASE;
  if (talent.personality === "difficult") scandalChance += 20;
  if (showType === "comedy_central") scandalChance += 10;
  if (showType === "variety") scandalChance += 5;
  const scandalGenerated = rng.next() < scandalChance / 100;

  // Calculate reach based on show type and talent fame
  const baseReach: Record<TalkShowType, number> = {
    late_night: 2000000,
    morning_show: 3500000,
    podcast: 500000,
    variety: 1500000,
    comedy_central: 800000,
    serious_interview: 1200000,
  };
  const reach = Math.floor((baseReach[showType] * (talent.starMeter || 50)) / 50);

  // Calculate boosts
  const prestigeChange = performance > 70 ? 1 : performance < 40 ? -1 : 0;
  const starMeterBoost = Math.floor((performance - 50) / 10) + (viralMoment ? 10 : 0);

  return {
    id: rng.uuid("TSH"),
    talentId: talent.id,
    projectId: project?.id,
    showName,
    showType,
    week: state.week,
    performance,
    viralMoment,
    scandalGenerated,
    audienceReach: reach,
    prestigeChange,
    starMeterBoost,
    chemistryBonus: 0, // Could be calculated if we track host relationships
  };
}

/**
 * Generate magazine photoshoot for a talent
 */
function generatePhotoshoot(
  talent: Talent,
  state: GameState,
  rng: RandomGenerator,
  coTalent?: Talent // For couple/clique shoots
): MagazinePhotoshoot | null {
  // Choose shoot type based on talent
  let preferredTypes = PHOTOSHOOT_TYPES;

  if (talent.accessLevel === "dynasty" || talent.tier === "A_LIST") {
    preferredTypes = ["magazine_cover", "fashion_editorial"];
  } else if (talent.psychology?.scandalRisk && talent.psychology.scandalRisk > 60) {
    preferredTypes = ["controversial", "candid"];
  }

  const shootType = rng.pick(preferredTypes);
  const magazineName = rng.pick(PRESTIGIOUS_MAGAZINES);

  // Quality based on talent prestige + photographer skill (random)
  let quality = (talent.prestige || 50) * 0.5 + rng.rangeInt(20, 50);
  if (shootType === "controversial") quality += 10; // Edgy shoots get attention
  quality = Math.min(100, quality);

  // Controversy level
  let controversy = 0;
  if (shootType === "controversial") controversy = rng.rangeInt(40, 80);
  else if (shootType === "candid") controversy = rng.rangeInt(10, 30);
  else if (talent.psychology?.scandalRisk && talent.psychology.scandalRisk > 60) {
    controversy = rng.rangeInt(20, 50);
  }

  // Publication happens 1-3 weeks after shoot
  const publicationWeek = state.week + rng.rangeInt(1, 3);

  // Calculate boosts
  const starMeterBoost = Math.floor(quality / 10) + (controversy > 50 ? 5 : 0);
  const prestigeChange =
    shootType === "magazine_cover" && quality > 80 ? 2 : shootType === "controversial" ? -1 : 0;

  const coTalentIds = coTalent ? [coTalent.id] : [];
  const isCoupleShoot = coTalent ? areRomantic(talent.id, coTalent.id, state) : false;

  return {
    id: rng.uuid("PHS"),
    talentId: talent.id,
    magazineName,
    shootType,
    week: state.week,
    quality,
    controversy,
    publicationWeek,
    starMeterBoost,
    prestigeChange,
    coTalentIds,
    isCoupleShoot,
  };
}

/**
 * Generate press tour for major release
 */
function generatePressTour(
  project: Project,
  talents: Talent[],
  state: GameState,
  rng: RandomGenerator
): PressTour | null {
  if (talents.length === 0) return null;

  const duration = rng.rangeInt(2, 4); // 2-4 weeks

  const talentIds: string[] = [];
  for (let i = 0; i < talents.length; i++) {
    talentIds.push(talents[i].id);
  }

  const tour: PressTour = {
    id: rng.uuid("PRT"),
    projectId: project.id,
    talentIds,
    startWeek: state.week,
    endWeek: state.week + duration,
    appearances: [],
    photoshoots: [],
    totalCost: talents.length * duration * 50000, // $50k per talent per week
    effectiveness: 0, // Calculated after generation
  };

  // Generate appearances for each week
  for (let week = 0; week < duration; week++) {
    for (const talent of talents) {
      // 70% chance of appearance per talent per week
      if (rng.next() < 0.7) {
        const appearance = generateTalkShowAppearance(talent, state, rng, project);
        if (appearance) {
          appearance.week = state.week + week;
          tour.appearances.push(appearance);
        }
      }

      // 40% chance of photoshoot per talent
      if (rng.next() < 0.4) {
        const photoshoot = generatePhotoshoot(talent, state, rng);
        if (photoshoot) {
          photoshoot.week = state.week + week;
          tour.photoshoots.push(photoshoot);
        }
      }
    }

    // Couple shoots for romantic partners on same tour
    for (let i = 0; i < talents.length; i++) {
      for (let j = i + 1; j < talents.length; j++) {
        if (areRomantic(talents[i].id, talents[j].id, state) && rng.next() < 0.3) {
          const coupleShoot = generatePhotoshoot(talents[i], state, rng, talents[j]);
          if (coupleShoot) {
            coupleShoot.week = state.week + week;
            tour.photoshoots.push(coupleShoot);
          }
        }
      }
    }
  }

  // Calculate effectiveness
  let totalPerformance = 0;
  const appearanceCount = tour.appearances.length;
  if (appearanceCount > 0) {
    for (let i = 0; i < appearanceCount; i++) {
      totalPerformance += tour.appearances[i].performance;
    }
    tour.effectiveness = Math.floor(totalPerformance / appearanceCount);
  } else {
    tour.effectiveness = 50;
  }

  return tour;
}

/**
 * Main marketing promotion tick
 */
export function tickMarketingPromotionSystem(
  state: GameState,
  rng: RandomGenerator
): StateImpact[] {
  const impacts: StateImpact[] = [];
  const talentUpdates: { talentId: string; update: Partial<import("@/engine/types").Talent> }[] =
    [];
  // Creations collect here and emit as one batch impact each after the loop:
  // hundreds are minted weekly at pool scale, and the singular impacts each
  // spread-cloned the entire accumulated record — measured as half of all
  // handler time at maturity (quadratic churn).
  const appearancesCreated: import("@/engine/types").TalkShowAppearance[] = [];
  const photoshootsCreated: import("@/engine/types").MagazinePhotoshoot[] = [];
  const talentsRecord = state.entities.talents || {};

  // 1 & 2. Individual talk show appearances & photoshoots
  for (const talentId in talentsRecord) {
    const talent = talentsRecord[talentId];

    // --- Talk Show Appearance ---
    if (rng.next() < (TALK_SHOW_CHANCE * (talent.starMeter || 50)) / 50) {
      const appearance = generateTalkShowAppearance(talent, state, rng);

      if (appearance) {
        appearancesCreated.push(appearance);

        // Apply star meter boost
        if (appearance.starMeterBoost !== 0) {
          talentUpdates.push({
            talentId: talent.id,
            update: {
              starMeter: Math.max(
                0,
                Math.min(100, (talent.starMeter || 50) + appearance.starMeterBoost)
              ),
            },
          });
        }

        // Viral moment news
        if (appearance.viralMoment) {
          impacts.push({
            type: "NEWS_ADDED",
            payload: {
              id: rng.uuid("NWS"),
              headline: `${talent.name} Goes Viral on ${appearance.showName}`,
              description: `A clip from the appearance has taken over social media, boosting their profile significantly.`,
              category: "talent",
              publication: "Entertainment Weekly",
            },
          });
        }

        // Scandal from appearance
        if (appearance.scandalGenerated) {
          impacts.push({
            type: "SCANDAL_ADDED",
            payload: {
              scandal: createScandal({
                rng,
                week: state.week,
                talentId: talent.id,
                type: "personal",
                severity: 60,
                weeksRemaining: 6,
                description: `${talent.name} made controversial remarks during their ${appearance.showName} appearance`,
              }),
            },
          });
        }
      }
    }

    // --- Photoshoot ---
    // Higher chance for top-tier talent
    const photoshootChance = PHOTOSHOOT_CHANCE * (talent.tier === "A_LIST" ? 2 : 1);

    if (rng.next() < photoshootChance) {
      const photoshoot = generatePhotoshoot(talent, state, rng);

      if (photoshoot) {
        photoshootsCreated.push(photoshoot);

        // Apply boosts when published
        if (photoshoot.publicationWeek === state.week) {
          talentUpdates.push({
            talentId: talent.id,
            update: {
              starMeter: Math.max(
                0,
                Math.min(100, (talent.starMeter || 50) + photoshoot.starMeterBoost)
              ),
              prestige: (talent.prestige || 50) + photoshoot.prestigeChange,
            },
          });

          // News about cover
          if (photoshoot.shootType === "magazine_cover") {
            impacts.push({
              type: "NEWS_ADDED",
              payload: {
                id: rng.uuid("NWS"),
                headline: `${talent.name} Graces Cover of ${photoshoot.magazineName}`,
                description: `The stunning cover shoot is generating major buzz in the industry.`,
                category: "talent",
                publication: photoshoot.magazineName,
              },
            });
          }

          // News about controversy
          if (photoshoot.controversy > 60) {
            impacts.push({
              type: "NEWS_ADDED",
              payload: {
                id: rng.uuid("NWS"),
                headline: `${photoshoot.magazineName} Shoot Sparks Controversy`,
                description: `${talent.name}'s edgy photoshoot is dividing fans and critics alike.`,
                category: "talent",
                publication: "Page Six",
              },
            });
          }

          // Couple shoot news
          if (photoshoot.isCoupleShoot && photoshoot.coTalentIds.length > 0) {
            const coTalent = state.entities.talents?.[photoshoot.coTalentIds[0]];
            impacts.push({
              type: "NEWS_ADDED",
              payload: {
                id: rng.uuid("NWS"),
                headline: `Power Couple: ${talent.name} and ${coTalent?.name} on ${photoshoot.magazineName}`,
                description: `Hollywood's hottest couple poses together in an exclusive shoot.`,
                category: "talent",
                publication: photoshoot.magazineName,
              },
            });
          }
        }
      }
    }
  }

  // 3. Press tours for upcoming releases
  const projectsRecord = state.entities.projects || {};

  for (const id in projectsRecord) {
    const project = projectsRecord[id];

    // Release window check (2-6 weeks out)
    if (
      project.releaseWeek &&
      project.releaseWeek - state.week >= 2 &&
      project.releaseWeek - state.week <= 6
    ) {
      if (rng.next() < PRESS_TOUR_CHANCE) {
        // Gather attached talent via index
        const projectContracts = getContractsByProjectId(
          state.entities.contractsByProjectId,
          state.entities.contracts,
          project.id
        );
        const projectTalents: Talent[] = [];
        for (let i = 0; i < projectContracts.length; i++) {
          const t = state.entities.talents?.[projectContracts[i].talentId];
          if (t) projectTalents.push(t);
        }

        if (projectTalents.length > 0) {
          const tour = generatePressTour(project, projectTalents, state, rng);

          if (tour) {
            impacts.push({
              type: "PRESS_TOUR_CREATED",
              payload: {
                projectId: project.id,
                tour,
                notification: `Press tour launched for "${project.title}" with ${projectTalents.length} talents`,
              },
            });

            // Deduct cost
            impacts.push({
              type: "FUNDS_DEDUCTED",
              payload: { amount: tour.totalCost },
            });

            // News about tour
            impacts.push({
              type: "NEWS_ADDED",
              payload: {
                id: rng.uuid("NWS"),
                headline: `"${project.title}" Press Tour Kicks Off`,
                description: `The cast is hitting all the major talk shows and magazines to promote the upcoming release.`,
                category: "industry",
                publication: "Variety",
              },
            });
          }
        }
      }
    }
  }

  if (talentUpdates.length > 0) {
    impacts.push({ type: "TALENTS_BATCH_UPDATED", payload: { updates: talentUpdates } });
  }
  if (appearancesCreated.length > 0) {
    impacts.push({
      type: "TALK_SHOW_APPEARANCES_BATCH_CREATED",
      payload: { appearances: appearancesCreated },
    });
  }
  if (photoshootsCreated.length > 0) {
    impacts.push({
      type: "PHOTOSHOOTS_BATCH_CREATED",
      payload: { photoshoots: photoshootsCreated },
    });
  }

  return impacts;
}

/**
 * Get active press tours for a project
 */
export function getActivePressTours(projectId: string, state: GameState): PressTour[] {
  const marketing = state.relationships?.marketingPromotions;
  const activeTours = marketing?.activePressTours || {};
  const result: PressTour[] = [];

  for (const id in activeTours) {
    const tour = activeTours[id];
    if (tour.projectId === projectId) {
      result.push(tour);
    }
  }

  return result;
}

/**
 * Calculate buzz bonus from marketing activities
 */
export function calculateMarketingBuzz(
  projectId: string,
  state: GameState
): { buzzScore: number; viralMoments: number } {
  const marketing = state.relationships?.marketingPromotions;
  const appearances = marketing?.talkShowAppearances || {};

  let buzzScore = 0;
  let viralMoments = 0;

  for (const id in appearances) {
    const a = appearances[id];
    // Marketing buzz is ephemeral by design — only appearances inside the
    // retention memory window contribute. States migrated from pre-retention
    // saves can hold older records until the next prune pass.
    if (state.week - a.week > PROMOTION_MEMORY_WEEKS) continue;
    if (a.projectId === projectId) {
      if (a.viralMoment) {
        viralMoments++;
      }
      buzzScore += a.performance / 10;
    }
  }

  return { buzzScore, viralMoments };
}
