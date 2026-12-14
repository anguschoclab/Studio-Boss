import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "fs";
import { join } from "path";
import { expectDebtBaseline } from "./helpers/ratchet";
import { FORBIDDEN_DEPENDENCY_BASELINE } from "./baselines";

const ROOT = join(__dirname, "../../..");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const declared = new Set([
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.devDependencies ?? {}),
]);

function walk(dir: string, files: string[] = []): string[] {
  if (!existsSync(dir)) return files;
  for (const entry of readdirSync(dir)) {
    if (entry === "node_modules" || entry === "dist" || entry === "coverage") continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else if (/\.[cm]?[jt]sx?$/.test(entry)) files.push(full);
  }
  return files;
}

function repositorySource(): string {
  return [
    ...walk(join(ROOT, "src")),
    ...walk(join(ROOT, "scripts")),
    ...walk(join(ROOT, "electron")),
    join(ROOT, "vite.config.ts"),
    join(ROOT, "vitest.config.ts"),
    join(ROOT, "playwright.config.ts"),
    join(ROOT, "eslint.config.js"),
  ]
    .filter((file) => existsSync(file) && !file.endsWith("src/test/infra/dependency-usage.test.ts"))
    .map((file) => readFileSync(file, "utf8"))
    .join("\n");
}

describe("dependency usage and scaffold pruning", () => {
  it("matches the recorded scaffold or explicitly superseded package baseline", () => {
    const forbidden = FORBIDDEN_DEPENDENCY_BASELINE.filter((name) => declared.has(name));
    expectDebtBaseline(forbidden, FORBIDDEN_DEPENDENCY_BASELINE);
  });

  it("records whether @testing-library/user-event is installed, adopted, or removed", () => {
    const isDeclared = declared.has("@testing-library/user-event");
    const isUsed = repositorySource().includes("@testing-library/user-event");
    expect({ isDeclared, isUsed }).toEqual({ isDeclared: true, isUsed: false });
  });
});
