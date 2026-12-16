import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { ContentRatingSection } from "@/components/modals/tabs/ContentRatingSection";
import { useGameStore } from "@/store/gameStore";
import { createMockGameState, createMockProject } from "@/test/factories";
import { ContentFlag, GameState, Project } from "@/engine/types";
import { evaluateRegionalRatings } from "@/engine/systems/ratings/regionalRatings";

function seedWithProject(projectOverrides: Partial<Project>): {
  state: GameState;
  project: Project;
} {
  const state = createMockGameState({ week: 20 });
  const merged = {
    ...createMockProject({
      id: "proj-1",
      ownerId: state.studio.id,
      state: "production",
    }),
    contentFlags: ["violence"] as ContentFlag[],
    rating: "PG-13",
    ...projectOverrides,
  } as Project;
  // Mirror the creation pipeline: regional ratings are derived at greenlight.
  const project = {
    ...merged,
    regionalRatings:
      merged.regionalRatings ??
      evaluateRegionalRatings(merged.contentFlags ?? [], merged.rating ?? "PG-13"),
  } as Project;
  state.entities.projects = { "proj-1": project };
  useGameStore.setState({ gameState: state } as never);
  return { state, project };
}

describe("ContentRatingSection", () => {
  beforeEach(() => {
    useGameStore.setState({ gameState: null } as never);
  });

  it("displays the project's real rating and content flags", () => {
    const { project } = seedWithProject({});
    render(<ContentRatingSection project={project} />);
    expect(screen.getByText("PG-13")).toBeTruthy();
    expect(screen.getByText(/violence/i)).toBeTruthy();
  });

  it("offers edit buttons for flags while the project is pre-release", () => {
    const { project } = seedWithProject({});
    render(<ContentRatingSection project={project} />);
    expect(screen.getByRole("button", { name: /edit out violence/i })).toBeTruthy();
  });

  it("invokes the studio edit action when a flag edit is clicked", () => {
    const { project } = seedWithProject({});
    render(<ContentRatingSection project={project} />);
    fireEvent.click(screen.getByRole("button", { name: /edit out violence/i }));
    const updated = useGameStore.getState().gameState?.entities.projects["proj-1"];
    expect(updated?.contentFlags).not.toContain("violence");
  });

  it("does not offer edits once the project is released", () => {
    const { project } = seedWithProject({ state: "released" });
    render(<ContentRatingSection project={project} />);
    expect(screen.queryByRole("button", { name: /edit out/i })).toBeNull();
  });

  it("does not offer edits for rival-owned projects", () => {
    const { project } = seedWithProject({ ownerId: "rival-1" });
    render(<ContentRatingSection project={project} />);
    expect(screen.queryByRole("button", { name: /edit out/i })).toBeNull();
  });

  it("warns when content is banned in major markets", () => {
    const { project } = seedWithProject({
      contentFlags: ["lgbtq_themes"] as ContentFlag[],
      rating: "R",
    });
    render(<ContentRatingSection project={project} />);
    expect(screen.getByText(/banned/i)).toBeTruthy();
  });

  it("shows recorded cuts when the project has them", () => {
    const { project } = seedWithProject({
      availableCuts: [
        {
          type: "sanitized",
          rating: "PG-13",
          contentFlags: [],
          buzzCost: 7,
          revenueMultiplier: 1.0,
        },
      ],
    });
    render(<ContentRatingSection project={project} />);
    expect(screen.getByText(/sanitized/i)).toBeTruthy();
  });
});
