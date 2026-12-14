import { describe, expect, it } from "vitest";
import { CURRENT_SAVE_VERSION } from "@/engine/core/simMemory";
import {
  createMockBuyer,
  createMockGameState,
  createMockProject,
  createMockRival,
  createMockTalent,
} from "@/test/factories";

describe("canonical test factories", () => {
  it("creates a complete current-version game state", () => {
    const state = createMockGameState();
    expect(state.saveVersion).toBe(CURRENT_SAVE_VERSION);
    expect(state.week).toBe(state.game.currentWeek);
    expect(state.entities.projects).toEqual({});
    expect(state.entities.talents).toEqual({});
    expect(state.market.opportunities).toEqual([]);
    expect(state.market.trends).toEqual([]);
    expect(state.market.activeMarketEvents).toEqual([]);
    expect(state.industry.rumors).toEqual([]);
    expect(state.industry.scandals).toEqual([]);
    expect(state.weekSummaries).toEqual([]);
    expect(state.simMemory?.lastProcessedTickCount).toBe(-1);
  });

  it("applies overrides on every entity factory", () => {
    expect(createMockTalent({ id: "talent-x", prestige: 91 }).id).toBe("talent-x");
    expect(createMockProject({ id: "project-x", budget: 123 }).budget).toBe(123);
    expect(createMockProject({ buzz: 0, scriptHeat: 0 }).buzz).toBe(0);
    expect(createMockProject({ buzz: 0, scriptHeat: 0 }).scriptHeat).toBe(0);
    expect(createMockRival({ id: "rival-x", cash: 456 }).cash).toBe(456);

    const buyer = createMockBuyer({
      id: "buyer-x",
      name: "Buyer X",
      archetype: "streamer",
      marketShare: 0.42,
    });
    expect(buyer.id).toBe("buyer-x");
    expect(buyer.name).toBe("Buyer X");
    expect(buyer.marketShare).toBe(0.42);
  });

  it("creates type-valid film and series projects", () => {
    const film = createMockProject({ type: "FILM" });
    expect(film.type).toBe("FILM");
    expect(film.format).toBe("film");
    expect(film.activeRoles).toEqual([]);

    const series = createMockProject({ type: "SERIES" });
    expect(series.type).toBe("SERIES");
    expect(series.format).toBe("tv");
    expect("tvDetails" in series ? series.tvDetails.status : undefined).toBe("IN_DEVELOPMENT");
  });
});
