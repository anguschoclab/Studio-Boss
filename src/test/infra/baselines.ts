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

// Zeroed in Phase 12: every documented command now exists — the docs were
// corrected to reality rather than the commands invented. Empty baseline
// stays as the regression tripwire.
export const MISSING_DOCUMENTED_SCRIPT_BASELINE: string[] = [];

export const DOCUMENTATION_DEBT_BASELINE = {
  // Zeroed in Phase 12: Lovable boilerplate removed from README, false
  // Gemini requirement removed from CONTRIBUTING, and the Gemini-only
  // .env.example deleted outright (no env vars are required at all).
  readmeLovableMatches: 0,
  contributingGeminiMatches: 0,
  envExampleGeminiMatches: 0,
};
