import { GameState, Rumor, StateImpact } from "@/engine/types";
import { RandomGenerator } from "../../utils/rng";

const TALENT_RUMOR_TEXTS = (name: string) => [
  `${name} reportedly demanding unprecedented back-end points on next project.`,
  `Sources say ${name} is extremely difficult to work with on set.`,
  `${name} is secretly looking to direct their next feature.`,
];

const RIVAL_RUMOR_TEXTS = (name: string) => [
  `${name} is allegedly facing severe cash flow issues.`,
  `Word around town is ${name} is preparing a monumental buyout offer.`,
  `Exec shakeups expected soon at ${name}.`,
];

function pickKey(keys: string[], rng: RandomGenerator): string | undefined {
  if (keys.length === 0) return undefined;
  return keys[Math.floor(rng.next() * keys.length)];
}

/**
 * Advances the industry rumor lifecycle by one week: resolves due rumors into
 * confirmed/debunked trade headlines, expires stale resolved rumors, and
 * occasionally seeds a new rumor about live talent, rivals, or projects.
 *
 * Canonical pipe-and-filter implementation: all randomness flows through the
 * per-tick seeded generator and the result is a typed impact.
 */
export function advanceRumors(state: GameState, week: number, rng: RandomGenerator): StateImpact[] {
  const newsEvents: import("../../types/engine.types").NewsEvent[] = [];
  const currentRumors = state.industry?.rumors || [];
  const updatedRumors: Rumor[] = [];

  for (const r of currentRumors) {
    if (!r.resolved && week >= (r.resolutionWeek || week)) {
      if (r.truthful) {
        newsEvents.push({
          id: rng.uuid("HL"),
          week,
          category: "rumor",
          headline: `CONFIRMED: ${r.text}`,
          description: "",
          type: "STUDIO_EVENT",
          publication: "Variety",
        });
      } else {
        newsEvents.push({
          id: rng.uuid("HL"),
          week,
          category: "rumor",
          headline: `DEBUNKED: Previous rumors regarding ${r.text.toLowerCase()} turn out to be false.`,
          description: "",
          type: "STUDIO_EVENT",
          publication: "The Hollywood Reporter",
        });
      }
      updatedRumors.push({ ...r, resolved: true });
    } else if (!r.resolved || week - r.week <= 4) {
      updatedRumors.push(r);
    }
  }

  const activeCount = updatedRumors.reduce((n, r) => n + (r.resolved ? 0 : 1), 0);
  if (rng.next() < 0.05 && activeCount < 3) {
    const isTrue = rng.next() > 0.5;
    const subjects = ["talent", "rival", "project"] as const;
    const category = subjects[Math.floor(rng.next() * subjects.length)];

    let text = "Unnamed studio in talks for a massive merger.";

    const talents = state.entities.talents || {};
    const rivals = state.entities.rivals || {};
    const projects = state.entities.projects || {};

    if (category === "talent") {
      const key = pickKey(Object.keys(talents), rng);
      const talent = key ? talents[key] : undefined;
      if (talent) {
        const texts = TALENT_RUMOR_TEXTS(talent.name);
        text = texts[Math.floor(rng.next() * texts.length)];
      }
    } else if (category === "rival") {
      const key = pickKey(Object.keys(rivals), rng);
      const rival = key ? rivals[key] : undefined;
      if (rival) {
        const texts = RIVAL_RUMOR_TEXTS(rival.name);
        text = texts[Math.floor(rng.next() * texts.length)];
      }
    } else {
      const key = pickKey(Object.keys(projects), rng);
      const project = key ? projects[key] : undefined;
      if (project) {
        text =
          project.state === "production"
            ? `Production on "${project.title}" is rumored to be wildly over budget.`
            : `Early test screenings for "${project.title}" are supposedly disastrous.`;
      }
    }

    const rumor: Rumor = {
      id: rng.uuid("RUM"),
      text,
      week,
      category,
      truthful: isTrue,
      resolved: false,
      resolutionWeek: week + rng.rangeInt(2, 6),
    };

    updatedRumors.push(rumor);

    newsEvents.push({
      id: rng.uuid("HL"),
      week,
      category: "rumor",
      headline: `RUMOR: ${text}`,
      description: "",
      type: "STUDIO_EVENT",
      publication: "Deadline",
    });
  }

  return [
    {
      type: "INDUSTRY_RUMORS_UPDATED",
      payload: { rumors: updatedRumors },
    },
    ...newsEvents.map((payload): import("../../types/state.types").StateImpact => ({
      type: "NEWS_ADDED",
      payload,
    })),
  ];
}
