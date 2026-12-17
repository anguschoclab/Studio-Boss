import { describe, it, expect } from "vitest";
import { validateSaveData } from "../../persistence/saveSchema";
import { initializeGame } from "../../engine/core/gameInit";

/**
 * Referential-integrity + load-bearing field validation for saves.
 * RED at authoring time: current schema only validates structure.
 */

function makeProject(id: string) {
  return {
    id,
    title: "Test Project",
    type: "FILM",
    state: "development",
    ownerId: "player",
  };
}

function makeContract(projectId: string, talentId: string) {
  return {
    id: `ct-${projectId}-${talentId}`,
    talentId,
    projectId,
    studioId: "player",
    fee: 1000,
    backendPercent: 0,
    startDate: 1,
    endDate: 10,
    weeklyOverhead: 0,
    exclusivity: false,
    status: "active",
    type: "cast",
  };
}

const wrap = (state: unknown) => ({
  format: "studio-boss-save",
  saveVersion: 4,
  savedAt: 1713552000000,
  state,
});

describe("saveSchema integrity", () => {
  const validState = initializeGame("Integrity Test", "major");

  it("accepts the initializeGame fixture", () => {
    expect(validateSaveData(wrap(validState)).success).toBe(true);
  });

  it("accepts empty entity maps (new-game boundary)", () => {
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        talents: {},
        contracts: {},
        rivals: {},
        contractsByProjectId: {},
        contractsByTalentId: {},
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(true);
  });

  it("rejects an entity missing required fields (project without state)", () => {
    const project = makeProject("p1");
    const broken = { ...project };
    delete (broken as Record<string, unknown>).state;
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        projects: { ...validState.entities.projects, [project.id]: broken },
      },
    };
    const result = validateSaveData(wrap(state));
    expect(result.success).toBe(false);
  });

  it("rejects a contract with a dangling projectId", () => {
    const contract = makeContract("ghost-project", "ghost-talent");
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        contracts: { ...validState.entities.contracts, [contract.id]: contract },
      },
    };
    const result = validateSaveData(wrap(state));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain(contract.id);
  });

  it("rejects a contract with a dangling talentId", () => {
    const project = makeProject("p1");
    const contract = makeContract(project.id, "ghost-talent");
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        projects: { ...validState.entities.projects, [project.id]: project },
        contracts: { ...validState.entities.contracts, [contract.id]: contract },
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(false);
  });

  it("rejects ghost ids in contractsByProjectId index", () => {
    const project = makeProject("p1");
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        projects: { ...validState.entities.projects, [project.id]: project },
        contractsByProjectId: {
          ...validState.entities.contractsByProjectId,
          [project.id]: ["ghost-contract-id"],
        },
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(false);
  });

  it("rejects releasedProjectIds referencing missing projects", () => {
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        releasedProjectIds: ["never-existed"],
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(false);
  });

  it("accepts saves with legacy studio.internal.projects ghost keys (mirror is no longer canonical)", () => {
    const state = {
      ...validState,
      studio: {
        ...validState.studio,
        internal: {
          projectHistory: [],
          contracts: [],
          projects: {
            "ghost-proj": { id: "ghost-proj", title: "G", type: "FILM", state: "development" },
          },
        },
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(true);
  });

  it("rejects record key / entity.id mismatch", () => {
    const talent = Object.values(validState.entities.talents)[0];
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        talents: { ...validState.entities.talents, wrongKey: { ...talent, id: "real-id" } },
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(false);
  });

  it("rejects NaN week", () => {
    expect(validateSaveData(wrap({ ...validState, week: NaN })).success).toBe(false);
  });

  it("rejects Infinity tickCount", () => {
    expect(validateSaveData(wrap({ ...validState, tickCount: Infinity })).success).toBe(false);
  });

  it("rejects a project record entry missing id", () => {
    const project = makeProject("p1");
    const broken = { ...project };
    delete (broken as Record<string, unknown>).id;
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        projects: { ...validState.entities.projects, ghost: broken },
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(false);
  });
});

