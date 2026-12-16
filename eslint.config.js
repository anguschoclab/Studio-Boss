import js from "@eslint/js";
import oxlint from "eslint-plugin-oxlint";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "dev-dist", "node_modules", "sim-reports", "coverage"] },
  {
    // HYBRID LINT NOTE: unused-disable-directive reporting is off because the
    // directives are shared with the oxlint lane (.oxlintrc.json), which honors
    // them independently. ESLint alone cannot see that a directive suppresses
    // an oxlint-covered rule, so the check false-positives on 100+ load-bearing
    // directives (verified empirically: stripping them unmasked 184 oxlint
    // findings). The overlap-disabling config at the end keeps the lanes disjoint.
    linterOptions: { reportUnusedDisableDirectives: "off" },
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      // Classic react-hooks rules only. eslint-plugin-react-hooks v7's recommended
      // config bundles the React Compiler lint family; the consolidation plan
      // explicitly defers React Compiler adoption, so those rules are not enabled
      // here (oxlint mirrors this disposition in .oxlintrc.json).
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
  {
    /* ARCHITECTURAL BOUNDARY: UI/PAGES — the engine facade.
     * Components consume the engine ONLY through:
     *   - @/engine/public (the facade: types, static data, pure calculators)
     *   - @/engine/types/** (pure type declarations)
     *   - @/engine/data/** (static data tables)
     *   - @/engine/utils/** (pure utilities)
     *   - @/engine/generators/** (pure deterministic generators)
     * Mutating systems, the reducer core, tick orchestration, and storage are
     * engine-private. Enforced here and by src/test/store/engineFacade.test.ts. */
    files: ["src/components/**/*.{ts,tsx}", "src/pages/**/*.{ts,tsx}", "src/hooks/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: [
                "@/engine/systems",
                "@/engine/systems/**",
                "**/engine/systems/**",
                "@/engine/core",
                "@/engine/core/**",
                "**/engine/core/**",
                "@/engine/tick",
                "@/engine/tick/**",
                "**/engine/tick/**",
                "@/engine/storage",
                "@/engine/storage/**",
                "**/engine/storage/**",
              ],
              message:
                "Engine internals are private. Import UI-consumable types, static data, and pure calculators from @/engine/public (or pure zones: types/, data/, utils/, generators/).",
            },
          ],
        },
      ],
    },
  },
  {
    /* LINT RATCHET: Engine impacts — prevent new `as any` / `as unknown as` casts */
    files: ["src/engine/**/*.ts"],
    ignores: ["src/engine/core/impacts.ts"],
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    /* RELAXED STANDARDS FOR TESTS */
    files: ["src/test/**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": "warn",
    },
  },
  // HYBRID LINT: must stay last. Disables the ESLint rules that the oxlint
  // lane (.oxlintrc.json) already covers, so ESLint only runs the custom
  // boundary/ratchet rules oxlint cannot express (extglob no-restricted-imports
  // patterns, scoped overrides). Both lanes run in CI; oxlint is the fast gate.
  ...oxlint.buildFromOxlintConfigFile("./.oxlintrc.json")
);
