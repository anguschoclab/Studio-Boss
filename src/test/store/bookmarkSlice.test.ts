import { describe, expect, it } from "vitest";
import { useGameStore } from "@/store/gameStore";
import { createMockGameState } from "@/test/factories";

describe("bookmark slice selectors", () => {
  it("returns bookmarked project and talent ids in bookmark order by type", () => {
    const gameState = createMockGameState();
    gameState.studio.bookmarks = [
      { id: "talent-1", type: "talent", createdAtWeek: 1 },
      { id: "project-1", type: "project", createdAtWeek: 1 },
      { id: "project-2", type: "project", createdAtWeek: 2 },
      { id: "talent-2", type: "talent", createdAtWeek: 2 },
    ];
    useGameStore.setState({ gameState });

    expect(useGameStore.getState().getBookmarkedProjects()).toEqual(["project-1", "project-2"]);
    expect(useGameStore.getState().getBookmarkedTalent()).toEqual(["talent-1", "talent-2"]);
  });

  it("returns empty arrays when there is no game state", () => {
    useGameStore.setState({ gameState: null });
    expect(useGameStore.getState().getBookmarkedProjects()).toEqual([]);
    expect(useGameStore.getState().getBookmarkedTalent()).toEqual([]);
  });
});
