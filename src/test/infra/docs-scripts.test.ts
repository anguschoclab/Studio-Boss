import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "fs";
import { join } from "path";

const ROOT = join(__dirname, "../../..");
const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const CURRENT_DOCS = [
  "README.md",
  "docs/CONTRIBUTING.md",
  "docs/DEPLOYMENT.md",
  "docs/PERSISTENCE.md",
];

function read(path: string): string {
  return existsSync(join(ROOT, path)) ? readFileSync(join(ROOT, path), "utf8") : "";
}

describe("documentation command accuracy", () => {
  it.fails("every documented bun run command exists in package.json", () => {
    const missing = new Set<string>();
    for (const doc of CURRENT_DOCS) {
      for (const match of read(doc).matchAll(/bun run ([a-zA-Z0-9:_-]+)/g)) {
        if (!pkg.scripts?.[match[1]]) missing.add(`${doc}: ${match[1]}`);
      }
    }
    expect([...missing].sort()).toEqual([]);
  });

  it.fails("removes Lovable scaffold onboarding and false Gemini setup requirements", () => {
    expect(read("README.md")).not.toMatch(/Lovable/i);
    expect(read("docs/CONTRIBUTING.md")).not.toMatch(/GEMINI_API_KEY/i);
    expect(read(".env.example")).not.toMatch(/GEMINI_API_KEY/i);
  });
});
