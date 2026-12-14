export const UNREACHABLE_PRODUCTION_BASELINE = [
  "src/engine/data/headlines.data.ts",
  "src/engine/generators/headlines.ts",
  "src/engine/systems/TalentSystem.ts",
  "src/engine/systems/awards/AwardValidationSlice.ts",
  "src/engine/systems/awards/index.ts",
  "src/engine/systems/ip/HubManager.ts",
  "src/engine/systems/ip/index.ts",
  "src/engine/systems/ratings.ts",
  "src/engine/systems/ratings/index.ts",
  "src/engine/systems/ratings/ratingEconomics.ts",
  "src/engine/systems/ratings/ratingEditing.ts",
  "src/engine/systems/rumors/RumorProcessor.ts",
  "src/engine/systems/rumors/index.ts",
  "src/engine/systems/scandals/GeneratorModule.ts",
  "src/engine/systems/scandals/LifecycleModule.ts",
  "src/engine/systems/scandals/RatingEventsModule.ts",
  "src/engine/systems/scandals/index.ts",
  "src/engine/systems/talentStats.ts",
  "src/engine/utils/prestigeCalculator.ts",
];

export const MODULE_LAYOUT_COLLISIONS_BASELINE = [
  "src/engine/systems/festivals.ts",
  "src/engine/systems/finance.ts",
  "src/engine/systems/ratings.ts",
  "src/engine/systems/rivals.ts",
  "src/engine/systems/rumors.ts",
  "src/engine/systems/scandals.ts",
  "src/engine/utils.ts",
];

export const RNG_BOUNDARY_BASELINE = [
  "src/store/storeUtils.ts: randRange",
  "src/store/storeUtils.ts: generateId",
];

export const ARCHITECTURE_BOUNDARY_BASELINE = [
  "src/components/achievements/AchievementsPanel.tsx -> @/engine/systems/AchievementsSystem",
  "src/components/deals/DealsDesk.tsx -> @/engine/systems/buyers",
  "src/components/finance/FinancePanel.tsx -> @/engine/systems/finance",
  "src/components/finance/LoanModal.tsx -> @/engine/systems/finance/LoanSystem",
  "src/components/industry/MADashboard.tsx -> @/engine/systems/industry/RegulatorSystem",
  "src/components/modals/FestivalMarketModal.tsx -> @/engine/systems/festivals/festivalAuctionEngine",
  "src/components/modals/GreenlightDecisionModal.tsx -> @/engine/systems/greenlight",
  "src/components/modals/PitchProjectModal.tsx -> @/engine/systems/buyers",
  "src/components/modals/RebootOpportunityModal.tsx -> @/engine/systems/ip/ipRebootEngine",
  "src/components/modals/ReleaseStrategyModal.tsx -> @/engine/systems/ReleaseStrategySystem",
  "src/components/modals/UpfrontsModal.tsx -> @/engine/systems/television/upfrontsEngine",
  "src/components/modals/tabs/ProjectCampaignsTab.tsx -> @/engine/systems/festivals",
  "src/components/modals/tabs/ProjectProductionTab.tsx -> @/engine/systems/greenlight",
  "src/components/streaming/components/DealModal.tsx -> @/engine/systems/buyers",
  "src/components/studio/StudioIdentityPanel.tsx -> @/engine/systems/StudioIdentitySystem",
  "src/components/talent/CastingFeedback.tsx -> @/engine/systems/talent/willingnessEngine",
  "src/components/talent/LiveAuctionDashboard.tsx -> @/engine/systems/ai/biddingEngine",
  "src/components/television/NielsenDashboard.tsx -> @/engine/systems/television/nielsenSystem",
  "src/hooks/useProjectDetailData.ts -> @/engine/systems/greenlight",
];

export const FORBIDDEN_DEPENDENCY_BASELINE = [
  "lovable-tagger",
  "@types/dompurify",
  "@tanstack/react-query",
  "next-themes",
];

export const MISSING_DOCUMENTED_SCRIPT_BASELINE = [
  "docs/CONTRIBUTING.md: analyze",
  "docs/CONTRIBUTING.md: electron:dev",
  "docs/CONTRIBUTING.md: lint:fix",
  "docs/DEPLOYMENT.md: electron:build",
  "docs/DEPLOYMENT.md: electron:build:all",
  "docs/DEPLOYMENT.md: electron:build:win",
  "docs/DEPLOYMENT.md: type-check",
];

export const DOCUMENTATION_DEBT_BASELINE = {
  readmeLovableMatches: 4,
  contributingGeminiMatches: 1,
  envExampleGeminiMatches: 2,
  userEventInstalledUnused: true,
};
