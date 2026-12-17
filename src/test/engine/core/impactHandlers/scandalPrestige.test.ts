import { describe, it, expect } from "vitest";
import { handleScandalAdded } from "@/engine/core/impactHandlers/industryHandlers";
import {
  createMockGameState,
  createMockTalent,
  createMockContract,
  createMockProject,
} from "@/test/factories";
import { GameState, Scandal, StateImpact } from "@/engine/types";

/**
 * Prestige-gating invariants for handleScandalAdded.
 *
 * The player studio's prestige may only be damaged by scandals attached to
 * the player's own footprint (talent contracted on player projects). Industry
 * scandals involving rival or unattached talent are tabloid noise for the
 * player — they must never tax player prestige.
 */

function scandalImpact(scandal: Partial<Scandal> & { talentId: string }): StateImpact {
  return {
    type: "SCANDAL_ADDED",
    payload: {
      scandal: {
        id: "SND-test",
        severity: 60,
        type: "personal",
        weeksRemaining: 6,
        ...scandal,
      },
    },
  } as StateImpact;
}

function stateWithAttachment(opts: { ownerId?: string; attached: boolean }): GameState {
  const talent = createMockTalent({ id: "TAL-1" });
  const project = createMockProject({
    id: "PRJ-1",
    ...(opts.ownerId ? { ownerId: opts.ownerId } : {}),
  });
  const contract = createMockContract({ id: "CON-1", talentId: "TAL-1", projectId: "PRJ-1" });
  return createMockGameState({
    entities: {
      ...createMockGameState().entities,
      projects: { "PRJ-1": project },
      talents: { "TAL-1": talent },
      contracts: opts.attached ? { "CON-1": contract } : {},
      contractsByTalentId: opts.attached ? { "TAL-1": ["CON-1"] } : {},
      contractsByProjectId: opts.attached ? { "PRJ-1": ["CON-1"] } : {},
      rivals: {},
    },
  } as Partial<GameState>);
}

describe("handleScandalAdded prestige gating", () => {
  it("applies a prestige hit when the scandal talent is attached to a player project", () => {
    const state = stateWithAttachment({ attached: true }); // legacy player project (no ownerId)
    const before = state.studio.prestige;
    const after = handleScandalAdded(state, scandalImpact({ talentId: "TAL-1" }));
    expect(after.studio.prestige).toBeLessThan(before);
  });

  it("does NOT damage player prestige for a scandal with no player-project attachment", () => {
    const state = stateWithAttachment({ attached: false });
    const before = state.studio.prestige;
    const after = handleScandalAdded(state, scandalImpact({ talentId: "TAL-1" }));
    expect(after.studio.prestige).toBe(before);
  });

  it("does NOT damage player prestige for talent attached only to rival-owned projects", () => {
    const state = stateWithAttachment({ attached: true, ownerId: "rival-99" });
    const before = state.studio.prestige;
    const after = handleScandalAdded(state, scandalImpact({ talentId: "TAL-1" }));
    expect(after.studio.prestige).toBe(before);
  });

  it("does NOT damage player prestige for industry talent with no contracts at all", () => {
    const state = createMockGameState();
    const before = state.studio.prestige;
    const after = handleScandalAdded(state, scandalImpact({ talentId: "TAL-nobody" }));
    expect(after.studio.prestige).toBe(before);
  });

  it("still applies project buzz effects for attached projects regardless of prestige gating", () => {
    const state = stateWithAttachment({ attached: true });
    const after = handleScandalAdded(state, scandalImpact({ talentId: "TAL-1", severity: 30 }));
    const project = after.entities.projects["PRJ-1"];
    // drama-format player project: buzz hit equal to severity (50 - 30)
    expect(project.buzz).toBe(20);
  });
});
