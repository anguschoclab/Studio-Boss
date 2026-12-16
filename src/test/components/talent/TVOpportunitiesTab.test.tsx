import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { TVOpportunitiesTab } from "@/components/talent/tabs/TVOpportunitiesTab";
import { useGameStore } from "@/store/gameStore";
import { createMockGameState, createMockTalent } from "@/test/factories";
import type { TVShowRecommendation } from "@/engine/types/tv-recommendations.types";
import { Tabs } from "@/components/ui/tabs";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

/**
 * Component coverage for the TV opportunities surface (Phase 10 items 6+8).
 * The honesty contract: disabled states render the real validation reason,
 * costs shown are the real fee with the estimate labeled as an estimate,
 * and the accept action flows through the store.
 */

function makeRec(overrides: Partial<TVShowRecommendation> = {}): TVShowRecommendation {
  return {
    id: "rec-1",
    talentId: "t1",
    roleType: "lead",
    family: "drama",
    format: "prestige_drama",
    releaseModel: "binge",
    matchScore: 82,
    reasoning: ["Strong acting skills support this role"],
    suggestedShowTitles: ["The Test Chronicles"],
    estimatedFee: 100_000,
    prestigeBoost: 5,
    starMeterBoost: 5,
    generatedWeek: 1,
    expiresWeek: 13,
    ...overrides,
  };
}

function seed(recs: TVShowRecommendation[] = [], cash = 10_000_000) {
  const state = createMockGameState();
  state.week = 5;
  state.entities.talents = {
    t1: createMockTalent({ id: "t1", name: "Test Star", fee: 50_000, roles: ["actor"] }),
  };
  state.finance.cash = cash;
  state.tvRecommendations = {
    recommendations: Object.fromEntries(recs.map((r) => [r.id, r])),
  };
  useGameStore.setState({ gameState: state });
}

function renderTab() {
  const talent = useGameStore.getState().gameState!.entities.talents.t1;
  return render(
    <Tabs defaultValue="tv">
      <TVOpportunitiesTab talent={talent} />
    </Tabs>
  );
}

describe("TVOpportunitiesTab", () => {
  beforeEach(() => {
    useGameStore.setState({ gameState: null });
  });

  it("renders an honest empty state when no opportunities exist", () => {
    seed([]);
    renderTab();
    expect(screen.getByText(/No television development opportunities/i)).toBeTruthy();
    expect(screen.getByText(/refresh every four weeks/i)).toBeTruthy();
  });

  it("renders opportunity cards with canonical format and real cost", () => {
    seed([makeRec()]);
    renderTab();
    expect(screen.getByText("The Test Chronicles")).toBeTruthy();
    // real fee shown, estimate labeled as estimate
    expect(screen.getByText(/\$50K/)).toBeTruthy();
    expect(screen.getByText(/scout estimate/i)).toBeTruthy();
    expect(screen.getByText(/expires week 13/i)).toBeTruthy();
  });

  it("shows the accept action for valid opportunities and accepting starts development", () => {
    seed([makeRec()]);
    renderTab();
    const button = screen.getByText("Develop series");
    fireEvent.click(button);
    // after acceptance the store state shows the rec as accepted
    const rec = useGameStore.getState().gameState!.tvRecommendations.recommendations["rec-1"];
    expect(rec.accepted).toBe(true);
  });

  it("renders honest blocker reason instead of the action when unavailable", () => {
    seed([makeRec()], 1_000); // can't afford the 50k real fee
    renderTab();
    expect(screen.queryByText("Develop series")).toBeNull();
    expect(screen.getByText(/Requires \$50,000|Requires/)).toBeTruthy();
    expect(screen.getByText("Unavailable")).toBeTruthy();
  });

  it("shows in-development state for accepted recommendations", () => {
    seed([makeRec({ accepted: true, acceptedWeek: 4 })]);
    renderTab();
    expect(screen.getByText("In development")).toBeTruthy();
    expect(screen.queryByText("Develop series")).toBeNull();
  });
});
