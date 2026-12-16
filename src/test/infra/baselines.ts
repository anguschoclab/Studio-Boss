export const UNREACHABLE_PRODUCTION_BASELINE = [
  "src/engine/systems/awards/index.ts",
  "src/engine/systems/ratings/index.ts",
];

export const MODULE_LAYOUT_COLLISIONS_BASELINE: string[] = [];

export const ARCHITECTURE_BOUNDARY_BASELINE: string[] = [
  // Zeroed in Phase 6 item 9: all direct UI-to-systems imports now flow
  // through @/engine/public. The facade boundary (engineFacade.test.ts +
  // eslint no-restricted-imports) is the enforcement; this ratchet stays
  // at zero as the regression tripwire.
];

export const FORBIDDEN_DEPENDENCY_BASELINE: string[] = [];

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
