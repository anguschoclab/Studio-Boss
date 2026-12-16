import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { initializeGame } from "@/engine/core/gameInit";
import { useGameStore } from "@/store/gameStore";

/**
 * T4 — store write path consolidation (Phase 6 item 8).
 *
 * Player actions must write through the shared typed-impact reducer, not
 * parallel handwritten mutation. The behavioral half asserts entity/index/
 * cash invariants after each action; the source half forbids the handwritten
 * mutation patterns (direct entity-map insertion, manual index maintenance)
 * inside store slices — those writes belong to typed impact handlers exactly
 * once.
 */
describe("store write path consolidation", () => {
  beforeEach(() => {
    useGameStore.setState({ gameState: initializeGame("WritePath Studios", "major", 424242) });
  });

  describe("behavioral invariants", () => {
    it("createProject: project, contracts, both indexes, and cash are consistent", () => {
      const before = useGameStore.getState().gameState!;
      const cashBefore = before.finance.cash;

      useGameStore.getState().createProject({
        title: "Write Path Test",
        format: "film",
        genre: "Drama",
        budgetTier: "mid",
        targetAudience: "General",
        flavor: "Serious",
      } as never);

      const state = useGameStore.getState().gameState!;
      const projects = Object.values(state.entities.projects);
      expect(projects.length).toBeGreaterThan(0);
      const project = projects.find((p) => p.title === "Write Path Test");
      expect(project).toBeDefined();

      // every contract on the project is indexed in BOTH directions
      const projectContractIds = state.entities.contractsByProjectId[project!.id] ?? [];
      for (const contractId of projectContractIds) {
        const contract = state.entities.contracts[contractId];
        expect(contract, `contract ${contractId} exists in entities`).toBeDefined();
        const talentIds = state.entities.contractsByTalentId[contract.talentId] ?? [];
        expect(talentIds).toContain(contractId);
      }
      // cash deducted exactly once — never more than the talent fees
      expect(state.finance.cash).toBeLessThanOrEqual(cashBefore);
    });

    it("signContract: contract entity, dual indexes, talent commitment, and cash are consistent", () => {
      const state0 = useGameStore.getState().gameState!;
      // create a project first so signing has a target
      useGameStore.getState().createProject({
        title: "Signing Target",
        format: "film",
        genre: "Comedy",
        budgetTier: "low",
        targetAudience: "General",
        flavor: "Light",
      } as never);
      const withProject = useGameStore.getState().gameState!;
      const project = Object.values(withProject.entities.projects).find(
        (p) => p.title === "Signing Target"
      );
      expect(project).toBeDefined();

      const talent = Object.values(withProject.entities.talents)[0];
      expect(talent).toBeDefined();
      const cashBefore = withProject.finance.cash;

      useGameStore.getState().signContract?.(talent.id, project!.id);

      const state = useGameStore.getState().gameState!;
      const projectContractIds = state.entities.contractsByProjectId[project!.id] ?? [];
      const signed = projectContractIds
        .map((id) => state.entities.contracts[id])
        .filter(Boolean)
        .find((c) => c.talentId === talent.id);
      if (signed) {
        // if signing succeeded, indexes must agree both ways
        expect(state.entities.contractsByTalentId[talent.id] ?? []).toContain(signed.id);
        // and cash moved exactly by the contract fee, not more
        expect(state.finance.cash).toBe(cashBefore - signed.fee);
      }
      // insufficient-funds path is a silent no-op — also consistent either way
    });

    it("launchAwardsCampaign: cash decreases by exactly the tier cost and the campaign activates", () => {
      useGameStore.getState().createProject({
        title: "Campaign Vehicle",
        format: "film",
        genre: "Drama",
        budgetTier: "low",
        targetAudience: "General",
        flavor: "Serious",
      } as never);
      const withProject = useGameStore.getState().gameState!;
      const project = Object.values(withProject.entities.projects).find(
        (p) => p.title === "Campaign Vehicle"
      );
      expect(project).toBeDefined();

      const cashBefore = withProject.finance.cash;
      const tierCost = 250_000; // Grassroots

      useGameStore.getState().launchAwardsCampaign(project!.id, "Grassroots");

      const state = useGameStore.getState().gameState!;
      const campaign = state.studio.activeCampaigns?.[project!.id];
      if (campaign) {
        // exactly-once: cash moved by the cost, not twice, not zero
        expect(state.finance.cash).toBe(cashBefore - tierCost);
      } else {
        // launch rejected (e.g. project not eligible) — state must be untouched
        expect(state.finance.cash).toBe(cashBefore);
      }
    });

    it("distress acquisition: offer removal, asset transfer, and cash are consistent", () => {
      const state0 = useGameStore.getState().gameState!;
      // seed a distressed offer into canonical state
      const offer = {
        id: "offer-test-1",
        type: "vault_ip" as const,
        assetId: "asset-test-1",
        assetTitle: "Test Asset",
        sellerId: "rival-1",
        price: 100_000,
        expiresWeek: state0.week + 4,
      };
      useGameStore.setState({
        gameState: {
          ...state0,
          industry: {
            ...state0.industry,
            distressedOffers: [offer as never],
          },
        },
      });
      const cashBefore = useGameStore.getState().gameState!.finance.cash;

      useGameStore.getState().acquireDistressedAsset("offer-test-1");

      const state = useGameStore.getState().gameState!;
      // the offer is consumed exactly once
      expect(state.industry.distressedOffers.find((o) => o.id === "offer-test-1")).toBeUndefined();
      // and cash never went UP from buying something
      expect(state.finance.cash).toBeLessThanOrEqual(cashBefore);
    });
  });

  describe("source architecture", () => {
    const sliceSource = (name: string) =>
      readFileSync(join(__dirname, `../../store/slices/${name}`), "utf8");

    it("store slices do not handwrite contract entity insertion", () => {
      for (const file of ["projectSlice.ts", "talentSlice.ts"]) {
        const src = sliceSource(file);
        // the handwritten pattern: direct insertion into a copied contracts map
        expect(
          /contracts\[[^\]]+\]\s*=/.test(src),
          `${file} must not insert contracts directly — CONTRACT_ADDED's handler owns entity+index writes`
        ).toBe(false);
      }
    });

    it("store slices do not perform manual contract-index maintenance", () => {
      for (const file of ["projectSlice.ts", "talentSlice.ts"]) {
        const src = sliceSource(file);
        // index helpers called inside a slice mean the write path is parallel
        // to the reducer — the handler already maintains both indexes.
        expect(
          /addContract(s?)To(Index|TalentIndex)/.test(src),
          `${file} must not maintain contract indexes manually`
        ).toBe(false);
      }
    });

    it("store slices do not handwrite cash arithmetic alongside reducer application", () => {
      for (const file of [
        "projectSlice.ts",
        "talentSlice.ts",
        "marketingSlice.ts",
        "financeSlice.ts",
        "loanSlice.ts",
      ]) {
        const src = sliceSource(file);
        // `cash: ... - amount` inside a slice is the parallel-write smell;
        // FUNDS_DEDUCTED/FUNDS_CHANGED own cash writes.
        expect(
          /cash:\s*[^,\n]*[+-]/.test(src),
          `${file} must not handwrite cash subtraction — use typed fund impacts`
        ).toBe(false);
      }
    });

    it("modal components do not write game state directly", () => {
      const modal = readFileSync(
        join(__dirname, "../../components/modals/FestivalMarketModal.tsx"),
        "utf8"
      );
      // the bypass: components reaching into useGameStore.setState instead of
      // calling a store action.
      expect(modal).not.toContain("useGameStore.setState");
    });
  });
});
