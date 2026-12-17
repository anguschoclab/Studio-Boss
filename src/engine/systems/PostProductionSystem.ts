import { GameState, StateImpact } from "@/engine/types";
import { RandomGenerator } from "@/engine/utils/rng";
import { getContractsByProjectId } from "../utils";
import { createScandal } from "./scandals/createScandal";

// Probability an auteur director publicly disowns the studio's sanitized cut
// when the film enters marketing — the public-facing consequence beat of the
// studio-edit decision (BUG-019: wired from the dead handleMarketingPhase).
const AUTEUR_DISOWN_CHANCE = 0.8;

// Default number of weeks a project spends in post-production
const DEFAULT_POST_PRODUCTION_WEEKS = 3;

// Probability of a director requesting a final cut each week
const DIRECTORS_CUT_REQUEST_CHANCE = 0.2;

// Probability of a ratings-board delay adding one extra week
const RATINGS_BOARD_DELAY_CHANCE = 0.1;

/**
 * Called weekly by WeekCoordinator.
 * Processes all projects currently in the 'post_production' state.
 *
 * Each week:
 *  - Decrements postProductionWeeksRemaining (defaulting to 3 if absent)
 *  - 20% chance: triggers DIRECTORS_CUT_AVAILABLE modal
 *  - 10% chance: ratings-board delays add 1 extra week
 *  - At 0 weeks remaining: transitions project to 'marketing' and emits a news headline
 */
export function tickPostProduction(state: GameState, rng: RandomGenerator): StateImpact[] {
  const impacts: StateImpact[] = [];

  // ⚡ The Framerate Fanatic: Replaced Object.values() with a direct for...in loop
  // to avoid O(N) array allocation overhead every tick for high-frequency state records.
  for (const projectId in state.entities.projects) {
    if (!Object.prototype.hasOwnProperty.call(state.entities.projects, projectId)) continue;
    const project = state.entities.projects[projectId];
    if (project.state !== "post_production") continue;

    const currentWeeksRemaining: number =
      project.postProductionWeeksRemaining ?? DEFAULT_POST_PRODUCTION_WEEKS;

    let weeksRemaining = currentWeeksRemaining;

    // ── Ratings-board delay (10%) ────────────────────────────────────────────
    if (rng.next() < RATINGS_BOARD_DELAY_CHANCE) {
      weeksRemaining += 1;

      impacts.push({
        type: "NEWS_ADDED",
        payload: {
          headline: `"${project.title}" faces ratings board delay`,
          description: `The ratings board has requested additional review time for "${project.title}", adding one week to post-production.`,
          category: "general",
        },
      });
    }

    // ── Director's cut request (20%) ─────────────────────────────────────────
    if (rng.next() < DIRECTORS_CUT_REQUEST_CHANCE && !project.directorsCutNotified) {
      impacts.push({
        type: "PROJECT_UPDATED",
        payload: {
          projectId: project.id,
          update: { directorsCutNotified: true },
        },
      });

      impacts.push({
        type: "DECISION_CREATED",
        payload: {
          decision: {
            id: `directors-cut-${project.id}`,
            type: "DIRECTORS_CUT_AVAILABLE",
            priority: 40,
            createdWeek: state.week,
            payload: { projectId: project.id, projectTitle: project.title },
          } as never,
        },
      });
    }

    // ── Decrement counter ────────────────────────────────────────────────────
    weeksRemaining = Math.max(0, weeksRemaining - 1);

    // ── Completion: transition to marketing ──────────────────────────────────
    if (weeksRemaining === 0) {
      impacts.push({
        type: "PROJECT_UPDATED",
        payload: {
          projectId: project.id,
          update: {
            state: "marketing",
            postProductionWeeksRemaining: 0,
            weeksInPhase: 0,
          },
        },
      });

      // ── Sanitized-cut consequence: the auteur disowns the film publicly ────
      // as the marketing machine spins up. Designed in the legacy marketing
      // phase handler but never wired; this is the real transition point.
      if (project.activeCut === "sanitized") {
        const projectContracts = getContractsByProjectId(
          state.entities.contractsByProjectId,
          state.entities.contracts || {},
          project.id
        );
        const directorContract = projectContracts.find((c) => c.role === "director");
        const director = directorContract
          ? state.entities.talents?.[directorContract.talentId]
          : undefined;
        if (
          director &&
          director.directorArchetype === "auteur" &&
          rng.next() < AUTEUR_DISOWN_CHANCE
        ) {
          impacts.push({
            type: "SCANDAL_ADDED",
            payload: {
              scandal: createScandal({
                rng,
                week: state.week,
                type: "director_speaks_out",
                talentId: director.id,
                severity: 70,
                weeksRemaining: 8,
                description: `Renowned director ${director.name} has publicly disowned the studio's "sanitized" cut of "${project.title}", claiming their creative vision was compromised for commercial gain.`,
              }),
            },
          });
          impacts.push({
            type: "PROJECT_UPDATED",
            payload: {
              projectId: project.id,
              update: { buzz: Math.max(0, (project.buzz || 0) - 15) },
            },
          });
        }
      }

      impacts.push({
        type: "NEWS_ADDED",
        payload: {
          headline: `"${project.title}" wraps post-production`,
          description: `"${project.title}" has completed post-production and is now entering the marketing phase.`,
          category: "general",
        },
      });
    } else {
      // Still in post-production — persist updated counter
      impacts.push({
        type: "PROJECT_UPDATED",
        payload: {
          projectId: project.id,
          update: {
            postProductionWeeksRemaining: weeksRemaining,
          },
        },
      });
    }
  }

  return impacts;
}
