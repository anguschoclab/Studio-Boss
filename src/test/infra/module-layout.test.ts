import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, statSync } from "fs";
import { join } from "path";
import { expectDebtBaseline } from "./helpers/ratchet";
import { MODULE_LAYOUT_COLLISIONS_BASELINE } from "./baselines";

const ROOT = join(__dirname, "../../..");

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

function fileDirectoryCollisions(): string[] {
  const collisions: string[] = [];
  for (const full of walk(join(ROOT, "src/engine"))) {
    const rel = full.slice(ROOT.length + 1);
    if (!/\.tsx?$/.test(rel) || rel.endsWith(".d.ts")) continue;
    const stem = rel.replace(/\.tsx?$/, "");
    if (existsSync(join(ROOT, stem)) && statSync(join(ROOT, stem)).isDirectory()) {
      collisions.push(rel);
    }
  }
  return collisions.sort();
}

describe("module layout", () => {
  it("matches the recorded same-name file/directory collision baseline", () => {
    expectDebtBaseline(fileDirectoryCollisions(), MODULE_LAYOUT_COLLISIONS_BASELINE);
  });
});
