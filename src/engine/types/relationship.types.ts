// Relationship System Types
// Defines talent-talent relationships: friendships, rivalries, romance, mentorship

export type RelationshipType =
  "friend" | "rival" | "romantic" | "ex" | "mentor" | "enemy" | "frenemy";

export interface RelationshipEvent {
  week: number;
  type:
    | "project_together"
    | "scandal_shared"
    | "award_competition"
    | "breakup"
    | "reconciliation"
    | "betrayal"
    | "formed"
    | "strengthened"
    | "weakened";
  impact: number; // How much this changed the relationship (-20 to +20)
  description: string;
}

export interface TalentRelationship {
  id: string;
  talentAId: string;
  talentBId: string;
  type: RelationshipType;
  strength: number; // -100 to +100, 0 is neutral
  isPublic: boolean;
  history: RelationshipEvent[];
  formedWeek: number;
  lastUpdatedWeek: number;
}

// For storage in state. Every subsection is required with explicit empty
// defaults — live systems read them unconditionally, so load-bearing-optional
// blobs are banned.
export interface RelationshipsState {
  relationships: Record<string, TalentRelationship>; // key: "talentA-talentB" (sorted alphabetically)
  cliques: {
    cliques: Record<string, import("./clique.types").Clique>;
    memberCliqueMap: Record<string, string[]>; // talentId -> cliqueIds
  };
  productionEnhancements: {
    screenplayNotes: Record<string, import("./production.types").ScreenplayNote>;
    productionAdditions: Record<string, import("./production.types").ProductionAddition>;
    creditScenes: Record<string, import("./production.types").CreditScene>;
  };
  marketingPromotions: {
    talkShowAppearances: Record<string, import("./marketing.types").TalkShowAppearance>;
    photoshoots: Record<string, import("./marketing.types").MagazinePhotoshoot>;
    activePressTours: Record<string, import("./marketing.types").PressTour>;
  };
  discovery: {
    breakoutStars: Record<string, import("./discovery.types").BreakoutStar>;
    guestStarBookings: Record<string, import("./discovery.types").GuestStarBooking>;
    hiddenTalentPool: Record<string, import("./discovery.types").HiddenTalent>;
    discoveryLog: string[];
  };
}


/** Canonical empty defaults for every relationships subsection. */
export function emptyRelationshipsState(): RelationshipsState {
  return {
    relationships: {},
    cliques: { cliques: {}, memberCliqueMap: {} },
    productionEnhancements: { screenplayNotes: {}, productionAdditions: {}, creditScenes: {} },
    marketingPromotions: { talkShowAppearances: {}, photoshoots: {}, activePressTours: {} },
    discovery: { breakoutStars: {}, guestStarBookings: {}, hiddenTalentPool: {}, discoveryLog: [] },
  };
}

// Helper type for relationship formation
export interface RelationshipFormation {
  talentAId: string;
  talentBId: string;
  type: RelationshipType;
  strength: number;
  reason: string;
}

// Romance-specific data
export interface RomanceData {
  isMarried: boolean;
  weddingWeek?: number;
  isSecret: boolean;
  stability: number; // 0-100, higher = less likely to break up
  powerCoupleRating: number; // Calculated from combined fame
}

// Extended relationship with romance details
export interface RomanticRelationship extends TalentRelationship {
  romanceData: RomanceData;
}
