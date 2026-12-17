import { GameState } from "@/engine/types";
import type {
  RelationshipFormedImpact,
  RelationshipUpdatedImpact,
  RelationshipsBatchUpdatedImpact,
  CliqueFormedImpact,
  CliqueUpdatedImpact,
  ScreenplayNoteCreatedImpact,
  ScreenplayNoteImplementedImpact,
  ProductionAdditionCreatedImpact,
  CreditSceneCreatedImpact,
  CreditSceneUpdatedImpact,
  TalkShowAppearanceCreatedImpact,
  TalkShowAppearancesBatchCreatedImpact,
  PhotoshootCreatedImpact,
  PhotoshootsBatchCreatedImpact,
  PressTourCreatedImpact,
  BreakoutStarCreatedImpact,
  BreakoutStarUpdatedImpact,
  GuestStarOpportunityImpact,
  GuestStarBookedImpact,
  DiscoveryStateUpdatedImpact,
} from "@/engine/types/state.types";

/**
 * Relationship-related impact handlers
 * Pure functions that apply relationship-related state impacts
 */

export function handleRelationshipFormed(
  state: GameState,
  impact: RelationshipFormedImpact
): GameState {
  if (!impact.payload) return state;
  const { key, relationship } = impact.payload;
  if (!key || !relationship) return state;
  return {
    ...state,
    relationships: {
      ...state.relationships,
      relationships: {
        ...state.relationships?.relationships,
        [key]: relationship,
      },
    },
  };
}

export function handleRelationshipsBatchUpdated(
  state: GameState,
  impact: RelationshipsBatchUpdatedImpact
): GameState {
  const entries = impact.payload?.agentRelationships;
  if (!entries || entries.length === 0) return state;
  // ONE clone of the talentAgentRelationships record for the whole batch —
  // the per-talent agent-evolution loop previously emitted hundreds of
  // singular RELATIONSHIP_UPDATED impacts weekly (measured 464 in a single
  // mature tick), each cloning the full record.
  const next: Record<string, unknown> = { ...state.talentAgentRelationships };
  for (const entry of entries) {
    if (entry?.relationshipId && entry.relationship) {
      next[entry.relationshipId] = entry.relationship;
    }
  }
  return { ...state, talentAgentRelationships: next as typeof state.talentAgentRelationships };
}

export function handleRelationshipUpdated(
  state: GameState,
  impact: RelationshipUpdatedImpact
): GameState {
  if (!impact.payload) return state;
  const { key, relationship, relationshipId, update } = impact.payload;

  // Talent-agent relationship path
  if (relationshipId && relationship) {
    return {
      ...state,
      talentAgentRelationships: {
        ...state.talentAgentRelationships,
        [relationshipId]:
          relationship as import("../../systems/talent/talentAgentInteractions").TalentAgentRelationship,
      },
    };
  }

  // Partial update by relationshipId (no full relationship object)
  if (relationshipId && update) {
    const relationships = state.relationships?.relationships || {};
    let existingKey: string | undefined;
    for (const k in relationships) {
      if (
        Object.prototype.hasOwnProperty.call(relationships, k) &&
        relationships[k].id === relationshipId
      ) {
        existingKey = k;
        break;
      }
    }
    if (!existingKey) return state;
    return {
      ...state,
      relationships: {
        ...state.relationships,
        relationships: {
          ...relationships,
          [existingKey]: { ...relationships[existingKey], ...update },
        },
      },
    };
  }

  // Talent-talent relationship path (agent relationships take the
  // relationshipId path above into talentAgentRelationships)
  if (!key || !relationship || !("talentAId" in relationship)) return state;
  return {
    ...state,
    relationships: {
      ...state.relationships,
      relationships: {
        ...state.relationships?.relationships,
        [key]: relationship,
      },
    },
  };
}