describe("saveSchema load-bearing fields", () => {
  const validState = initializeGame("Load-Bearing Test", "major");

  const withProject = (patch: Record<string, unknown>) => ({
    ...validState,
    entities: {
      ...validState.entities,
      projects: {
        ...validState.entities.projects,
        pBad: { ...makeProject("pBad"), ...patch },
      },
    },
  });

  it("rejects a project with an unknown type", () => {
    expect(validateSaveData(wrap(withProject({ type: "VIDEO_GAME" }))).success).toBe(false);
  });

  it("rejects a project with an unknown lifecycle state", () => {
    expect(validateSaveData(wrap(withProject({ state: "limbo" }))).success).toBe(false);
  });

  it("rejects a project missing title", () => {
    expect(validateSaveData(wrap(withProject({ title: undefined }))).success).toBe(false);
  });

  it("rejects a talent missing name", () => {
    const talent = { ...Object.values(validState.entities.talents)[0] };
    delete (talent as Record<string, unknown>).name;
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        talents: { ...validState.entities.talents, [talent.id]: talent },
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(false);
  });

  it("rejects a talent with an unknown tier", () => {
    const talent = { ...Object.values(validState.entities.talents)[0], tier: "Z_LIST" };
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        talents: { ...validState.entities.talents, [talent.id]: talent },
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(false);
  });

  it("rejects a contract missing projectId", () => {
    const contract = { ...makeContract("p1", "t1") };
    delete (contract as Record<string, unknown>).projectId;
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        contracts: { ...validState.entities.contracts, [contract.id]: contract },
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(false);
  });

  it("rejects a contract with a non-numeric fee", () => {
    const contract = { ...makeContract("p1", "t1"), fee: "a lot" };
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        contracts: { ...validState.entities.contracts, [contract.id]: contract },
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(false);
  });

  it("rejects a rival missing cash", () => {
    const rival = { ...Object.values(validState.entities.rivals)[0] };
    delete (rival as Record<string, unknown>).cash;
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        rivals: { ...validState.entities.rivals, [rival.id]: rival },
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(false);
  });

  it("rejects a rival with an unknown archetype", () => {
    const rival = { ...Object.values(validState.entities.rivals)[0], archetype: "megacorp" };
    const state = {
      ...validState,
      entities: {
        ...validState.entities,
        rivals: { ...validState.entities.rivals, [rival.id]: rival },
      },
    };
    expect(validateSaveData(wrap(state)).success).toBe(false);
  });
});

describe("saveSchema optional-collection hardening (BUG-012)", () => {
  const validState = initializeGame("Optional-Collection Test", "major");

  const withTopLevel = (patch: Record<string, unknown>) => ({ ...validState, ...patch });

  it("rejects a buyer missing id", () => {
    const state = withTopLevel({
      market: { ...validState.market, buyers: [{ name: "Nameless Network" }] },
    });
    const result = validateSaveData(wrap(state));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("market.buyers[0]");
  });

  it("rejects a non-object item in industry.families", () => {
    const state = withTopLevel({
      industry: { ...validState.industry, families: ["not-an-object"] },
    });
    expect(validateSaveData(wrap(state)).success).toBe(false);
  });

  it("rejects a shingle whose key does not match its id", () => {
    const state = withTopLevel({
      entities: {
        ...validState.entities,
        shingles: { "shingle-key": { id: "different-id", name: "Test Shingle" } },
      },
    });
    const result = validateSaveData(wrap(state));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("shingles");
  });

  it("rejects an eventHistory entry missing id", () => {
    const state = withTopLevel({
      eventHistory: [{ week: 1, type: "test", title: "t", description: "d" }],
    });
    const result = validateSaveData(wrap(state));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("eventHistory[0]");
  });

  it("rejects a ledger row with a non-numeric week", () => {
    const state = withTopLevel({
      finance: { ...validState.finance, ledger: [{ week: "three", revenue: 0 }] },
    });
    const result = validateSaveData(wrap(state));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("finance.ledger[0]");
  });

  it("rejects a talentAgentRelationships value missing talentId", () => {
    const state = withTopLevel({
      talentAgentRelationships: { rel1: { agentId: "a1", relationshipScore: 50 } },
    });
    const result = validateSaveData(wrap(state));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("talentId");
  });

  it("rejects a pendingDecision missing id", () => {
    const state = withTopLevel({
      pendingDecisions: [{ type: "greenlight", payload: {}, createdWeek: 1 }],
    });
    const result = validateSaveData(wrap(state));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error).toContain("pendingDecisions[0]");
  });

  it("accepts historical collections with dangling references by design", () => {
    // Awards, expired deals, and event history legitimately outlive the
    // entities they reference — the hardening validates shape, never
    // cross-reference resolution, for historical collections. Pinning that
    // decision so future hardening cannot silently tighten it.
    const state = withTopLevel({
      industry: {
        ...validState.industry,
        awards: [
          {
            id: "award-1",
            projectId: "long-deleted-project",
            name: "Best Picture",
            category: "picture",
            body: "oscar",
            status: "won",
            year: 1980,
          },
        ],
      },
      eventHistory: [
        {
          id: "evt-1",
          week: 1,
          type: "project",
          title: "Ancient history",
          description: "references a project long since archived away",
          data: { projectId: "long-deleted-project" },
        },
      ],
    });
    expect(validateSaveData(wrap(state)).success).toBe(true);
  });
});
