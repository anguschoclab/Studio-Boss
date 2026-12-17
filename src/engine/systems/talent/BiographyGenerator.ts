import { GameState, StateImpact, Talent, CareerTrajectory, TalentPersonality } from "../../types";
import { RandomGenerator } from "../../utils/rng";
import { Clique } from "../../types/clique.types";
import { TalentRelationship } from "../../types/relationship.types";

/**
 * Biography Generator System
 * Auto-generates and updates talent biographies based on life events,
 * relationships, cliques, breakouts, and career trajectory.
 */

/**
 * Generate TV recommendations section
 */
function generateTVRecommendationsSection(talent: Talent, state: GameState): string | null {
  const tvRecommendations = state.tvRecommendations?.recommendations || {};

  // ⚡ Bolt: Replaced Object.values().filter() with a for...in loop tracking the top match directly
  let topRecommendation = null;
  for (const key in tvRecommendations) {
    const r = tvRecommendations[key];
    if (r.talentId === talent.id && r.expiresWeek > state.week && !r.accepted) {
      if (!topRecommendation || r.matchScore > topRecommendation.matchScore) {
        topRecommendation = r;
      }
    }
  }

  if (!topRecommendation) return null;

  const parts: string[] = [];

  parts.push(
    `Considered a strong fit for ${topRecommendation.roleType.replace("_", " ")} roles in ${topRecommendation.family.replace(/_/g, " ")} series.`
  );

  if (topRecommendation.matchScore > 75) {
    parts.push(`Excellent match for ${topRecommendation.releaseModel} release series.`);
  }

  if (topRecommendation.suggestedShowTitles.length > 0) {
    parts.push(
      `Potential projects include ${topRecommendation.suggestedShowTitles.slice(0, 2).join(" and ")}.`
    );
  }

  return parts.join(" ");
}

/**
 * Generate a comprehensive biography for a talent
 */
export function generateBiography(talent: Talent, state: GameState, rng: RandomGenerator): string {
  const sections: string[] = [];

  // Opening: Basic info
  sections.push(generateOpening(talent, rng));

  // Career Summary
  sections.push(generateCareerSummary(talent, state));

  // Relationships
  const relationshipSection = generateRelationshipsSection(talent, state);
  if (relationshipSection) sections.push(relationshipSection);

  // Personal Life (family, children)
  const personalSection = generatePersonalSection(talent, state);
  if (personalSection) sections.push(personalSection);

  // Recent Events
  const recentSection = generateRecentEventsSection(talent, state);
  if (recentSection) sections.push(recentSection);

  // TV Role Recommendations
  const tvSection = generateTVRecommendationsSection(talent, state);
  if (tvSection) sections.push(tvSection);

  // Personality/Work Style
  sections.push(generatePersonalitySection(talent));

  return sections.join(" ");
}

/**
 * Generate opening paragraph
 */
function generateOpening(talent: Talent, rng: RandomGenerator): string {
  const age = talent.demographics?.age || 30;
  const ageBracket = age < 30 ? "rising" : age < 50 ? "established" : "veteran";
  const role = talent.role || "performer";
  const tier =
    talent.tier === "A_LIST"
      ? "A-list"
      : talent.tier === "B_LIST"
        ? "respected"
        : talent.tier === "C_LIST"
          ? "working"
          : "up-and-coming";

  const openers = [
    `${talent.name} is a ${ageBracket} ${tier} ${role} in Hollywood, currently ${age} years old.`,
    `At ${age}, ${talent.name} has become one of the industry's ${ageBracket} ${tier} ${role}s.`,
    `${talent.name}, ${age}, is a ${tier} talent known for their work as a ${role}.`,
  ];

  return openers[Math.floor(rng.next() * openers.length)];
}

/**
 * Generate career summary
 */
