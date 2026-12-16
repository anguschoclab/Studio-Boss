import { GameState, StateImpact } from "@/engine/types";
import { RandomGenerator } from "../../utils/rng";
import { BardResolver } from "../bardResolver";
import { getContractsByProjectId } from "../../utils";

/**
 * Resolves one ambient industry chatter headline from the migrated Bard
 * archive corpus. Context is built from real game state — actual projects
 * in production, their contracted directors, high-draw talent, and rival
 * studios — so the trade press talks about the world the player is
 * actually playing in. Returns null when the category's context is missing
 * (e.g. no rivals exist yet).
 */
function generateChatterHeadline(
  state: GameState,
  rng: RandomGenerator
): { headline: string; category: import("@/engine/types").HeadlineCategory } | null {
  const roll = rng.next();
  const rivals = Object.values(state.entities.rivals || {});
  const projects = Object.values(state.entities.projects || {});
  const talents = Object.values(state.entities.talents || {});

  const projectsWithDirectors = projects.filter((proj) =>
    getContractsByProjectId(
      state.entities.contractsByProjectId,
      state.entities.contracts,
      proj.id
    ).some((c) => state.entities.talents[c.talentId]?.roles?.includes("director"))
  );
  const pool = projectsWithDirectors.length > 0 ? projectsWithDirectors : projects;
  const project = pool.length > 0 ? pool[Math.floor(rng.next() * pool.length)] : null;
  const director = project
    ? (() => {
        const dContract = getContractsByProjectId(
          state.entities.contractsByProjectId,
          state.entities.contracts,
          project.id
        ).find((c) => state.entities.talents[c.talentId]?.roles?.includes("director"));
        return dContract ? state.entities.talents[dContract.talentId] : undefined;
      })()
    : undefined;
  const highDraw = talents.filter((t) => (t.draw || 0) > 60);
  const actors = highDraw.filter((t) => t.roles?.includes("actor"));

  const context = {
    project: project?.title || "the upcoming tentpole",
    director: director?.name || "the director",
    actor:
      actors.length > 0 ? actors[Math.floor(rng.next() * actors.length)].name : "the lead star",
    actress:
      actors.length > 1 ? actors[Math.floor(rng.next() * actors.length)].name : "the co-star",
    pct: String(Math.floor(5 + rng.next() * 25)),
    genre: project?.genre || "sci-fi",
    budget: project ? Math.max(1, Math.round((project.budget || 0) / 1_000_000)) : 100,
  };

  if (roll < 0.35 && rivals.length > 0) {
    const rival = rivals[Math.floor(rng.next() * rivals.length)];
    return {
      headline: BardResolver.resolve({
        domain: "Industry",
        subDomain: "Rival",
        intensity: 50,
        context: { ...context, rival: rival.name },
        rng,
      }),
      category: "rival" as const,
    };
  }

  if (roll < 0.7 && project) {
    return {
      headline: BardResolver.resolve({
        domain: "Talent",
        subDomain: "Gossip",
        intensity: 50,
        context,
        rng,
      }),
      category: "talent" as const,
    };
  }

  return {
    headline: BardResolver.resolve({
      domain: "Market",
      subDomain: "Headline",
      intensity: 50,
      context,
      rng,
    }),
    category: "market" as const,
  };
}

/**
 * AI Decision Mapping to News API (Target C3).
 * Simulates the "Living World" by generating headlines based on AI state.
 */
export function tickWorldEvents(state: GameState, rng: RandomGenerator): StateImpact[] {
  const impacts: StateImpact[] = [];
  const projectsDict = state.entities.projects || {};

  // 1. Poison the Well: Genre Saturation
  for (const id in projectsDict) {
    if (Object.prototype.hasOwnProperty.call(projectsDict, id)) {
      const project = projectsDict[id];
      // "Just released" = released last week; weeksInPhase never advances past
      // release so the old check was unreachable.
      if (
        project.state === "released" &&
        project.releaseWeek != null &&
        state.week - project.releaseWeek === 1
      ) {
        if (rng.next() < 0.25) {
          impacts.push({
            type: "NEWS_ADDED",
            payload: {
              headline: `MARKET SATURATION: The success of ${project.title} has flooded the ${project.genre} market.`,
              description: `Analysts are warning of potential genre fatigue in the ${project.genre} space following the blockbuster debut of "${project.title}".`,
            },
          });
        }
      }
    }
  }

  // 2. Star Meter & Talent Momentum
  const talentsMap = state.entities.talents || {};
  for (const talentId in talentsMap) {
    const talent = talentsMap[talentId];
    if (talent.momentum > 85 && rng.next() < 0.1) {
      impacts.push({
        type: "NEWS_ADDED",
        payload: {
          headline: `STAR RISING: Agents report massive demand for ${talent.name} after a breakout season.`,
          description: `Industry insiders are calling ${talent.name} the "one to watch" as demand for the star hits an all-time high.`,
        },
      });
    }
  }

  // 3. Ambient industry chatter: the trade press talks about the world
  // from the migrated archive corpus. 1-2 headlines most weeks, always
  // seeded through the pipeline rng.
  const chatterCount = 1 + Math.floor(rng.next() * 2);
  for (let i = 0; i < chatterCount; i++) {
    if (rng.next() < 0.65) {
      const chatter = generateChatterHeadline(state, rng);
      if (chatter) {
        impacts.push({
          type: "NEWS_ADDED",
          payload: {
            headline: chatter.headline,
            description: chatter.headline,
            category: chatter.category,
          },
        });
      }
    }
  }

  return impacts;
}
