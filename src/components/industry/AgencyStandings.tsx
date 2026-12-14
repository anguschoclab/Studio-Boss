import React from "react";
import { useGameStore } from "@/store/gameStore";
import { Card, CardContent } from "@/components/ui/card";
import { Users, Zap } from "lucide-react";

/**
 * Agency power standings — surfaces the real `state.industry.agencies`
 * leverage hierarchy and each agency's agent roster. This is the only live
 * view of the agency layer that drives negotiations in AgentBrain.
 */
const EMPTY_ARRAY: never[] = [];

export const AgencyStandings: React.FC = () => {
  // Stable empty-array fallback: a fresh `|| []` each render would invalidate
  // the useMemo dependencies below on every render.
  const agencies = useGameStore((s) => s.gameState?.industry.agencies) ?? EMPTY_ARRAY;
  const agents = useGameStore((s) => s.gameState?.industry.agents) ?? EMPTY_ARRAY;

  const rosterCounts = React.useMemo(() => {
    const counts: Record<string, number> = {};
    for (const agent of agents) {
      if (agent.agencyId) {
        counts[agent.agencyId] = (counts[agent.agencyId] || 0) + 1;
      }
    }
    return counts;
  }, [agents]);

  const sorted = React.useMemo(
    () => [...agencies].sort((a, b) => b.leverage - a.leverage),
    [agencies]
  );

  if (sorted.length === 0) {
    return (
      <div className="text-muted-foreground/40 text-[10px] uppercase font-black tracking-[0.2em] italic p-8">
        No agencies active in the market.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 pb-6 border-b border-white/5">
        <Zap className="w-5 h-5 text-primary" />
        <h3 className="font-display text-base font-black uppercase tracking-tighter italic text-foreground/90">
          Agency Power Index
        </h3>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {sorted.map((agency) => (
          <Card key={agency.id} className="glass-card border-white/5 bg-white/[0.01]">
            <CardContent className="p-5 space-y-4">
              <div className="flex justify-between items-start">
                <div>
                  <h4
                    data-testid="agency-standings-name"
                    className="font-display font-black text-base tracking-tighter uppercase italic leading-none"
                  >
                    {agency.name}
                  </h4>
                  <span className="text-[8px] uppercase font-black text-muted-foreground/40 tracking-[0.2em]">
                    {agency.archetype} / {agency.culture}
                  </span>
                </div>
                <div className="px-2 py-0.5 bg-white/5 border border-white/10">
                  <span className="text-[9px] font-display font-black uppercase tracking-widest">
                    LEV {agency.leverage}
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex justify-between text-[8px] uppercase font-black tracking-[0.2em] text-muted-foreground/40">
                  <span>Negotiation Leverage</span>
                  <span>{agency.leverage}</span>
                </div>
                <div className="h-1 w-full bg-white/5 overflow-hidden">
                  <div
                    className="h-full bg-primary"
                    style={{ width: `${Math.min(100, Math.max(0, agency.leverage))}%` }}
                  />
                </div>
              </div>

              <div className="flex items-center gap-2 text-[8px] font-black uppercase tracking-[0.2em] text-muted-foreground/40">
                <Users className="w-3 h-3 text-secondary" />
                <span data-testid={`agency-roster-count-${agency.id}`}>
                  {rosterCounts[agency.id] || 0} agents
                </span>
                <span className="ml-auto">Prestige {agency.prestige}</span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};
