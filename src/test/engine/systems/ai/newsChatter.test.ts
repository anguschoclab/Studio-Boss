import { describe, it, expect } from "vitest";
import { tickWorldEvents } from "@/engine/systems/ai/WorldSimulator";
import {
  createMockGameState,
  createMockProject,
  createMockTalent,
  createMockContract,
  createMockRival,
} from "@/test/factories";
import { RandomGenerator } from "@/engine/utils/rng";
import { GameState, Project, Talent } from "@/engine/types";

function richState(seed = 42): GameState {
  const state = createMockGameState({ week: 30 });
  const director: Talent = createMockTalent({
    id: "dir-1",
    name: "Greta Voss",
    roles: ["director"],
    role: "director",
  });
  const star: Talent = createMockTalent({
    id: "act-1",
    name: "Marcus Vale",
    roles: ["actor"],
    role: "actor",
    draw: 85,
  });
  const project: Project = createMockProject({
    id: "proj-1",
    title: "Neon Requiem",
    state: "production",
    genre: "Sci-Fi",
  });
  const contract = createMockContract({
    id: "con-1",
    talentId: "dir-1",
    projectId: "proj-1",
    role: "director",
  });
  state.entities.projects = { "proj-1": project };
  state.entities.talents = { "dir-1": director, "act-1": star };
  state.entities.contracts = { "con-1": contract };
  state.entities.contractsByProjectId = { "proj-1": ["con-1"] };
  state.entities.contractsByTalentId = { "dir-1": ["con-1"] };
  state.entities.rivals = { "riv-1": createMockRival({ id: "riv-1", name: "Apex Global" }) };
  state.rngState = seed;
  return state;
}

describe("ambient news chatter", () => {
  it("is deterministic for the same rng seed", () => {
    const state = richState();
    const a = tickWorldEvents(state, new RandomGenerator(7));
    const b = tickWorldEvents(richState(), new RandomGenerator(7));
    expect(a).toEqual(b);
  });

  it("never emits unresolved templates or missing-archive markers", () => {
    for (let seed = 0; seed < 30; seed++) {
      const impacts = tickWorldEvents(richState(), new RandomGenerator(seed));
      for (const impact of impacts) {
        const payload = impact.payload as { headline?: string; description?: string };
        for (const text of [payload.headline, payload.description]) {
          if (!text) continue;
          expect(text).not.toContain("{{");
          expect(text).not.toContain("[MISSING");
          expect(text).not.toContain("[EMPTY");
          expect(text).not.toContain("undefined");
        }
      }
    }
  });

  it("references real entities from the game state in chatter", () => {
    // Across enough seeds, at least one headline should mention a real
    // project, director, or rival from the state.
    const mentions = new Set<string>();
    for (let seed = 0; seed < 60; seed++) {
      const impacts = tickWorldEvents(richState(), new RandomGenerator(seed));
      for (const impact of impacts) {
        const payload = impact.payload as { headline?: string; description?: string };
        const text = `${payload.headline ?? ""} ${payload.description ?? ""}`;
        if (text.includes("Neon Requiem")) mentions.add("project");
        if (text.includes("Greta Voss")) mentions.add("director");
        if (text.includes("Apex Global")) mentions.add("rival");
      }
    }
    expect(mentions.has("project") || mentions.has("director")).toBe(true);
    expect(mentions.has("rival")).toBe(true);
  });

  it("produces variety across seeds rather than repeating one template", () => {
    const headlines = new Set<string>();
    for (let seed = 0; seed < 25; seed++) {
      const impacts = tickWorldEvents(richState(), new RandomGenerator(seed));
      for (const impact of impacts) {
        const payload = impact.payload as { headline?: string };
        if (payload.headline) headlines.add(payload.headline);
      }
    }
    expect(headlines.size).toBeGreaterThan(5);
  });
});