export function handleCliqueFormed(state: GameState, impact: CliqueFormedImpact): GameState {
  if (!impact.payload) return state;
  const { cliqueId, clique } = impact.payload;
  if (!cliqueId || !clique) return state;

  const existingCliques = state.relationships?.cliques?.cliques || {};
  const existingMemberMap = state.relationships?.cliques?.memberCliqueMap || {};

  const updatedMemberMap = { ...existingMemberMap };
  for (const memberId of clique.members) {
    updatedMemberMap[memberId] = [...(updatedMemberMap[memberId] || []), cliqueId];
  }

  return {
    ...state,
    relationships: {
      ...state.relationships,
      cliques: {
        cliques: {
          ...existingCliques,
          [cliqueId]: clique,
        },
        memberCliqueMap: updatedMemberMap,
      },
    },
  };
}

export function handleCliqueUpdated(state: GameState, impact: CliqueUpdatedImpact): GameState {
  if (!impact.payload) return state;
  const { cliqueId, clique } = impact.payload;
  if (!cliqueId || !clique) return state;

  const existingCliques = state.relationships?.cliques?.cliques || {};
  const existingMemberMap = state.relationships?.cliques?.memberCliqueMap || {};

  // Rebuild the member→clique index so dropped members stop resolving to this
  // clique and added members start resolving (F-035).
  const memberCliqueMap: Record<string, string[]> = {};
  for (const memberId in existingMemberMap) {
    const remaining = existingMemberMap[memberId].filter((cid) => cid !== cliqueId);
    if (remaining.length > 0) memberCliqueMap[memberId] = remaining;
  }
  for (const memberId of clique.members || []) {
    memberCliqueMap[memberId] = [...(memberCliqueMap[memberId] || []), cliqueId];
  }

  return {
    ...state,
    relationships: {
      ...state.relationships,
      cliques: {
        cliques: {
          ...existingCliques,
          [cliqueId]: clique,
        },
        memberCliqueMap,
      },
    },
  };
}

export function handleScreenplayNoteCreated(
  state: GameState,
  impact: ScreenplayNoteCreatedImpact
): GameState {
  if (!impact.payload) return state;
  const { note } = impact.payload;
  if (!note) return state;

  const existingNotes = state.relationships?.productionEnhancements?.screenplayNotes || {};

  return {
    ...state,
    relationships: {
      ...state.relationships,
      productionEnhancements: {
        ...state.relationships?.productionEnhancements,
        screenplayNotes: {
          ...existingNotes,
          [note.id]: note,
        },
        productionAdditions: state.relationships?.productionEnhancements?.productionAdditions || {},
        creditScenes: state.relationships?.productionEnhancements?.creditScenes || {},
      },
    },
  };
}

export function handleScreenplayNoteImplemented(
  state: GameState,
  impact: ScreenplayNoteImplementedImpact
): GameState {
  if (!impact.payload) return state;
  const { noteId, note } = impact.payload;
  if (!noteId || !note) return state;

  const existingNotes = state.relationships?.productionEnhancements?.screenplayNotes || {};

  return {
    ...state,
    relationships: {
      ...state.relationships,
      productionEnhancements: {
        ...state.relationships?.productionEnhancements,
        screenplayNotes: {
          ...existingNotes,
          [noteId]: note,
        },
        productionAdditions: state.relationships?.productionEnhancements?.productionAdditions || {},
        creditScenes: state.relationships?.productionEnhancements?.creditScenes || {},
      },
    },
  };
}

export function handleProductionAdditionCreated(
  state: GameState,
  impact: ProductionAdditionCreatedImpact
): GameState {
  if (!impact.payload) return state;
  const { addition } = impact.payload;
  if (!addition) return state;

  const existingAdditions = state.relationships?.productionEnhancements?.productionAdditions || {};

  return {
    ...state,
    relationships: {
      ...state.relationships,
      productionEnhancements: {
        ...state.relationships?.productionEnhancements,
        screenplayNotes: state.relationships?.productionEnhancements?.screenplayNotes || {},
        productionAdditions: {
          ...existingAdditions,
          [addition.id]: addition,
        },
        creditScenes: state.relationships?.productionEnhancements?.creditScenes || {},
      },
    },
  };
}

