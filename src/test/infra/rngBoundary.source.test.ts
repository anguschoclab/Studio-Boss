import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

const ROOT = join(__dirname, "../../..");

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) files.push(full);
  }
  return files;
}

/**
 * T3 — RNG boundary contract (source scan).
 *
 * The ambient engine stream (`rand`, `generateId`, `randRange`, `pick`,
 * `secureRandom` from engine/utils) is a legacy compatibility layer confined
 * to atomic engine boundaries: world initialization and the weekly tick.
 * Store, UI, and persistence layers must never consume it — player-action
 * randomness flows through explicit RandomGenerator instances threaded from
 * the persisted rngState.
 */
describe("RNG boundary", () => {
  const AMBIENT_TOKENS = /\b(generateId|randRange|secureRandom)\s*\(|\b(rand|pick)\s*\(/;

  function ambientConsumersIn(dirs: string[]): string[] {
    const violations: string[] = [];
    for (const dir of dirs) {
      const abs = join(ROOT, dir);
      let files: string[];
      try {
        files = walk(abs);
      } catch {
        continue;
      }
      for (const file of files) {
        const text = readFileSync(file, "utf8");
        // Only files importing the ambient engine utils can consume it.
        if (!/from "@\/engine\/utils"|from "@\/engine\/utils\/index"/.test(text)) continue;
        if (AMBIENT_TOKENS.test(text)) {
          violations.push(file.slice(ROOT.length + 1));
        }
      }
    }
    return violations;
  }

  it("store, UI, hooks, and persistence never consume the ambient engine stream", () => {
    const violations = ambientConsumersIn([
      "src/store",
      "src/components",
      "src/pages",
      "src/hooks",
      "src/persistence",
    ]);
    expect(violations).toEqual([]);
  });

  it("production code uses no unseeded randomness outside the entropy bootstrap", () => {
    // crypto.getRandomValues in engine/utils/index.ts is the designated
    // entropy bootstrap for seedless game creation — the one permitted site.
    const ALLOWED = new Set(["src/engine/utils/index.ts"]);
    const violations: string[] = [];
    for (const dir of ["src/engine", "src/store", "src/components", "src/pages", "src/hooks"]) {
      for (const file of walk(join(ROOT, dir))) {
        const rel = file.slice(ROOT.length + 1);
        if (ALLOWED.has(rel)) continue;
        const text = readFileSync(file, "utf8");
        const withoutComments = text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, "");
        if (/Math\.random\s*\(|crypto\.getRandomValues|crypto\.randomUUID/.test(withoutComments)) {
          violations.push(rel);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("store actions thread explicit RandomGenerator instances rather than ?? gameSeed fallbacks", () => {
    // The `rngState ?? gameSeed` fallback re-correlates the player-action
    // stream with the raw world seed whenever rngState is absent. With
    // rngState required and initialized at creation, the fallback is banned.
    const violations: string[] = [];
    for (const file of walk(join(ROOT, "src/store"))) {
      const text = readFileSync(file, "utf8");
      if (/rngState\s*\?\?\s*\w*\.?gameSeed/.test(text)) {
        violations.push(file.slice(ROOT.length + 1));
      }
    }
    expect(violations).toEqual([]);
  });
});
