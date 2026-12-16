import { describe, it, expect } from "vitest";
import { impacts } from "@/engine/core/impacts";
import type { StateImpact, HeadlineCategory } from "@/engine/types";

describe("typed impact constructors", () => {
  // ── newsAdded ──
  it("newsAdded builds a NEWS_ADDED impact", () => {
    const i = impacts.newsAdded({ headline: "H", description: "D", category: "market" });
    expect(i.type).toBe("NEWS_ADDED");
    expect(i.payload.headline).toBe("H");
    expect(i.payload.description).toBe("D");
    expect(i.payload.category).toBe("market");
  });

  it("newsAdded accepts all 13 HeadlineCategory values", () => {
    const categories: HeadlineCategory[] = [
      "rival",
      "market",
      "talent",
      "awards",
      "general",
      "rumor",
      "scandal",
      "box_office",
      "business",
      "industry",
      "cancellation",
      "festival",
      "development",
    ];
    for (const c of categories) {
      const i = impacts.newsAdded({ headline: "X", category: c });
      expect(i.payload.category).toBe(c);
    }
  });

  it("newsAdded accepts optional id and publication", () => {
    const i = impacts.newsAdded({ headline: "H", id: "n1", publication: "Variety" });
    expect(i.payload.id).toBe("n1");
    expect(i.payload.publication).toBe("Variety");
  });

  it("newsAdded works with only headline (minimum required field)", () => {
    const i = impacts.newsAdded({ headline: "H" });
    expect(i.type).toBe("NEWS_ADDED");
    expect(i.payload.headline).toBe("H");
    expect(i.payload.description).toBeUndefined();
    expect(i.payload.category).toBeUndefined();
  });

  // ── fundsDeducted ──
  it("fundsDeducted builds a FUNDS_DEDUCTED impact", () => {
    const i = impacts.fundsDeducted(500);
    expect(i.type).toBe("FUNDS_DEDUCTED");
    expect(i.payload!.amount).toBe(500);
  });

  // ── fundsChanged ──
  it("fundsChanged builds a FUNDS_CHANGED impact", () => {
    const i = impacts.fundsChanged(500);
    expect(i.type).toBe("FUNDS_CHANGED");
    expect(i.payload.amount).toBe(500);
  });

  it("fundsChanged accepts negative amounts", () => {
    const i = impacts.fundsChanged(-100);
    expect(i.payload.amount).toBe(-100);
  });

  // ── rivalUpdated ──
  it("rivalUpdated carries rivalId and a partial update", () => {
    const i = impacts.rivalUpdated("r1", { cash: 10 });
    expect(i.type).toBe("RIVAL_UPDATED");
    expect(i.payload.rivalId).toBe("r1");
    expect(i.payload.update.cash).toBe(10);
  });

  it("rivalUpdated works with empty update object", () => {
    const i = impacts.rivalUpdated("r1", {});
    expect(i.payload.rivalId).toBe("r1");
    expect(i.payload.update).toEqual({});
  });

  // ── franchiseUpdated ──
  it("franchiseUpdated carries franchiseId and update", () => {
    const i = impacts.franchiseUpdated("f1", { ownerId: "PLAYER" });
    expect(i.type).toBe("FRANCHISE_UPDATED");
    expect(i.payload.franchiseId).toBe("f1");
    expect(i.payload.update.ownerId).toBe("PLAYER");
  });



  // ── decisionCreated / decisionResolved ──
  it("decisionCreated builds a canonical decision with stable id and priority", () => {
    const i = impacts.decisionCreated("crisis-c1", "CRISIS", { projectId: "p1" }, 3, 100);
    expect(i.type).toBe("DECISION_CREATED");
    const d = i.payload.decision as {
      id: string;
      type: string;
      createdWeek: number;
      priority: number;
      payload: { projectId?: string };
    };
    expect(d.id).toBe("crisis-c1");
    expect(d.type).toBe("CRISIS");
    expect(d.createdWeek).toBe(3);
    expect(d.priority).toBe(100);
    expect(d.payload.projectId).toBe("p1");
  });

  it("decisionCreated defaults priority to 10", () => {
    const i = impacts.decisionCreated("g-p1", "GREENLIGHT_DECISION", { projectId: "p1" }, 1);
    expect((i.payload.decision as { priority: number }).priority).toBe(10);
  });

  it("decisionResolved carries the decision id", () => {
    const i = impacts.decisionResolved("crisis-c1");
    expect(i.type).toBe("DECISION_RESOLVED");
    expect(i.payload.decisionId).toBe("crisis-c1");
  });

  // ── projectUpdated ──
  it("projectUpdated carries projectId and update", () => {
    const i = impacts.projectUpdated("p1", { state: "archived" });
    expect(i.type).toBe("PROJECT_UPDATED");
    expect(i.payload.projectId).toBe("p1");
    expect(i.payload.update.state).toBe("archived");
  });

  // ── buyerUpdated ──
  it("buyerUpdated carries buyerId and update", () => {
    const i = impacts.buyerUpdated("b1", { ownerId: undefined });
    expect(i.type).toBe("BUYER_UPDATED");
    expect(i.payload.buyerId).toBe("b1");
    expect(i.payload.update.ownerId).toBeUndefined();
  });

  // ── prestigeChanged ──
  it("prestigeChanged builds a PRESTIGE_CHANGED impact", () => {
    const i = impacts.prestigeChanged(15);
    expect(i.type).toBe("PRESTIGE_CHANGED");
    expect(i.payload.amount).toBe(15);
  });

  it("prestigeChanged accepts negative amounts", () => {
    const i = impacts.prestigeChanged(-10);
    expect(i.payload.amount).toBe(-10);
  });

  // ── talentUpdated ──
  it("talentUpdated carries talentId and update", () => {
    const i = impacts.talentUpdated("t1", { razzieWinner: true });
    expect(i.type).toBe("TALENT_UPDATED");
    expect(i.payload.talentId).toBe("t1");
    expect(i.payload.update.razzieWinner).toBe(true);
  });

  // ── Type-level compile checks ──
  it("all constructors return values assignable to StateImpact", () => {
    const _check: StateImpact[] = [
      impacts.newsAdded({ headline: "H" }),
      impacts.fundsDeducted(100),
      impacts.fundsChanged(100),
      impacts.rivalUpdated("r1", { cash: 10 }),
      impacts.franchiseUpdated("f1", { ownerId: "P" }),
      impacts.decisionCreated("c-1", "CRISIS", {}, 1),
      impacts.projectUpdated("p1", { state: "archived" }),
      impacts.buyerUpdated("b1", { ownerId: undefined }),
      impacts.prestigeChanged(10),
      impacts.talentUpdated("t1", { razzieWinner: true }),
    ];
    expect(_check.length).toBe(10);
  });
});
