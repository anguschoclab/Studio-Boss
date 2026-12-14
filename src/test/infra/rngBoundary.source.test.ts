import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import ts from "typescript";
import { expectDebtBaseline } from "./helpers/ratchet";
import { RNG_BOUNDARY_BASELINE } from "./baselines";

const ROOT = join(__dirname, "../../..");
const SCAN_DIRS = ["src/store", "src/components", "src/pages", "src/hooks"];
const AMBIENT_HELPERS = new Set(["generateId", "rand", "randRange", "secureRandom", "pick"]);

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) files.push(full);
  }
  return files;
}

function ambientImportViolations(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
  const violations: string[] = [];
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteralLike(statement.moduleSpecifier)) {
      continue;
    }
    const specifier = statement.moduleSpecifier.text;
    if (!/(^|\/)engine\/utils$/.test(specifier) && specifier !== "@/engine/utils") continue;
    const named = statement.importClause?.namedBindings;
    if (!named || !ts.isNamedImports(named)) continue;
    for (const element of named.elements) {
      const imported = element.propertyName?.text ?? element.name.text;
      if (AMBIENT_HELPERS.has(imported)) violations.push(`${file}: ${imported}`);
    }
  }
  return violations;
}

describe("RNG ownership boundaries", () => {
  it("matches the recorded store/UI ambient RNG baseline", () => {
    const violations: string[] = [];
    for (const dir of SCAN_DIRS) {
      for (const file of walk(join(ROOT, dir))) {
        const rel = file.slice(ROOT.length + 1);
        violations.push(...ambientImportViolations(rel));
        if (readFileSync(file, "utf8").includes("Math.random"))
          violations.push(`${rel}: Math.random`);
      }
    }
    expectDebtBaseline(violations, RNG_BOUNDARY_BASELINE);
  });
});
