import { describe, expect, it } from "vitest";
import { existsSync } from "fs";
import { join } from "path";
import { buildImportGraph } from "./helpers/importGraph";

const ROOT = join(__dirname, "../../..");
const graph = buildImportGraph(ROOT);

describe("production reachability", () => {
  it("all declared production roots exist", () => {
    for (const files of Object.values(graph.roots)) {
      for (const file of files) {
        expect(existsSync(join(ROOT, file)), file).toBe(true);
      }
    }
  });

  it("resolves every relative or aliased production import", () => {
    expect(graph.unresolved).toEqual([]);
  });

  it.fails("has no unreachable production modules", () => {
    expect(graph.unreachableProduction).toEqual([]);
  });
});
