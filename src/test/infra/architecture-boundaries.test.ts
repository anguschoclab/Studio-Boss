import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "fs";
import { join } from "path";
import ts from "typescript";
import { expectDebtBaseline } from "./helpers/ratchet";
import { ARCHITECTURE_BOUNDARY_BASELINE } from "./baselines";

const ROOT = join(__dirname, "../../..");
const UI_DIRS = ["src/components", "src/pages", "src/hooks"];

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) files.push(full);
  }
  return files;
}

function importSpecifiers(file: string): string[] {
  const text = readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
  const specifiers: string[] = [];
  function visit(node: ts.Node): void {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteralLike(node.moduleSpecifier)
    ) {
      specifiers.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments.length &&
      ts.isStringLiteralLike(node.arguments[0])
    ) {
      specifiers.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
  return specifiers;
}

describe("UI/engine architecture boundaries", () => {
  it("matches the recorded direct UI-to-engine import baseline", () => {
    const violations: string[] = [];
    for (const dir of UI_DIRS) {
      for (const file of walk(join(ROOT, dir))) {
        const rel = file.slice(ROOT.length + 1);
        for (const specifier of importSpecifiers(file)) {
          if (
            specifier.includes("/engine/systems") ||
            specifier.includes("/engine/services") ||
            specifier.includes("/engine/core/impact")
          ) {
            violations.push(`${rel} -> ${specifier}`);
          }
        }
      }
    }
    expectDebtBaseline(violations, ARCHITECTURE_BOUNDARY_BASELINE);
  });
});
