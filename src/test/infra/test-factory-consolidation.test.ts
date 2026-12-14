import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

const ROOT = join(__dirname, "../../..");
const TEST_ROOT = join(ROOT, "src/test");
const LEGACY_FACTORY_FILES = [
  "src/test/mockFactory.ts",
  "src/test/engine/generators/mockFactory.ts",
  "src/test/utils/mockFactories.ts",
];

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (/\.tsx?$/.test(entry)) files.push(full);
  }
  return files;
}

describe("test factory consolidation", () => {
  it("has one canonical factory module and no legacy factory files", () => {
    expect(existsSync(join(ROOT, "src/test/factories.ts"))).toBe(true);
    expect(LEGACY_FACTORY_FILES.filter((file) => existsSync(join(ROOT, file)))).toEqual([]);
  });

  it("all tests import factories only from the canonical module", () => {
    const violations: string[] = [];
    for (const file of walk(TEST_ROOT)) {
      if (file.endsWith("src/test/infra/test-factory-consolidation.test.ts")) continue;
      const text = readFileSync(file, "utf8");
      if (/mockFactor(?:y|ies)/.test(text)) {
        violations.push(file.slice(ROOT.length + 1));
      }
    }
    expect(violations).toEqual([]);
  });
});
