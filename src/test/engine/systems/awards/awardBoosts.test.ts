import { describe, it, expect } from "vitest";
import { computeAwardBoosts } from "@/engine/systems/awards/AwardBoosts";
import { createMockTalent } from "@/test/factories";
import { Award } from "@/engine/types";

const majorWin: Award = {
  id: "awd-1",
  projectId: "p1",
  name: "Best Actor",
  category: "Best Actor",
  body: "Academy Awards",
  status: "won",
  year: 2026,
};

describe("canonical computeAwardBoosts", () => {
  it("grants large boosts for prestigious major-category wins", () => {
    const talent = createMockTalent({ prestige: 50, draw: 50, fee: 1_000_000 });
    const boosts = computeAwardBoosts(talent, majorWin, 1.0, true);
    expect(boosts.prestigeBoost).toBeGreaterThan(20);
    expect(boosts.drawBoost).toBeGreaterThan(0);
    expect(boosts.feeMultiplier).toBeGreaterThan(1.5);
    expect(boosts.egoBoost).toBeGreaterThan(0);
  });

  it("grants smaller boosts for nominations than wins", () => {
    const talent = createMockTalent({ prestige: 50 });
    const win = computeAwardBoosts(talent, majorWin, 1.0, true);
    const nom = computeAwardBoosts(talent, { ...majorWin, status: "nominated" }, 1.0, true);
    expect(nom.prestigeBoost).toBeLessThan(win.prestigeBoost);
    expect(nom.feeMultiplier).toBeLessThan(win.feeMultiplier);
  });

  it("scales by category multiplier (general categories boost everyone less)", () => {
    const talent = createMockTalent({ prestige: 50 });
    const full = computeAwardBoosts(talent, majorWin, 1.0, true);
    const half = computeAwardBoosts(talent, majorWin, 0.5, true);
    expect(half.prestigeBoost).toBeLessThan(full.prestigeBoost);
  });

  it("rewards major categories more than supporting categories", () => {
    const talent = createMockTalent({ prestige: 50 });
    const major = computeAwardBoosts(talent, majorWin, 1.0, false);
    const supporting = computeAwardBoosts(
      talent,
      { ...majorWin, category: "Best Supporting Actor" },
      1.0,
      false
    );
    expect(major.prestigeBoost).toBeGreaterThan(supporting.prestigeBoost);
  });

  it("distinguishes prestigious festival bodies from standard award bodies", () => {
    const talent = createMockTalent({ prestige: 50 });
    const cannes = computeAwardBoosts(
      talent,
      { ...majorWin, body: "Cannes Film Festival" },
      1.0,
      true
    );
    const standard = computeAwardBoosts(talent, { ...majorWin, body: "Golden Globes" }, 1.0, false);
    expect(cannes.prestigeBoost).toBeGreaterThan(standard.prestigeBoost);
  });
});
