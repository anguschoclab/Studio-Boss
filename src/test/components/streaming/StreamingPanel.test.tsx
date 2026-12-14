import { describe, expect, it, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { StreamingPanel } from "@/components/streaming/StreamingPanel";
import { useGameStore } from "@/store/gameStore";
import { createMockBuyer, createMockGameState } from "@/test/factories";

vi.mock("@/store/gameStore", () => ({
  useGameStore: vi.fn(),
}));

vi.mock("@/components/ui/scroll-area", () => ({
  ScrollArea: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/streaming/components/PlatformCard", () => ({
  PlatformCard: () => <div data-testid="platform-card" />,
}));

vi.mock("@/components/streaming/components/DealModal", () => ({
  DealModal: () => <div data-testid="deal-modal" />,
}));

vi.mock("@/components/streaming/components/MAHistoryFeed", () => ({
  MAHistoryFeed: () => <div data-testid="ma-history-feed" />,
}));

function renderWithBuyers(buyers: ReturnType<typeof createMockBuyer>[]) {
  const gameState = createMockGameState({
    market: { opportunities: [], trends: [], activeMarketEvents: [], buyers },
  });
  vi.mocked(useGameStore).mockImplementation((selector: any) => selector({ gameState }));
  return render(<StreamingPanel />);
}

describe("StreamingPanel platform statistics", () => {
  beforeEach(() => vi.clearAllMocks());

  it("counts only unacquired platforms as active and only acquired platforms as mergers", () => {
    const activeStreamer = createMockBuyer({
      id: "stream-active",
      archetype: "streamer",
      subscribers: 2_000_000,
      subscriberHistory: [
        { week: 1, count: 1_500_000 },
        { week: 2, count: 2_000_000 },
      ],
    });
    const activeNetwork = createMockBuyer({ id: "network-active", archetype: "network" });
    const acquiredStreamer = createMockBuyer({
      id: "stream-acquired",
      name: "Stream Acquired",
      archetype: "streamer",
      subscribers: 10_000_000,
      acquiredBy: "stream-active",
      parentCompany: "Stream Active",
    });

    const { container } = renderWithBuyers([activeStreamer, activeNetwork, acquiredStreamer]);
    const text = container.textContent ?? "";

    expect(text).toContain("+500K");
    expect(text).toContain("ACTIVE CONGLOMERATES");
    expect(text).toContain("2 GLOBAL");
    expect(text).toContain("MERGERS");
    expect(text).toContain("ABSORBED");
    expect(text).toContain("Stream Acquired");
  });

  it("treats a streamer with no prior subscriber snapshot as zero growth", () => {
    const streamer = createMockBuyer({
      id: "stream-flat",
      archetype: "streamer",
      subscribers: 750_000,
      subscriberHistory: [{ week: 1, count: 750_000 }],
    });

    const { container } = renderWithBuyers([streamer]);

    expect(container.textContent).toContain("+0");
    expect(container.textContent).toContain("1 GLOBAL");
  });
});
