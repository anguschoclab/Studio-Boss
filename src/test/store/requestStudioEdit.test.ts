import { describe, it, expect, beforeEach } from "vitest";
import { useGameStore } from "@/store/gameStore";
import { useUIStore } from "@/store/uiStore";
import {
  createMockGameState,
  createMockProject,
  createMockTalent,
  createMockContract,
} from "@/test/factories";
import { ContentFlag, GameState, Project, Talent } from "@/engine/types";

function seedStore(state: GameState) {
  useGameStore.setState({ gameState: state } as never);
}

function stateWithEditTarget(options: { creativeControl: boolean }): {
  state: GameState;
  project: Project;
  director: Talent;
} {
  const state = createMockGameState({ week: 20 });
  const director = createMockTalent({ id: "dir-1", roles: ["director"], role: "director" });
  const project = {
    ...createMockProject({
      id: "proj-edit",
      ownerId: state.studio.id,
      state: "production",
      buzz: 60,
    }),
    contentFlags: ["violence"] as ContentFlag[],
    rating: "PG-13",
  } as Project;
  const contract = createMockContract({
    id: "con-dir",
    talentId: "dir-1",
    projectId: "proj-edit",
    role: "director",
    creativeControl: options.creativeControl,
  });

  state.entities.projects = { "proj-edit": project };
  state.entities.talents = { "dir-1": director };
  state.entities.contracts = { "con-dir": contract };
  state.entities.contractsByProjectId = { "proj-edit": ["con-dir"] };
  state.entities.contractsByTalentId = { "dir-1": ["con-dir"] };
  return { state, project, director };
}

describe("requestStudioEditAction", () => {
  beforeEach(() => {
    useUIStore.setState({ modalQueue: [], activeModal: null } as never);
  });

  it("removes the flag, lowers the rating, and charges buzz when no director has final cut", () => {
    const { state } = stateWithEditTarget({ creativeControl: false });
    seedStore(state);

    useGameStore.getState().requestStudioEditAction("proj-edit" as never, "violence");

    const updated = useGameStore.getState().gameState?.entities.projects["proj-edit"];
    expect(updated?.contentFlags).not.toContain("violence");
    expect(updated?.rating).toBe("G");
    expect(updated?.buzz).toBeLessThan(60);
  });

  it("enqueues a buyout crisis modal and leaves the project untouched when the director has final cut", () => {
    const { state } = stateWithEditTarget({ creativeControl: true });
    seedStore(state);

    useGameStore.getState().requestStudioEditAction("proj-edit" as never, "violence");

    const updated = useGameStore.getState().gameState?.entities.projects["proj-edit"];
    expect(updated?.contentFlags).toContain("violence");

    const ui = useUIStore.getState();
    const surfaced = [...ui.modalQueue, ...(ui.activeModal ? [ui.activeModal] : [])];
    expect(surfaced.some((m) => m.type === "CRISIS")).toBe(true);
  });

  it("is a no-op for projects the player does not own", () => {
    const { state } = stateWithEditTarget({ creativeControl: false });
    const rivalProject = state.entities.projects["proj-edit"];
    if (rivalProject) rivalProject.ownerId = "rival-1";
    seedStore(state);

    useGameStore.getState().requestStudioEditAction("proj-edit" as never, "violence");

    const updated = useGameStore.getState().gameState?.entities.projects["proj-edit"];
    expect(updated?.contentFlags).toContain("violence");
  });
});