function generateCareerSummary(talent: Talent, state: GameState): string {
  const parts: string[] = [];

  // Star meter/prestige
  const starMeter = talent.starMeter || 50;
  const prestige = talent.prestige || 50;
  void prestige;

  if (starMeter > 80) {
    parts.push(
      `Currently at the peak of their fame with a Star Meter of ${starMeter}, they are one of the most sought-after talents in the industry.`
    );
  } else if (starMeter > 60) {
    parts.push(`With a solid Star Meter of ${starMeter}, they maintain steady industry relevance.`);
  } else if (starMeter < 30) {
    parts.push(`Currently experiencing a quieter period in their career with lower visibility.`);
  }

  // Breakout status
  const isBreakout = talent.isBreakout;
  if (isBreakout) {
    const breakoutStars = state.relationships?.discovery?.breakoutStars || {};

    // ⚡ Bolt: Replaced Object.values().filter() with a single short-circuiting for...in loop
    let breakout = null;
    for (const key in breakoutStars) {
      const b = breakoutStars[key];
      if (b.talentId === talent.id) {
        breakout = b;
        break;
      }
    }

    if (breakout) {
      parts.push(
        `Recently broke out as a major star, jumping ${breakout.starMeterJump} points in Star Meter following their breakout performance.`
      );
    }
  }

  // Awards
  const awards = talent.awards || [];
  if (awards.length > 0) {
    const majorWins = awards.filter((a) => a.status === "won").length;
    if (majorWins > 0) {
      parts.push(
        `An acclaimed talent with ${majorWins} major award${majorWins > 1 ? "s" : ""} to their name.`
      );
    }
  }

  // Career trajectory
  if (talent.careerTrajectory) {
    const trajectoryDescriptions: Record<CareerTrajectory, string> = {
      rising: "Their career is on a clear upward trajectory.",
      peak: "Currently at the absolute height of their power and influence.",
      plateau: "They have maintained consistent success over the years.",
      declining: "Recently facing career challenges but with potential for a comeback.",
      resurgent: "Experiencing a significant return to form after a quiet period.",
      comeback: "In the midst of an impressive career resurgence.",
    } as Record<CareerTrajectory, string>;
    parts.push((trajectoryDescriptions as Record<string, string>)[talent.careerTrajectory]);
  }

  return parts.filter((p) => p).join(" ");
}

/**
 * Generate relationships section
 */
function generateRelationshipsSection(talent: Talent, state: GameState): string | null {
  const rels = state.relationships?.relationships || {};
  const relationships = [];

  // ⚡ Bolt: Replaced Object.values().filter() with a single for...in loop
  for (const key in rels) {
    const r = rels[key];
    if (r.talentAId === talent.id || r.talentBId === talent.id) {
      relationships.push(r);
    }
  }

  if (relationships.length === 0) return null;

  const parts: string[] = [];

  // Romantic relationships
  const romances = relationships.filter((r) => r.type === "romantic");
  if (romances.length > 0) {
    const currentRomance = romances.find((r) => r.strength > 50); // Strong relationship
    if (currentRomance) {
      const partnerId =
        currentRomance.talentAId === talent.id
          ? currentRomance.talentBId
          : currentRomance.talentAId;
      const partner = state.entities.talents?.[partnerId];
      if (partner) {
        parts.push(`Currently in a high-profile relationship with ${partner.name}.`);
      }
    }
  }

  // Famous friends
  const friends = relationships.filter((r) => r.type === "friend" && r.strength > 30);
  if (friends.length > 0) {
    const friendNames = friends
      .slice(0, 2)
      .map((r) => {
        const friendId = r.talentAId === talent.id ? r.talentBId : r.talentAId;
        return state.entities.talents?.[friendId]?.name;
      })
      .filter(Boolean);

    if (friendNames.length > 0) {
      parts.push(`Known to be close friends with ${friendNames.join(" and ")}.`);
    }
  }

  // Rivals
  const rivals = relationships.filter((r) => r.type === "rival");
  if (rivals.length > 0) {
    const rivalNames = rivals
      .slice(0, 2)
      .map((r) => {
        const rivalId = r.talentAId === talent.id ? r.talentBId : r.talentAId;
        return state.entities.talents?.[rivalId]?.name;
      })
      .filter(Boolean);

    if (rivalNames.length > 0) {
      parts.push(`Has a well-documented rivalry with ${rivalNames.join(" and ")}.`);
    }
  }

  // Clique membership
  const memberCliqueMap = state.relationships?.cliques?.memberCliqueMap || {};
  const cliqueIds = memberCliqueMap[talent.id] || [];
  if (cliqueIds.length > 0) {
    const cliques = state.relationships?.cliques?.cliques || {};
    const cliqueNames = cliqueIds
      .map((id: string) => (cliques[id] as Clique)?.name)
      .filter(Boolean);

    if (cliqueNames.length > 0) {
      parts.push(`Member of the exclusive Hollywood group "${cliqueNames[0]}"."`);
    }
  }

  return parts.length > 0 ? parts.join(" ") : null;
}

/**
 * Generate personal life section
 */