export function handleCreditSceneCreatedOrUpdated(
  state: GameState,
  impact: CreditSceneCreatedImpact | CreditSceneUpdatedImpact
): GameState {
  if (!impact.payload) return state;
  const { scene } = impact.payload;
  if (!scene) return state;

  const existingScenes = state.relationships?.productionEnhancements?.creditScenes || {};

  return {
    ...state,
    relationships: {
      ...state.relationships,
      productionEnhancements: {
        ...state.relationships?.productionEnhancements,
        screenplayNotes: state.relationships?.productionEnhancements?.screenplayNotes || {},
        productionAdditions: state.relationships?.productionEnhancements?.productionAdditions || {},
        creditScenes: {
          ...existingScenes,
          [scene.id]: scene,
        },
      },
    },
  };
}

export function handleTalkShowAppearanceCreated(
  state: GameState,
  impact: TalkShowAppearanceCreatedImpact
): GameState {
  if (!impact.payload) return state;
  const { appearance } = impact.payload;
  if (!appearance) return state;

  const existingAppearances = state.relationships?.marketingPromotions?.talkShowAppearances || {};

  return {
    ...state,
    relationships: {
      ...state.relationships,
      marketingPromotions: {
        ...state.relationships?.marketingPromotions,
        talkShowAppearances: {
          ...existingAppearances,
          [appearance.id]: appearance,
        },
        photoshoots: state.relationships?.marketingPromotions?.photoshoots || {},
        activePressTours: state.relationships?.marketingPromotions?.activePressTours || {},
      },
    },
  };
}

export function handlePhotoshootCreated(
  state: GameState,
  impact: PhotoshootCreatedImpact
): GameState {
  if (!impact.payload) return state;
  const { photoshoot } = impact.payload;
  if (!photoshoot) return state;

  const existingPhotoshoots = state.relationships?.marketingPromotions?.photoshoots || {};

  return {
    ...state,
    relationships: {
      ...state.relationships,
      marketingPromotions: {
        ...state.relationships?.marketingPromotions,
        talkShowAppearances: state.relationships?.marketingPromotions?.talkShowAppearances || {},
        photoshoots: {
          ...existingPhotoshoots,
          [photoshoot.id]: photoshoot,
        },
        activePressTours: state.relationships?.marketingPromotions?.activePressTours || {},
      },
    },
  };
}

/**
 * Batch variants: one record clone per tick instead of one per creation.
 * Measured driver of half of all handler time at maturity — hundreds of
 * appearances/photoshoots are created weekly, and each singular impact
 * spread-cloned the entire accumulated record (quadratic churn).
 */
export function handleTalkShowAppearancesBatchCreated(
  state: GameState,
  impact: TalkShowAppearancesBatchCreatedImpact
): GameState {
  if (!impact.payload?.appearances?.length) return state;
  const mp = state.relationships?.marketingPromotions;
  const merged = { ...(mp?.talkShowAppearances ?? {}) };
  for (const appearance of impact.payload.appearances) {
    if (appearance?.id) merged[appearance.id] = appearance;
  }
  return {
    ...state,
    relationships: {
      ...state.relationships,
      marketingPromotions: {
        ...mp,
        talkShowAppearances: merged,
        photoshoots: mp?.photoshoots || {},
        activePressTours: mp?.activePressTours || {},
      },
    },
  };
}

export function handlePhotoshootsBatchCreated(
  state: GameState,
  impact: PhotoshootsBatchCreatedImpact
): GameState {
  if (!impact.payload?.photoshoots?.length) return state;
  const mp = state.relationships?.marketingPromotions;
  const merged = { ...(mp?.photoshoots ?? {}) };
  for (const photoshoot of impact.payload.photoshoots) {
    if (photoshoot?.id) merged[photoshoot.id] = photoshoot;
  }
  return {
    ...state,
    relationships: {
      ...state.relationships,
      marketingPromotions: {
        ...mp,
        talkShowAppearances: mp?.talkShowAppearances || {},
        photoshoots: merged,
        activePressTours: mp?.activePressTours || {},
      },
    },
  };
}

