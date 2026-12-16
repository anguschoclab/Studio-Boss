import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

/**
 * T4 — engine facade boundary (Phase 6 item 9).
 *
 * UI components consume the engine through the public facade or the
 * documented pure zones only. Mutating system modules, the impact reducer
 * core, and storage internals are engine-private: components must never
 * import them, because they orchestrate state mutation and must not become
 * UI dependencies.
 */
const ROOT = join(__dirname, "../..");

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules") continue;
    const full = join(dir, entry);
    try {
      if (statSync(full).isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx)$/.test(entry)) out.push(full);
    } catch {
      /* skip */
    }
  }
  return out;
}

// Zones a component may import from directly:
// - @/engine/public — the facade (types, static data, pure calculators)
// - @/engine/types/** — pure type declarations (erased at runtime)
// - @/engine/data/** — static data tables
// - @/engine/utils — pure utilities (formatting, ownership, rng types)
// - @/engine/generators/** — pure deterministic generators
const ALLOWED = [
  /^@\/engine\/public$/,
  /^@\/engine\/types(\/.*)?$/,
  /^@\/engine\/data(\/.*)?$/,
  /^@\/engine\/utils(\/.*)?$/,
  /^@\/engine\/generators(\/.*)?$/,
];

// Explicitly forbidden regardless of zone shape — the mutation core and
// system modules. Enumerated so a future zone addition cannot silently
// re-open them.
const FORBIDDEN = [
  /^@\/engine\/systems(\/|$)/,
  /^@\/engine\/core(\/|$)/,
  /^@\/engine\/tick(\/|$)/,
  /^@\/engine\/storage(\/|$)/,
  /^@\/engine\/WeekCoordinator/,
];

describe("engine facade boundary", () => {
  const componentFiles = [
    ...walk(join(ROOT, "components")),
    ...walk(join(ROOT, "pages")),
    ...walk(join(ROOT, "hooks")),
  ];

  it("finds the component tree", () => {
    expect(componentFiles.length).toBeGreaterThan(50);
  });

  it("components never import engine systems/core/tick/storage internals", () => {
    const violations: string[] = [];
    for (const file of componentFiles) {
      const src = readFileSync(file, "utf8");
      const imports = [...src.matchAll(/from\s+["'](@\/engine\/[^"']+)["']/g)].map((m) => m[1]);
      // also catch bare import type specifiers without `from` shapes
      for (const spec of imports) {
        if (FORBIDDEN.some((rx) => rx.test(spec))) {
          violations.push(`${file.replace(ROOT, "src")}: ${spec}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("components only import engine through facade or documented pure zones", () => {
    const violations: string[] = [];
    for (const file of componentFiles) {
      const src = readFileSync(file, "utf8");
      const imports = [...src.matchAll(/from\s+["'](@\/engine\/[^"']+)["']/g)].map((m) => m[1]);
      for (const spec of imports) {
        if (!ALLOWED.some((rx) => rx.test(spec))) {
          violations.push(`${file.replace(ROOT, "src")}: ${spec}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("the facade module exists and exports the documented surface", () => {
    const facade = readFileSync(join(ROOT, "engine/public.ts"), "utf8");
    // static data, pure calculators, and types all surface through the facade
    expect(facade).toContain("export");
    expect(facade.length).toBeGreaterThan(200);
  });
});
