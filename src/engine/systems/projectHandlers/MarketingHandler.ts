import { Project, MarketingCampaign } from "@/engine/types";

type ExtendedMarketingAngle =
  | import("@/engine/types").MarketingAngle
  | "SELL_THE_SCARES"
  | "SELL_THE_ROMANCE"
  | "SELL_THE_WORLD_MYTHOLOGY"
  | "SELL_THE_TRUE_STORY_HOOK"
  | "SELL_THE_MUSIC"
  | "BROAD_FOUR_QUADRANT_MARKETING";

const ANGLE_MULTIPLIERS: Record<string, (p: Project) => number> = {
  SELL_THE_SPECTACLE: () => 1.15,
  SELL_THE_STORY: () => 1.1,
  SELL_THE_STARS: () => 1.1,
  FAMILY_ADVENTURE: () => 1.12,
  AWARDS_PUSH: () => 1.2,
  GRASSROOTS: () => 1.08,
  GLOBAL_BLITZ: () => 1.25,
  CONTROVERSY: () => 1.05,
  SELL_THE_SCARES: (p) => {
    const genre = (p.genre || "").toLowerCase();
    return genre.includes("horror") || genre.includes("thriller") ? 1.25 : 1.05;
  },
  SELL_THE_ROMANCE: (p) => {
    const genre = (p.genre || "").toLowerCase();
    return genre.includes("romance") || genre.includes("drama") ? 1.2 : 1.0;
  },
  SELL_THE_WORLD_MYTHOLOGY: (p) => (p.franchiseId ? 1.3 : 1.05),
  SELL_THE_TRUE_STORY_HOOK: () => 1.15,
  SELL_THE_MUSIC: () => 1.1,
  BROAD_FOUR_QUADRANT_MARKETING: () => 1.0,
};

/**
 * Compute an efficiency multiplier for a given marketing angle relative to
 * the project's genre and attributes.
 */
export function computeAngleMultiplier(angle: ExtendedMarketingAngle, project: Project): number {
  const handler = ANGLE_MULTIPLIERS[angle];
  return handler ? handler(project) : 1.0;
}

/**
 * Apply both primary and (optional) secondary angle multipliers.
 */
export function computeCampaignMultiplier(
  campaign: MarketingCampaign & { secondaryAngle?: ExtendedMarketingAngle },
  project: Project
): number {
  const primaryAngle = campaign.primaryAngle as ExtendedMarketingAngle;
  const secondaryAngle = campaign.secondaryAngle as ExtendedMarketingAngle | undefined;

  const primaryMult = computeAngleMultiplier(primaryAngle, project);

  let secondaryContribution = 0;
  if (secondaryAngle && secondaryAngle !== primaryAngle) {
    const secondaryMult = computeAngleMultiplier(secondaryAngle, project);
    secondaryContribution = (secondaryMult - 1.0) * 0.3;
  }

  let combined = primaryMult + secondaryContribution;

  if (primaryAngle === "BROAD_FOUR_QUADRANT_MARKETING") {
    combined = Math.max(0.7, combined);
  }

  return combined;
}