export function handlePressTourCreated(
  state: GameState,
  impact: PressTourCreatedImpact
): GameState {
  if (!impact.payload) return state;
  const { tour } = impact.payload;
  if (!tour) return state;

  const existingTours = state.relationships?.marketingPromotions?.activePressTours || {};

  return {
    ...state,
    relationships: {
      ...state.relationships,
      marketingPromotions: {
        ...state.relationships?.marketingPromotions,
        talkShowAppearances: state.relationships?.marketingPromotions?.talkShowAppearances || {},
        photoshoots: state.relationships?.marketingPromotions?.photoshoots || {},
        activePressTours: {
          ...existingTours,
          [tour.id]: tour,
        },
      },
    },
  };
}

export function handleBreakoutStarCreatedOrUpdated(
  state: GameState,
  impact: BreakoutStarCreatedImpact | BreakoutStarUpdatedImpact
): GameState {
  if (!impact.payload) return state;
  const { breakoutId, breakout } = impact.payload;
  if (!breakout) return state;

  const existingBreakouts = state.relationships?.discovery?.breakoutStars || {};
  const id = breakoutId || breakout.id;

  return {
    ...state,
    relationships: {
      ...state.relationships,
      discovery: {
        ...state.relationships?.discovery,
        breakoutStars: {
          ...existingBreakouts,
          [id]: breakout,
        },
        guestStarBookings: state.relationships?.discovery?.guestStarBookings || {},
        hiddenTalentPool: state.relationships?.discovery?.hiddenTalentPool || {},
        discoveryLog: state.relationships?.discovery?.discoveryLog || [],
      },
    },
  };
}

export function handleGuestStarOpportunityOrBooked(
  state: GameState,
  impact: GuestStarOpportunityImpact | GuestStarBookedImpact
): GameState {
  if (!impact.payload) return state;
  const { bookingId, booking } = impact.payload;
  if (!booking) return state;

  const existingBookings = state.relationships?.discovery?.guestStarBookings || {};
  const id = bookingId || booking.id;

  return {
    ...state,
    relationships: {
      ...state.relationships,
      discovery: {
        ...state.relationships?.discovery,
        breakoutStars: state.relationships?.discovery?.breakoutStars || {},
        guestStarBookings: {
          ...existingBookings,
          [id]: booking,
        },
        hiddenTalentPool: state.relationships?.discovery?.hiddenTalentPool || {},
        discoveryLog: state.relationships?.discovery?.discoveryLog || [],
      },
    },
  };
}

export function handleDiscoveryStateUpdated(
  state: GameState,
  impact: DiscoveryStateUpdatedImpact
): GameState {
  if (!impact.payload) return state;
  const { discovery } = impact.payload;
  if (!discovery) return state;

  return {
    ...state,
    relationships: {
      ...state.relationships,
      discovery: {
        ...state.relationships?.discovery,
        ...discovery,
      },
    },
  };
}

export function handleMarketingPromotionsUpdated(
  state: GameState,
  impact: import("@/engine/types").StateImpact
): GameState {
  const { talkShowAppearances, photoshoots } = impact.payload as {
    talkShowAppearances: Record<
      string,
      import("@/engine/types/marketing.types").TalkShowAppearance
    >;
    photoshoots: Record<string, import("@/engine/types/marketing.types").MagazinePhotoshoot>;
  };
  if (!state.relationships?.marketingPromotions) return state;
  return {
    ...state,
    relationships: {
      ...state.relationships,
      marketingPromotions: {
        ...state.relationships.marketingPromotions,
        talkShowAppearances,
        photoshoots,
      },
    },
  };
}

export function handleWeekSummariesUpdated(
  state: GameState,
  impact: import("@/engine/types").StateImpact
): GameState {
  const { summaries } = impact.payload as {
    summaries: import("@/engine/types/engine.types").WeekSummary[];
  };
  return {
    ...state,
    weekSummaries: summaries,
  };
}
