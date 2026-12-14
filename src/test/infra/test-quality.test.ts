import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";

const ROOT = join(__dirname, "../../..");
const TEST_ROOT = join(ROOT, "src/test");

function walk(dir: string, files: string[] = []): string[] {
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

function testFiles(): string[] {
  return walk(TEST_ROOT).filter((file) => /\.(test|spec)\.tsx?$/.test(file));
}

describe("test suite quality", () => {
  it("has no focused or unconditionally skipped tests", () => {
    const violations: string[] = [];
    for (const file of testFiles()) {
      const text = readFileSync(file, "utf8");
      const rel = file.slice(ROOT.length + 1);
      if (/\b(describe|it|test)\.only\s*\(/.test(text)) violations.push(`${rel}: focused test`);
      if (/\b(describe|it|test)\.skip\s*\(/.test(text)) {
        violations.push(`${rel}: unconditional skip`);
      }
    }
    expect(violations).toEqual([]);
  });

  it("keeps production implementation files free of colocated test files", () => {
    const violations: string[] = [];
    for (const file of walk(join(ROOT, "src"))) {
      if (!/\.(test|spec)\.tsx?$/.test(file)) continue;
      const rel = file.slice(ROOT.length + 1);
      if (!rel.startsWith("src/test/")) violations.push(rel);
    }
    expect(violations).toEqual([]);
  });

  it("does not leave interactive debug output in tests", () => {
    const violations: string[] = [];
    for (const file of testFiles()) {
      const rel = file.slice(ROOT.length + 1);
      const debugCall = "screen" + ".debug";
      if (readFileSync(file, "utf8").includes(debugCall)) violations.push(rel);
    }
    expect(violations).toEqual([]);
  });
});