function generatePersonalSection(talent: Talent, state: GameState): string | null {
  const parts: string[] = [];

  // Nepo baby
  if (talent.isNepoBaby && talent.parentIds && talent.parentIds.length > 0) {
    const parent = state.entities.talents?.[talent.parentIds[0]];
    if (parent) {
      parts.push(
        `The ${talent.demographics?.gender === "FEMALE" ? "daughter" : "son"} of acclaimed ${parent.role} ${parent.name}, they entered the industry with significant family connections.`
      );
    }
  }

  // Spouse
  if (talent.spouseId) {
    const spouse = state.entities.talents?.[talent.spouseId];
    if (spouse) {
      parts.push(`Married to fellow industry professional ${spouse.name}.`);
    }
  }

  // Children
  if (talent.childIds && talent.childIds.length > 0) {
    const childCount = talent.childIds.length;
    parts.push(
      `Parent to ${childCount} ${childCount === 1 ? "child" : "children"} in the industry.`
    );
  }

  return parts.length > 0 ? parts.join(" ") : null;
}

/**
 * Generate recent events section
 */
function generateRecentEventsSection(talent: Talent, state: GameState): string | null {
  const parts: string[] = [];

  // Breakout star status
  const isBreakout = talent.isBreakout;
  if (isBreakout) {
    const breakoutStars = state.relationships?.discovery?.breakoutStars || {};
    let hasBreakout = false;

    // ⚡ Bolt: Replaced Object.values().filter() with a single short-circuiting for...in loop
    for (const key in breakoutStars) {
      const b = breakoutStars[key];
      if (b.talentId === talent.id && b.hypeWeeksRemaining > 0) {
        hasBreakout = true;
        break;
      }
    }

    if (hasBreakout) {
      parts.push(`Currently experiencing breakout star status with intense media attention.`);
    }
  }

  // Recent scandal
  // ⚡ Bolt: Replaced array filter() with some() to avoid intermediate array allocation
  const hasScandal = (state.industry?.scandals || []).some(
    (s) => s.talentId === talent.id && s.weeksRemaining > 0
  );

  if (hasScandal) {
    parts.push(`Recently navigated through personal challenges that captured public attention.`);
  }

  // Medical leave
  if (talent.onMedicalLeave) {
    parts.push(`Currently taking time away from the spotlight for personal health.`);
  }

  return parts.length > 0 ? parts.join(" ") : null;
}

/**
 * Generate personality section
 */
function generatePersonalitySection(talent: Talent): string {
  const personality = talent.personality;
  if (!personality) return "";

  const descriptions: Partial<Record<TalentPersonality, string>> = {
    charismatic: "Known for their magnetic screen presence and ability to light up any set.",
    difficult:
      "Their intense dedication to craft sometimes creates on-set tension, but yields powerful results.",
    perfectionist:
      "A meticulous artist who demands excellence from themselves and their collaborators.",
    collaborative:
      "Prized for their team-first attitude and ability to elevate everyone around them.",
    method:
      "A dedicated practitioner of method acting, staying in character throughout production.",
    pragmatic: "Known for a professional, no-nonsense approach to the business of acting.",
    artistic: "Driven by creative vision and artistic integrity over commercial concerns.",
    commercial: "A reliable box-office draw with a keen sense for market appeal.",
    loyal: "Valued for their long-standing industry relationships and loyalty to collaborators.",
    ambitious: "Consistently pushing for bigger roles and greater industry influence.",
  };

  return (descriptions as Record<string, string>)[personality as string] || "";
}

/**
 * Main biography tick - updates bios weekly
 *
 * ⚡ Bolt Optimization: Pre-groups relationship/clique/scandal talent IDs into Sets
 * for O(1) lookup per talent, and uses for...in to avoid intermediate array allocations
 * from Object.values().
 */
/** Regeneration time-slicing modulus — each triggered talent refreshes at
 * most once per this many weeks. 4 bounds the measured hot spot to ~1/4 of
 * its pre-slicing cost while keeping pool prose fresh within a game-month. */
export const BIO_REGENERATION_SLICES = 4;

/** Shared prefix of every scandal-prose variant (canonical + event-driven) —
 * the content-driven trigger keys on its presence in the current bio. */
const SCANDAL_PROSE_MARKER = "Recently navigated through";

/** Deterministic non-cryptographic string hash (FNV-1a style) — stable across
 * runs for the same id, used only for slice assignment, never for identity. */
