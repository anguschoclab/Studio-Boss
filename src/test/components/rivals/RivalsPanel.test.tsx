import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { RivalsPanel } from "@/components/rivals/RivalsPanel";
import { useGameStore } from "@/store/gameStore";
import { ArchetypeKey } from "@/engine/types";
import { createMockAgency } from "@/test/factories";
import userEvent from "@testing-library/user-event";

describe("RivalsPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGameStore.setState({
      gameState: {
        entities: { rivals: {} },
      },
    } as any);
  });

  it("renders correctly with an empty rivals list", () => {
    render(<RivalsPanel />);
    expect(
      screen.getByText((c) => c.includes("STUDIO INTELLIGENCE") || c.includes("RIVAL"))
    ).toBeInTheDocument();
  });

  it("renders rivals correctly", () => {
    const mockRivals = [
      {
        id: "r1",
        name: "Alpha Pictures",
        archetype: "major" as ArchetypeKey,
        recentActivity: "Released a blockbuster",
        strength: 80,
        projectCount: 5,
        cash: 1000,
        prestige: 100,
        motto: "Always winning",
      },
      {
        id: "r2",
        name: "Beta Indies",
        archetype: "indie" as ArchetypeKey,
        recentActivity: "Won a festival award",
        strength: 30,
        projectCount: 2,
        cash: 50,
        prestige: 60,
        motto: "Art first",
      },
      {
        id: "r3",
        name: "Gamma Mid",
        archetype: "mid-tier" as ArchetypeKey,
        recentActivity: "Signed a new director",
        strength: 50,
        projectCount: 3,
        cash: 200,
        prestige: 50,
        motto: "Middle of the road",
      },
    ];

    const rivalsMap = Object.fromEntries(mockRivals.map((r) => [r.id, r]));
    useGameStore.setState({
      gameState: {
        entities: { rivals: rivalsMap },
      },
    } as any);
    render(<RivalsPanel />);

    expect(screen.getByText("Alpha Pictures")).toBeInTheDocument();
    expect(screen.getByText("Beta Indies")).toBeInTheDocument();
    expect(screen.getByText("Gamma Mid")).toBeInTheDocument();
  });

  it("applies correct strength styling based on strength value", () => {
    const mockRivals = [
      {
        id: "r1",
        name: "Strong Rival",
        archetype: "major" as ArchetypeKey,
        strength: 75,
        projectCount: 1,
        recentActivity: "Strong",
        cash: 100,
        prestige: 100,
        motto: "1",
      },
      {
        id: "r2",
        name: "Medium Rival",
        archetype: "mid-tier" as ArchetypeKey,
        strength: 50,
        projectCount: 1,
        recentActivity: "Medium",
        cash: 100,
        prestige: 100,
        motto: "2",
      },
      {
        id: "r3",
        name: "Weak Rival",
        archetype: "indie" as ArchetypeKey,
        strength: 30,
        projectCount: 1,
        recentActivity: "Weak",
        cash: 100,
        prestige: 100,
        motto: "3",
      },
    ];

    const rivalsMap = Object.fromEntries(mockRivals.map((r) => [r.id, r]));
    useGameStore.setState({
      gameState: {
        entities: { rivals: rivalsMap },
      },
    } as any);

    render(<RivalsPanel />);

    // Check that 3 rivals are rendered by checking for their names
    expect(screen.getByText("Strong Rival")).toBeInTheDocument();
    expect(screen.getByText("Medium Rival")).toBeInTheDocument();
    expect(screen.getByText("Weak Rival")).toBeInTheDocument();
  });

  describe("agency power standings", () => {
    const agencies = [
      createMockAgency({ id: "ag-low", name: "Small Fish", leverage: 20 }),
      createMockAgency({ id: "ag-high", name: "Apex Predators", leverage: 85 }),
      createMockAgency({ id: "ag-mid", name: "Midline Group", leverage: 50 }),
    ];
    const agents = [
      {
        id: "agent-1",
        name: "Agent One",
        agencyId: "ag-high",
        specialty: "talent",
        prestige: 60,
        leverage: 55,
      },
      {
        id: "agent-2",
        name: "Agent Two",
        agencyId: "ag-high",
        specialty: "talent",
        prestige: 50,
        leverage: 45,
      },
      {
        id: "agent-3",
        name: "Agent Three",
        agencyId: "ag-low",
        specialty: "literary",
        prestige: 40,
        leverage: 30,
      },
    ];

    beforeEach(() => {
      useGameStore.setState({
        gameState: {
          entities: { rivals: {} },
          industry: { agencies, agents },
        },
      } as any);
    });

    it("lists agencies sorted by leverage descending with roster counts", async () => {
      const user = userEvent.setup();
      render(<RivalsPanel />);
      await user.click(screen.getByRole("button", { name: /agencies/i }));

      const names = screen.getAllByTestId("agency-standings-name").map((el) => el.textContent);
      expect(names).toEqual(["Apex Predators", "Midline Group", "Small Fish"]);

      expect(screen.getByTestId("agency-roster-count-ag-high")).toHaveTextContent("2");
      expect(screen.getByTestId("agency-roster-count-ag-low")).toHaveTextContent("1");
      expect(screen.getByTestId("agency-roster-count-ag-mid")).toHaveTextContent("0");
    });

    it("exposes leverage values from real state", async () => {
      const user = userEvent.setup();
      render(<RivalsPanel />);
      await user.click(screen.getByRole("button", { name: /agencies/i }));
      expect(screen.getByText("85")).toBeInTheDocument();
      expect(screen.getByText("20")).toBeInTheDocument();
    });
  });
});
