import { GameState, FestivalSubmission, AwardBody } from "@/engine/types";
import { randRange, generateId } from "../../utils";
import { StateImpact } from "../../types/state.types";

export interface Festival {
  body: AwardBody;
  name: string;
  weeks: number[];
  cost: number;
  prestigeNeeded: number;
  buzzReward: number;
}

export const FESTIVALS: Festival[] = [
  {
    body: "Sundance Film Festival",
    name: "Sundance",
    weeks: [3, 4],
    cost: 25000,
    prestigeNeeded: 40,
    buzzReward: 30,
  },
  {
    body: "Cannes Film Festival",
    name: "Cannes",
    weeks: [20, 21],
    cost: 50000,
    prestigeNeeded: 60,
    buzzReward: 50,
  },
  {
    body: "Venice Film Festival",
    name: "Venice",
    weeks: [35, 36],
    cost: 50000,
    prestigeNeeded: 70,
    buzzReward: 40,
  },
  {
    body: "Berlin International Film Festival",
    name: "Berlinale",
    weeks: [8, 9],
    cost: 35000,
    prestigeNeeded: 50,
    buzzReward: 35,
  },
];

export const FESTIVAL_BY_BODY = new Map<AwardBody, Festival>(FESTIVALS.map((f) => [f.body, f]));

export function submitToFestival(
  state: GameState,
  projectId: string,
  festivalBody: AwardBody
): StateImpact[] | null {
  const fest = FESTIVAL_BY_BODY.get(festivalBody);
  const project = state.entities.projects[projectId];

  if (!fest || !project || state.finance.cash < fest.cost) return null;

  if (project.state === "development" || project.state === "pitching") return null;

  const submission: FestivalSubmission = {
    id: generateId("SUB"),
    projectId,
    festivalBody,
    status: "submitted",
    buzzGain: 0,
    week: state.week,
  };

  return [
    { type: "FUNDS_CHANGED", payload: { amount: -fest.cost } },
    {
      type: "FESTIVAL_SUBMISSIONS_UPDATED",
      payload: { submissions: [...(state.industry.festivalSubmissions || []), submission] },
    },
    {
      type: "NEWS_ADDED",
      payload: {
        id: generateId("HL"),
        week: state.week,
        category: "awards" as const,
        headline: `"${project.title}" officially submitted for consideration at ${fest.name}.`,
        description: "",
        type: "STUDIO_EVENT",
      },
    },
  ];
}

export function resolveFestivals(state: GameState): StateImpact[] {
  if (!state.industry.festivalSubmissions || state.industry.festivalSubmissions.length === 0)
    return [];

  const impacts: StateImpact[] = [];
  let prestigeGain = 0;

  const updatedSubmissions: FestivalSubmission[] = [];

  for (const sub of state.industry.festivalSubmissions) {
    if (sub.status !== "submitted") {
      updatedSubmissions.push(sub);
      continue;
    }

    const fest = FESTIVAL_BY_BODY.get(sub.festivalBody);
    if (!fest) {
      updatedSubmissions.push(sub);
      continue;
    }

    if (fest.weeks.includes(state.week % 52 || 52)) {
      const project = state.entities.projects[sub.projectId];
      if (!project) {
        updatedSubmissions.push(sub);
        continue;
      }

      const baseChance = (project.reviewScore || 50) + state.studio.prestige * 0.5;
      const isAccepted = baseChance > fest.prestigeNeeded + randRange(-20, 20);

      if (isAccepted) {
        impacts.push({
          type: "PROJECT_UPDATED",
          payload: {
            projectId: sub.projectId,
            update: { buzz: Math.min(100, project.buzz + fest.buzzReward) },
          },
        });
        prestigeGain += 2;

        impacts.push({
          type: "NEWS_ADDED",
          payload: {
            id: generateId("HL"),
            week: state.week,
            category: "awards" as const,
            headline: `Massive buzz out of ${fest.name} as "${project.title}" premieres to standing ovation!`,
            description: "",
            type: "STUDIO_EVENT",
          },
        });

        updatedSubmissions.push({ ...sub, status: "selected" as const, buzzGain: fest.buzzReward });
      } else {
        updatedSubmissions.push({ ...sub, status: "rejected" as const });
      }
    } else {
      updatedSubmissions.push(sub);
    }
  }

  if (prestigeGain !== 0) {
    impacts.push({ type: "PRESTIGE_CHANGED", payload: { amount: prestigeGain } });
  }
  impacts.push({
    type: "FESTIVAL_SUBMISSIONS_UPDATED",
    payload: {
      submissions: updatedSubmissions.filter(
        (s) => s.status !== "rejected" || state.week - s.week < 12
      ),
    },
  });
  return impacts;
}