function hashString(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export function tickBiographyGenerator(state: GameState, rng: RandomGenerator): StateImpact[] {
  const impacts: StateImpact[] = [];
  const bioUpdates: { talentId: string; update: Partial<Talent> }[] = [];
  const talents = state.entities.talents || {};

  // Pre-group recent relationship talent IDs into a Set for O(1) lookup
  const recentRelTalentIds = new Set<string>();
  const relationships = state.relationships?.relationships || {};
  for (const key in relationships) {
    if (Object.prototype.hasOwnProperty.call(relationships, key)) {
      const r = relationships[key] as TalentRelationship;
      if (r.formedWeek > state.week - 4) {
        recentRelTalentIds.add(r.talentAId);
        recentRelTalentIds.add(r.talentBId);
      }
    }
  }

  // Pre-group recent clique member IDs into a Set for O(1) lookup
  const recentCliqueMemberIds = new Set<string>();
  const cliques = state.relationships?.cliques?.cliques || {};
  for (const key in cliques) {
    if (Object.prototype.hasOwnProperty.call(cliques, key)) {
      const c = cliques[key] as Clique;
      if (c.formedWeek > state.week - 4 && c.members) {
        for (const memberId of c.members) {
          recentCliqueMemberIds.add(memberId);
        }
      }
    }
  }

  // Pre-group active scandal talent IDs into a Set for O(1) lookup
  const activeScandalTalentIds = new Set<string>();
  const scandals = state.industry?.scandals || [];
  for (const s of scandals) {
    if (s.weeksRemaining > 0) {
      activeScandalTalentIds.add(s.talentId);
    }
  }

  for (const key in talents) {
    if (!Object.prototype.hasOwnProperty.call(talents, key)) continue;
    const talent = talents[key];

    // Only update bio if significant events occurred or bio is empty/default
    const currentBio = talent.bio || "";
    const isDefaultBio = currentBio.includes("Tier") && currentBio.includes("is a");

    // Check for triggers that warrant bio update. The scandal trigger is
    // content-driven rather than duration-driven: regeneration fires only
    // when the bio does not already reflect the current scandal state —
    // once at onset (line absent, scandal active) and once at resolution
    // (line present, scandal expired, so the stale prose clears). Measured
    // driver of the largest steady-state system cost: duration-driven
    // triggering regenerated ~27% of the pool (690/2,504 scandal-active
    // talents at week 26) quarter-weekly, and each regeneration during a
    // scandal's interior produced byte-identical scandal prose anyway.
    const hasActiveScandal = activeScandalTalentIds.has(talent.id);
    const bioReflectsScandal = currentBio.includes(SCANDAL_PROSE_MARKER);
    const scandalMismatch = hasActiveScandal !== bioReflectsScandal;
    const shouldUpdate =
      isDefaultBio ||
      Boolean(talent.isBreakout) ||
      recentRelTalentIds.has(talent.id) ||
      recentCliqueMemberIds.has(talent.id) ||
      scandalMismatch;

    // Time-sliced regeneration (Phase 7 perf): prose flavor text for pool
    // talent does not need weekly refresh. Measured cost pre-slicing was
    // ~37ms/tick (542 regenerations × 0.046ms prose generation at the full
    // 2,500-talent pool) — the single largest steady-state hot spot. Each
    // talent is now eligible every BIO_REGENERATION_SLICES-th week, selected
    // by a deterministic hash of its stable id plus the canonical week — no
    // rng consumed, starvation-free, identical across save/load and replay.
    // Empty/default bios always regenerate immediately (first impression).
    if (shouldUpdate) {
      const eligibleNow =
        isDefaultBio ||
        currentBio.length === 0 ||
        (hashString(talent.id) + state.week) % BIO_REGENERATION_SLICES === 0;
      if (!eligibleNow) continue;

      const newBio = generateBiography(talent, state, rng);

      if (newBio !== currentBio) {
        bioUpdates.push({ talentId: talent.id, update: { bio: newBio } });
      }
    }
  }

  // One batched impact for the whole pass — biography refreshes can touch a
  // large fraction of the pool, and per-entity fan-out cloned the entire
  // talents map per update.
  if (bioUpdates.length > 0) {
    impacts.push({ type: "TALENTS_BATCH_UPDATED", payload: { updates: bioUpdates } });
  }

  return impacts;
}

/**
 * Generate a brief bio update for a specific event
 */
export function generateEventBioUpdate(
  talent: Talent,
  eventType: "breakout" | "relationship" | "clique" | "award" | "scandal",
  eventData: { type?: string; status?: string; partnerName?: string; cliqueName?: string },
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  state: GameState
): string {
  const currentBio = talent.bio || "";

  switch (eventType) {
    case "breakout":
      return `${currentBio} Recently skyrocketed to fame as Hollywood's newest breakout sensation.`;

    case "relationship":
      if (eventData.type === "romantic" && eventData.status === "active") {
        return `${currentBio} Currently in a high-profile relationship with ${eventData.partnerName}.`;
      }
      return currentBio;

    case "clique":
      return `${currentBio} Member of the exclusive Hollywood group "${eventData.cliqueName}".`;

    case "award":
      return `${currentBio} Award-winning talent with recent recognition for excellence.`;

    case "scandal":
      return `${currentBio} Recently navigated through public challenges with resilience.`;

    default:
      return currentBio;
  }
}
