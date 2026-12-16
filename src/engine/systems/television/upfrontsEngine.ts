import { GameState, StateImpact, SeriesProject } from "@/engine/types";
import { RandomGenerator } from "../../utils/rng";
import { isPlayerProject } from "../../utils/ownership";

export interface UpfrontResult {
  projectId: string;
  projectTitle: string;
  decision: "pickup" | "pass" | "limited_order";
  episodesOrdered?: number;
  notes: string;
}

/**
 * Upfronts — fired at week 20 each year.
 * Network buyers evaluate all in-development TV projects and issue pickup orders or passes.
 * Emits a DECISION_CREATED impact for the player to review decisions.
 */
export function runUpfronts(state: GameState, rng: RandomGenerator): StateImpact[] {
  const impacts: StateImpact[] = [];
  const results: UpfrontResult[] = [];
  let pickups = 0;

  // ⚡ The Framerate Fanatic: Refactored Object.values(), .filter(), and .map() into a single O(n) loop pass
  for (const key in state.entities.projects) {
    if (!Object.prototype.hasOwnProperty.call(state.entities.projects, key)) continue;
    const project = state.entities.projects[key];

    if (
      project.type === "SERIES" &&
      (project.state === "development" || project.state === "needs_greenlight") &&
      project.stage !== "pilot" &&
      // Player-facing event: rival-owned series are decided by their own plans.
      isPlayerProject(state, project)
    ) {
      const seriesProject = project as SeriesProject;
      const buzz = seriesProject.buzz ?? 50;
      const scriptHeat = seriesProject.scriptHeat ?? 50;
      const momentum = seriesProject.momentum ?? 50;
      const quality = buzz * 0.4 + scriptHeat * 0.3 + momentum * 0.3 + rng.range(-10, 10);

      let decision: UpfrontResult["decision"];
      let episodesOrdered: number | undefined;
      let notes: string;

      if (quality >= 70) {
        decision = "pickup";
        episodesOrdered =
          seriesProject.budgetTier === "low" ? rng.rangeInt(6, 10) : rng.rangeInt(8, 13);
        notes = `Strong buyer interest. Full series order of ${episodesOrdered} episodes.`;
      } else if (quality >= 45) {
        decision = "limited_order";
        episodesOrdered = rng.rangeInt(4, 7);
        notes = `Cautious interest. Limited order of ${episodesOrdered} episodes to prove concept.`;
      } else {
        decision = "pass";
        notes = `Networks passed. Project needs rework before resubmission.`;
      }

      const result: UpfrontResult = {
        projectId: seriesProject.id,
        projectTitle: seriesProject.title,
        decision,
        episodesOrdered,
        notes,
      };

      results.push(result);

      if (decision !== "pass") {
        pickups++;
        impacts.push({
          type: "PROJECT_UPDATED",
          payload: {
            projectId: result.projectId,
            update: {
              state: "production" as const,
              tvDetails: {
                ...seriesProject.tvDetails,
                episodesOrdered: result.episodesOrdered ?? 10,
                status: "IN_DEVELOPMENT",
              },
            },
          },
        });
      }
    }
  }

  if (results.length === 0) return impacts;

  // Player reviews pickup decisions — blocking, persisted canonically. The id
  // is week-keyed because each upfront season is a distinct decision.
  impacts.push({
    type: "DECISION_CREATED",
    payload: {
      decision: {
        id: `upfronts-${state.week}`,
        type: "UPFRONTS",
        payload: { results, week: state.week },
        createdWeek: state.week,
        priority: 30,
      } as never,
    },
  });

  // Add headline
  if (pickups > 0) {
    impacts.push({
      type: "NEWS_ADDED",
      payload: {
        id: `upfronts-${state.week}`,
        headline: `${state.studio.name} announces ${pickups} series pickup${pickups > 1 ? "s" : ""} at Upfronts`,
        description: `The studio secured orders at this season's upfront presentations.`,
        category: "development",
        publication: "Deadline",
      },
    });
  }

  return impacts;
}
