import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { BookmarksBoard } from "@/components/bookmarks/BookmarksBoard";
import { useGameStore } from "@/store/gameStore";
import { createMockGameState, createMockProject, createMockTalent } from "@/test/factories";

vi.mock("@/store/gameStore", () => ({
  useGameStore: vi.fn(),
}));

vi.mock("@/components/pipeline/ProjectCard", () => ({
  ProjectCard: ({ project }: { project: { id: string } }) => (
    <div data-testid="project-card">{project.id}</div>
  ),
}));

vi.mock("@/components/talent/TalentCard", () => ({
  TalentCard: ({ talent }: { talent: { id: string } }) => (
    <div data-testid="talent-card">{talent.id}</div>
  ),
}));

describe("BookmarksBoard bookmark derivation", () => {
  beforeEach(() => vi.clearAllMocks());

  it("resolves existing bookmarked entities by type and skips missing ids", () => {
    const gameState = createMockGameState();
    gameState.studio.bookmarks = [
      { id: "talent-1", type: "talent", createdAtWeek: 1 },
      { id: "project-1", type: "project", createdAtWeek: 1 },
      { id: "missing-project", type: "project", createdAtWeek: 1 },
      { id: "talent-2", type: "talent", createdAtWeek: 2 },
    ];
    gameState.entities.projects = {
      "project-1": createMockProject({ id: "project-1" }),
    };
    gameState.entities.talents = {
      "talent-1": createMockTalent({ id: "talent-1" }),
      "talent-2": createMockTalent({ id: "talent-2" }),
    };

    vi.mocked(useGameStore).mockImplementation((selector: any) => selector({ gameState }));

    render(<BookmarksBoard />);

    expect(screen.getAllByTestId("project-card").map((el) => el.textContent)).toEqual([
      "project-1",
    ]);
    expect(screen.getAllByTestId("talent-card").map((el) => el.textContent)).toEqual([
      "talent-1",
      "talent-2",
    ]);
    expect(screen.getByText(/1 PROJECTS \/ 2 TALENT/)).toBeInTheDocument();
  });
});
