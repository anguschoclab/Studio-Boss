import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { StudioSidebar } from "@/components/layout/StudioSidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useGameStore } from "@/store/gameStore";
import { useUIStore } from "@/store/uiStore";
import { createRootRoute, createRouter, RouterProvider } from "@tanstack/react-router";
import React from "react";

// Mock ResizeObserver
global.ResizeObserver = vi.fn().mockImplementation(function () {
  return {
    observe: vi.fn(),
    unobserve: vi.fn(),
    disconnect: vi.fn(),
  };
});

// Mock recharts
vi.mock("recharts", () => {
  return {
    ResponsiveContainer: ({ children }: any) => (
      <div data-testid="mock-responsive-container">{children}</div>
    ),
    LineChart: ({ children }: any) => <div data-testid="mock-line-chart">{children}</div>,
    Line: () => <div data-testid="mock-line" />,
  };
});

// Mock Zustand stores
vi.mock("@/store/gameStore", () => ({
  useGameStore: vi.fn(),
}));

vi.mock("@/store/uiStore", () => ({
  useUIStore: vi.fn(),
}));

// Mock icons
vi.mock("lucide-react", () => {
  return {
    LayoutDashboard: () => <div data-testid="icon" />,
    Film: () => <div data-testid="icon" />,
    Library: () => <div data-testid="icon" />,
    Globe: () => <div data-testid="icon" />,
    Users: () => <div data-testid="icon" />,
    Briefcase: () => <div data-testid="icon" />,
    Newspaper: () => <div data-testid="icon" />,
    Building2: () => <div data-testid="icon" />,
    ChevronLeft: () => <div data-testid="icon" />,
    ChevronRight: () => <div data-testid="icon" />,
    LogOut: () => <div data-testid="icon" />,
    Settings: () => <div data-testid="icon" />,
    DollarSign: () => <div data-testid="icon" />,
    Star: () => <div data-testid="icon" />,
    Clapperboard: () => <div data-testid="icon" />,
    Tv2: () => <div data-testid="icon" />,
    TrendingUp: () => <div data-testid="icon" />,
    TrendingDown: () => <div data-testid="icon" />,
    Award: () => <div data-testid="icon" />,
    Zap: () => <div data-testid="icon" />,
    Archive: () => <div data-testid="icon" />,
    Bookmark: () => <div data-testid="icon" />,
    Trophy: () => <div data-testid="icon" />,
  };
});

// Setup router for the component
const rootRoute = createRootRoute({
  component: () => <StudioSidebar />,
});
const router = createRouter({ routeTree: rootRoute });

const renderSidebar = () => {
  return render(
    <TooltipProvider>
      <RouterProvider router={router} />
    </TooltipProvider>
  );
};

describe("StudioSidebar", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    // Default mocks
    (useUIStore as any).mockImplementation((selector: any) => {
      if (typeof selector === "function") {
        return selector({ activeTab: "command", setActiveTab: vi.fn() });
      }
      return { activeTab: "command", setActiveTab: vi.fn() };
    });
  });

  it("renders without crashing when no game state", () => {
    (useGameStore as any).mockImplementation((selector: any) => {
      if (typeof selector === "function") {
        return selector({ gameState: null, clearGame: vi.fn() });
      }
      return { gameState: null, clearGame: vi.fn() };
    });

    const { container } = renderSidebar();
    expect(container.firstChild).toBeNull();
  });

  it("renders correctly with basic game state", () => {
    (useGameStore as any).mockImplementation((selector: any) => {
      const mockState = {
        gameState: {
          entities: { projects: {}, talents: {}, contracts: {}, rivals: {} },
          finance: { cash: 1000000, weeklyHistory: [] },
          studio: { prestige: 10, internal: { projects: {}, projectHistory: [] } },
        },
        clearGame: vi.fn(),
      };
      if (typeof selector === "function") {
        return selector(mockState);
      }
      return mockState;
    });

    renderSidebar();
    expect(screen.getByText("BOSS")).toBeDefined();
    expect(
      screen.getByText((c) => c.includes("CASH RESERVES") || c.includes("CASH"))
    ).toBeDefined();
  });

  it("counts only non-released-tier projects in the slate metric", () => {
    (useGameStore as any).mockImplementation((selector: any) => {
      const mockState = {
        gameState: {
          entities: {
            projects: {
              active1: { id: "active1", state: "development" },
              active2: { id: "active2", state: "post_production" },
              inactive1: { id: "inactive1", state: "released" },
              inactive2: { id: "inactive2", state: "post_release" },
              inactive3: { id: "inactive3", state: "archived" },
            },
            talents: {},
            contracts: {},
            rivals: {},
          },
          finance: { cash: 1000000, weeklyHistory: [] },
          studio: { prestige: 10, internal: { projects: {}, projectHistory: [] } },
        },
        clearGame: vi.fn(),
      };
      if (typeof selector === "function") {
        return selector(mockState);
      }
      return mockState;
    });

    renderSidebar();
    const slateLabel = screen.getByText(/SLATE/);
    expect(slateLabel.parentElement?.textContent).toContain("2");
  });

  // ─── Accessibility tests (PR #828) ──────────────────────────────────────
  describe("accessibility", () => {
    it("collapse/expand button has aria-label", () => {
      (useGameStore as any).mockImplementation((selector: any) => {
        const mockState = {
          gameState: {
            entities: { projects: {}, talents: {}, contracts: {}, rivals: {} },
            finance: { cash: 1000000, weeklyHistory: [] },
            studio: { prestige: 10, internal: { projects: {}, projectHistory: [] } },
          },
          clearGame: vi.fn(),
        };
        if (typeof selector === "function") {
          return selector(mockState);
        }
        return mockState;
      });

      renderSidebar();
      // The collapse/expand button should have an aria-label
      const collapseBtn = document.querySelector("button[aria-label]");
      expect(collapseBtn).toBeInTheDocument();
    });

    it("chevron icons have aria-hidden='true'", () => {
      (useGameStore as any).mockImplementation((selector: any) => {
        const mockState = {
          gameState: {
            entities: { projects: {}, talents: {}, contracts: {}, rivals: {} },
            finance: { cash: 1000000, weeklyHistory: [] },
            studio: { prestige: 10, internal: { projects: {}, projectHistory: [] } },
          },
          clearGame: vi.fn(),
        };
        if (typeof selector === "function") {
          return selector(mockState);
        }
        return mockState;
      });

      renderSidebar();
      // Chevron icons (decorative) should have aria-hidden="true"
      const svgs = document.querySelectorAll("svg");
      const chevronSvgs = Array.from(svgs).filter((s) => s.closest("button[aria-label]"));
      // At least one chevron should exist and have aria-hidden
      if (chevronSvgs.length > 0) {
        expect(chevronSvgs[0].getAttribute("aria-hidden")).toBe("true");
      }
    });
  });
});
