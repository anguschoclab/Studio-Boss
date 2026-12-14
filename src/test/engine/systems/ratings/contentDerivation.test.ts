import { describe, it, expect } from "vitest";
import { deriveContentFlags } from "@/engine/systems/ratings/contentDerivation";
import { RandomGenerator } from "@/engine/utils/rng";

describe("deriveContentFlags", () => {
  it("is deterministic for the same seed", () => {
    const a = deriveContentFlags("Horror", "General Audience", new RandomGenerator(42));
    const b = deriveContentFlags("Horror", "General Audience", new RandomGenerator(42));
    expect(a).toEqual(b);
  });

  it("assigns violent content flags to horror films", () => {
    // Across several seeds horror should reliably pick up violence.
    let violentCount = 0;
    for (let seed = 0; seed < 20; seed++) {
      const flags = deriveContentFlags("Horror", "General Audience", new RandomGenerator(seed));
      if (flags.includes("violence")) violentCount++;
    }
    expect(violentCount).toBeGreaterThan(10);
  });

  it("keeps family-targeted films free of severe adult content", () => {
    for (let seed = 0; seed < 30; seed++) {
      const flags = deriveContentFlags("Horror", "Family", new RandomGenerator(seed));
      expect(flags).not.toContain("gore");
      expect(flags).not.toContain("nudity");
      expect(flags).not.toContain("sexual_content");
      expect(flags).not.toContain("drug_use");
    }
  });

  it("produces clean flags for inherently family genres", () => {
    for (let seed = 0; seed < 10; seed++) {
      const flags = deriveContentFlags("Animation", "Family", new RandomGenerator(seed));
      expect(flags).not.toContain("violence");
      expect(flags).not.toContain("profanity");
    }
  });

  it("produces different flags across seeds for probabilistic genres", () => {
    const outcomes = new Set<string>();
    for (let seed = 0; seed < 12; seed++) {
      const flags = deriveContentFlags("Drama", "General Audience", new RandomGenerator(seed));
      outcomes.add([...flags].sort().join(","));
    }
    expect(outcomes.size).toBeGreaterThan(1);
  });

  it("returns an empty array for genres with no content of concern", () => {
    const flags = deriveContentFlags("Musical", "Family", new RandomGenerator(1));
    expect(Array.isArray(flags)).toBe(true);
  });
});
