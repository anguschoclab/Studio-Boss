import { GameState, Project, StateImpact } from "@/engine/types";
import { RandomGenerator } from "../../utils/rng";
import { BardResolver } from "../bardResolver";
import { AWARDS_CALENDAR, AWARD_CONFIGS } from "../../data/awards.data";
import { calculateNominationWeight } from "./NominationCalculator";
import { computeAwardBoosts, awardMultiplierForTalent, isPrestigeAwardBody } from "./AwardBoosts";
import { getContractsByProjectId } from "@/engine/utils";

export function runAwardsCeremony(
  state: GameState,
  currentWeek: number,
  year: number,
  rng: RandomGenerator
): StateImpact[] {
  const impacts: StateImpact[] = [];
  const weekOfYear = currentWeek % 52 === 0 ? 52 : currentWeek % 52;
  const bodiesThisWeek = AWARDS_CALENDAR[weekOfYear] || [];
  if (bodiesThisWeek.length === 0) return [];

  const configsThisWeek = AWARD_CONFIGS.filter((config) => bodiesThisWeek.includes(config.body));
  if (configsThisWeek.length === 0) return [];

  const eligibleFilm: Project[] = [];
  const eligibleTv: Project[] = [];

  // ⚡ Bolt: Populate all eligible projects from releasedProjectIds index, avoiding full scan
  const releasedIds = state.entities.releasedProjectIds;
  for (let i = 0; i < releasedIds.length; i++) {
    const p = state.entities.projects[releasedIds[i]];
    if (!p || p.releaseWeek === null || p.releaseWeek <= currentWeek - 52) continue;

    const formatMatch = (p.format || "").toLowerCase();
    if (formatMatch === "film") eligibleFilm.push(p);
    else if (formatMatch === "tv" || formatMatch === "series") eligibleTv.push(p);
  }

  const rivalsMap = state.entities.rivals || {};

  if (eligibleFilm.length === 0 && eligibleTv.length === 0) return [];

  const newAwards: import("@/engine/types").Award[] = [];

  for (const config of configsThisWeek) {
    let candidates: Project[];
    const isTvCategory =
      config.category.toLowerCase().includes("tv") ||
      config.category.toLowerCase().includes("series");

    if (isTvCategory) candidates = eligibleTv;
    else candidates = eligibleFilm;

    if (candidates.length === 0) continue;

    let bestProject = candidates[0];
    let bestScore = -1;

    for (let i = 0; i < candidates.length; i++) {
      const p = candidates[i];

      if (config.evaluator && !config.evaluator(p)) continue;

      const projectContracts = getContractsByProjectId(
        state.entities.contractsByProjectId,
        state.entities.contracts,
        p.id
      );
      const attachedTalent = projectContracts
        .map((c) => state.entities.talents[c.talentId])
        .filter(Boolean);

      const refinedWeight = calculateNominationWeight(p, attachedTalent, p.buzz * 0.1);

      const randomFactor = rng.range(0.8, 1.2);
      const score = refinedWeight * randomFactor;

      if (score > bestScore) {
        bestScore = score;
        bestProject = p;
      }
    }

    if (bestScore > 0) {
      const isWin = bestScore > 50;
      const prestigeGain = isWin ? 15 : 3;

      // ⚡ Bolt: Use direct rival record lookup via ownerId, eliminating intermediate Map
      const rival = bestProject.ownerId ? rivalsMap[bestProject.ownerId] || null : null;
      const isPlayer = bestProject.ownerId === state.studio.id;

      const award = {
        id: rng.uuid("AWD"),
        projectId: bestProject.id,
        name: config.category,
        category: config.category,
        body: config.body,
        status: (isWin ? "won" : "nominated") as import("@/engine/types").AwardStatus,
        year,
      };
      // Collected here and written once after the loop — per-award impacts
      // would each write `[...base, award]` against the same base state and
      // overwrite each other when applied, dropping all but the last award.
      newAwards.push(award);

      // Career impact: nominations and wins permanently boost the attached
      // talent who actually earned them (role-matched categories boost
      // qualifying talent fully; general categories lift everyone partially).
      const winnerContracts = getContractsByProjectId(
        state.entities.contractsByProjectId,
        state.entities.contracts,
        bestProject.id
      );
      const isPrestigeBody = isPrestigeAwardBody(config.body);
      for (const contract of winnerContracts) {
        const talent = state.entities.talents[contract.talentId];
        if (!talent) continue;
        const categoryMultiplier = awardMultiplierForTalent(talent, award);
        if (categoryMultiplier === 0) continue;

        const boosts = computeAwardBoosts(talent, award, categoryMultiplier, isPrestigeBody);
        const nextPrestige = Math.max(
          0,
          Math.min(99, (talent.prestige || 50) + boosts.prestigeBoost)
        );
        impacts.push({
          type: "TALENT_UPDATED",
          payload: {
            talentId: talent.id,
            update: {
              prestige: nextPrestige,
              draw: Math.max(0, Math.min(100, (talent.draw || 0) + boosts.drawBoost)),
              fee: Math.round(
                Math.max(10_000, Math.min(75_000_000, (talent.fee || 0) * boosts.feeMultiplier))
              ),
              psychology: {
                ...talent.psychology,
                ego: Math.max(
                  1,
                  Math.min(100, (talent.psychology?.ego || 50) + boosts.egoBoost)
                ),
              },
              ...(nextPrestige > (talent.legacyPrestige || 0) && {
                legacyPrestige: Math.min(90, nextPrestige),
              }),
            },
          },
        });
      }

      if (isPlayer) {
        impacts.push({ type: "PRESTIGE_CHANGED", payload: { amount: prestigeGain } });
      } else if (rival) {
        const update: Partial<import("@/engine/types").RivalStudio> = {};
        if (isWin) {
          update.lastAwardWin = currentWeek;
        }
        impacts.push({
          type: "RIVAL_UPDATED",
          payload: {
            rivalId: rival.id,
            update,
            deltas: { prestige: prestigeGain },
          },
        });
      }

      if (isWin) {
        impacts.push({
          type: "NEWS_ADDED",
          payload: {
            headline: `AWARDS: ${bestProject.title}`,
            description: BardResolver.resolve({
              domain: "Industry",
              subDomain: "Award",
              intensity: isWin ? 90 : 30,
              context: { project: bestProject.title, body: config.body, category: config.category },
              rng,
            }),
            category: "awards",
            projectId: bestProject.id,
          },
        });
      }
    }
  }

  if (newAwards.length > 0) {
    impacts.push({
      type: "INDUSTRY_UPDATE",
      payload: {
        update: {
          // industry.awards is Award[] — single appended write for the whole
          // ceremony batch.
          "industry.awards": [...(state.industry.awards || []), ...newAwards],
        },
        // New-ceremony awards ride along for the modal bridge — the state
        // handler ignores payload fields outside `update`.
        newAwards,
      },
    });
  }

  return impacts;
}
