import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { expectDebtBaseline } from "./helpers/ratchet";
import { DOCUMENTATION_DEBT_BASELINE, MISSING_DOCUMENTED_SCRIPT_BASELINE } from "./baselines";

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

function countMatches(text: string, pattern: RegExp): number {
  return [...text.matchAll(pattern)].length;
}

describe("documentation command accuracy", () => {
  it("matches the recorded baseline for documented commands missing from package.json", () => {
    const missing = new Set<string>();
    for (const doc of CURRENT_DOCS) {
      for (const match of read(doc).matchAll(/bun run ([a-zA-Z0-9:_-]+)/g)) {
        if (!pkg.scripts?.[match[1]]) missing.add(`${doc}: ${match[1]}`);
      }
    }
    expectDebtBaseline([...missing], MISSING_DOCUMENTED_SCRIPT_BASELINE);
  });

  it("matches the recorded baseline for scaffold onboarding and Gemini setup debt", () => {
    expect({
      readmeLovableMatches: countMatches(read("README.md"), /Lovable/gi),
      contributingGeminiMatches: countMatches(read("docs/CONTRIBUTING.md"), /GEMINI_API_KEY/gi),
      envExampleGeminiMatches: countMatches(read(".env.example"), /GEMINI_API_KEY/gi),
    }).toEqual({
      readmeLovableMatches: DOCUMENTATION_DEBT_BASELINE.readmeLovableMatches,
      contributingGeminiMatches: DOCUMENTATION_DEBT_BASELINE.contributingGeminiMatches,
      envExampleGeminiMatches: DOCUMENTATION_DEBT_BASELINE.envExampleGeminiMatches,
    });
  });
});
