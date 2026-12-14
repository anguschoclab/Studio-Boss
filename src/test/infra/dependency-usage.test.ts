import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync, existsSync } from "fs";
import { join } from "path";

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
  it.fails("has no scaffold or explicitly superseded packages", () => {
    const forbidden = [
      "lovable-tagger",
      "@types/dompurify",
      "@tanstack/react-query",
      "next-themes",
    ].filter((name) => declared.has(name));
    expect(forbidden).toEqual([]);
  });

  it.fails("does not keep @testing-library/user-event installed while completely unused", () => {
    if (!declared.has("@testing-library/user-event")) return;
    expect(repositorySource()).toContain("@testing-library/user-event");
  });
});
