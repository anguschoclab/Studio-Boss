import { useUIStore } from "@/store/uiStore";
import { useGameStore } from "@/store/gameStore";
import { formatMoney } from "@/engine/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useEffect, useState } from "react";
import { NewsEvent, NarrativeEvent } from "@/engine/types";
import { NewsStoryModal } from "./NewsStoryModal";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  DollarSign,
  ArrowRight,
  Newspaper,
  Trophy,
  MessageSquare,
} from "lucide-react";

export const WeekSummaryModal = () => {
  const { activeModal, resolveCurrentModal } = useUIStore();
  const snapshots = useGameStore((s) => s.snapshots);
  const [selectedHeadline, setSelectedHeadline] = useState<NewsEvent | null>(null);

  const weekSummary = activeModal?.type === "SUMMARY" ? activeModal.payload : undefined;

  // Resolve in an effect — never during render — so a malformed SUMMARY
  // payload can't crash the queue.
  useEffect(() => {
    if (activeModal?.type === "SUMMARY" && !weekSummary) resolveCurrentModal();
  }, [activeModal, weekSummary, resolveCurrentModal]);

  if (!activeModal || activeModal.type !== "SUMMARY") return null;
  if (!weekSummary) return null;

  const {
    toWeek,
    cashBefore,
    cashAfter,
    totalRevenue,
    totalCosts,
    projectUpdates,
    newsEvents,
    narrativeEvents,
    isQuietWeek,
  } = weekSummary;
  const headlines = newsEvents || [];
  const netDelta = cashAfter - cashBefore;

  // Categorize narrative events
  const crises = narrativeEvents?.filter((e: NarrativeEvent) => e.type === "crisis") || [];
  const positiveUpdates = narrativeEvents?.filter((e: NarrativeEvent) => e.isPositive) || [];
  const generalChatter =
    narrativeEvents?.filter((e: NarrativeEvent) => e.type === "general" && !e.isPositive) || [];

  const isYearEnd = (toWeek - 1) % 52 === 0 && toWeek > 1;
  const currentSnapshot = isYearEnd ? snapshots[snapshots.length - 1] : null;
  const previousSnapshot =
    isYearEnd && snapshots.length > 1 ? snapshots[snapshots.length - 2] : null;

  const displayCashAfter = isYearEnd && currentSnapshot ? currentSnapshot.funds : cashAfter;
  const displayNetDelta =
    isYearEnd && currentSnapshot
      ? currentSnapshot.funds - (previousSnapshot?.funds || 0)
      : netDelta;

  let yearlyDelta = 0;
  if (isYearEnd && currentSnapshot) {
    yearlyDelta = previousSnapshot
      ? currentSnapshot.funds - previousSnapshot.funds
      : currentSnapshot.funds - (cashAfter - totalRevenue + totalCosts);
  }

  return (
    <>
      <Dialog open={true} onOpenChange={() => resolveCurrentModal()}>
        <DialogContent
          className="max-w-xl bg-black/95 backdrop-blur-3xl border border-white/10 shadow-[0_0_100px_rgba(0,0,0,0.9)] p-0 rounded-none overflow-hidden"
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary via-primary/40 to-primary" />

          <div className="p-12 space-y-10">
            <DialogHeader>
              <div className="flex items-center justify-between">
                <DialogTitle
                  className={cn(
                    "font-display text-4xl font-black tracking-tighter uppercase ",
                    isYearEnd ? "text-amber-500" : "text-primary"
                  )}
                >
                  {isYearEnd ? "ANNUAL FISCAL REPORT" : `CYCLE W${toWeek} REPORT`}
                </DialogTitle>
                <div className="px-4 py-2 bg-white/5 border border-white/10 text-[10px] font-black tracking-[0.15em] uppercase text-muted-foreground/40">
                  {isYearEnd ? "YEAR COMPLETED" : "WEEK COMPLETE"}
                </div>
              </div>
            </DialogHeader>

            <div className="space-y-10">
              {/* Yearly Highlight */}
              {isYearEnd && yearlyDelta !== 0 && (
                <div className="p-8 rounded-none bg-amber-500/5 border border-amber-500/20 shadow-2xl relative overflow-hidden group">
                  <div className="absolute inset-0 bg-gradient-to-br from-amber-500/10 via-transparent to-transparent opacity-50" />
                  <div className="relative z-10 flex justify-between items-end">
                    <div>
                      <p className="text-[11px] text-amber-500/40 uppercase font-black tracking-[0.15em] mb-4">
                        ANNUAL NET YIELD
                      </p>
                      <p
                        className={cn(
                          "text-5xl font-display font-black tracking-tighter ",
                          yearlyDelta >= 0 ? "text-emerald-500" : "text-rose-500"
                        )}
                      >
                        {yearlyDelta >= 0 ? "+" : ""}
                        {formatMoney(yearlyDelta).toUpperCase()}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[11px] text-amber-500/40 uppercase font-black tracking-[0.15em] mb-4">
                        FISCAL YEAR
                      </p>
                      <p className="text-5xl font-display font-black text-foreground drop-shadow-2xl">
                        {Math.floor((toWeek - 2) / 52) + 1}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Quiet Week Notice */}
              {isQuietWeek && (
                <div className="p-8 rounded-none bg-white/[0.01] border border-white/5 shadow-2xl relative overflow-hidden">
                  <div className="flex items-center gap-4 mb-4">
                    <MessageSquare className="h-5 w-5 text-muted-foreground/40" />
                    <h4 className="text-[11px] font-black uppercase tracking-[0.15em] text-muted-foreground/40">
                      WEEKLY BRIEFING
                    </h4>
                  </div>
                  <p className="text-sm text-muted-foreground/60 leading-relaxed">
                    Production continues on schedule. No major news. Your CFO notes that cash
                    reserves look healthy.
                  </p>
                </div>
              )}

              {/* The Hits - Positive Updates */}
              {(positiveUpdates.length > 0 ||
                projectUpdates.some((u: string) => u.includes("(+)")) ||
                netDelta > 0) && (
                <div className="space-y-6">
                  <div className="flex items-center gap-4">
                    <Trophy className="h-4 w-4 text-emerald-500" />
                    <h4 className="text-[11px] font-black uppercase tracking-[0.15em] text-emerald-500">
                      THE HITS
                    </h4>
                    <div className="h-px bg-emerald-500/20 flex-1" />
                  </div>
                  <div className="space-y-3">
                    {netDelta > 0 && (
                      <div className="p-4 rounded-none border border-emerald-500/20 bg-emerald-500/5 flex items-center gap-4">
                        <div className="w-1 h-1 bg-emerald-500 shrink-0 rotate-45" />
                        <div className="flex-1 text-sm font-medium text-emerald-500">
                          Net cash flow positive: +{formatMoney(netDelta).toUpperCase()}
                        </div>
                      </div>
                    )}
                    {projectUpdates
                      .filter((u: string) => u.includes("(+)"))
                      .map((u: string, i: number) => (
                        <div
                          key={i}
                          className="p-4 rounded-none border border-emerald-500/20 bg-emerald-500/5 flex items-center gap-4"
                        >
                          <div className="w-1 h-1 bg-emerald-500 shrink-0 rotate-45" />
                          <div className="flex-1 text-sm font-medium text-emerald-500">
                            {u.split("(+")[0]}
                            <span className="ml-2"> (+{u.split("(+")[1]}</span>
                          </div>
                        </div>
                      ))}
                    {positiveUpdates.map((e: NarrativeEvent, i: number) => (
                      <div
                        key={i}
                        className="p-4 rounded-none border border-emerald-500/20 bg-emerald-500/5 flex items-center gap-4"
                      >
                        <div className="w-1 h-1 bg-emerald-500 shrink-0 rotate-45" />
                        <div className="flex-1 text-sm font-medium text-emerald-500">{e.title}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Problems - Crises and Issues */}
              {(crises.length > 0 ||
                projectUpdates.some((u: string) => u.includes("(-)")) ||
                netDelta < -500_000) && (
                <div className="space-y-6">
                  <div className="flex items-center gap-4">
                    <AlertTriangle className="h-4 w-4 text-amber-500" />
                    <h4 className="text-[11px] font-black uppercase tracking-[0.15em] text-amber-500">
                      REQUIRES ATTENTION
                    </h4>
                    <div className="h-px bg-amber-500/20 flex-1" />
                  </div>
                  <div className="space-y-3">
                    {netDelta < -500_000 && (
                      <div className="p-4 rounded-none border border-amber-500/20 bg-amber-500/5 flex items-center gap-4">
                        <div className="w-1 h-1 bg-amber-500 shrink-0 rotate-45" />
                        <div className="flex-1 text-sm font-medium text-amber-500">
                          Significant cash burn: {formatMoney(netDelta).toUpperCase()}
                        </div>
                      </div>
                    )}
                    {crises.map((e: NarrativeEvent, i: number) => (
                      <div
                        key={i}
                        className="p-4 rounded-none border border-amber-500/30 bg-amber-500/10 flex items-center gap-4"
                      >
                        <div className="w-1 h-1 bg-amber-500 shrink-0 rotate-45" />
                        <div className="flex-1 text-sm font-medium text-amber-500">{e.title}</div>
                      </div>
                    ))}
                    {projectUpdates
                      .filter((u: string) => u.includes("(-)"))
                      .map((u: string, i: number) => (
                        <div
                          key={i}
                          className="p-4 rounded-none border border-amber-500/20 bg-amber-500/5 flex items-center gap-4"
                        >
                          <div className="w-1 h-1 bg-amber-500 shrink-0 rotate-45" />
                          <div className="flex-1 text-sm font-medium text-amber-500">
                            {u.split("(-)")[0]}
                            <span className="ml-2"> (-{u.split("(-)")[1]}</span>
                          </div>
                        </div>
                      ))}
                  </div>
                </div>
              )}

              {/* Staff Chatter - Narrative Events */}
              {generalChatter.length > 0 && (
                <div className="space-y-6">
                  <div className="flex items-center gap-4">
                    <MessageSquare className="h-4 w-4 text-secondary" />
                    <h4 className="text-[11px] font-black uppercase tracking-[0.15em] text-secondary">
                      STAFF CHATTER
                    </h4>
                    <div className="h-px bg-secondary/20 flex-1" />
                  </div>
                  <div className="space-y-3">
                    {generalChatter.map((e: NarrativeEvent, i: number) => (
                      <div
                        key={i}
                        className="p-4 rounded-none border border-white/5 bg-white/[0.01] flex items-center gap-4 hover:border-white/10 transition-colors"
                      >
                        <div className="w-1 h-1 bg-secondary shrink-0 rotate-45" />
                        <div className="flex-1 text-sm font-medium text-foreground/70">
                          {e.title}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Financial Summary */}
              <div className="space-y-6">
                <div className="flex items-center gap-4">
                  <DollarSign className="h-4 w-4 text-primary" />
                  <h4 className="text-[11px] font-black uppercase tracking-[0.15em] text-primary">
                    FINANCIAL SUMMARY
                  </h4>
                  <div className="h-px bg-primary/20 flex-1" />
                </div>

                <div className="grid grid-cols-3 gap-6">
                  <div className="p-6 rounded-none border border-white/5 bg-white/[0.02] backdrop-blur-3xl shadow-2xl">
                    <p className="text-[10px] text-muted-foreground/30 font-black uppercase tracking-[0.15em] mb-3">
                      GROSS REVENUE
                    </p>
                    <p className="text-2xl font-display font-black text-emerald-500 tracking-tighter">
                      +{formatMoney(totalRevenue).toUpperCase()}
                    </p>
                  </div>
                  <div className="p-6 rounded-none border border-white/5 bg-white/[0.02] backdrop-blur-3xl shadow-2xl">
                    <p className="text-[10px] text-muted-foreground/30 font-black uppercase tracking-[0.15em] mb-3">
                      OPERATING COSTS
                    </p>
                    <p className="text-2xl font-display font-black text-rose-500 tracking-tighter">
                      -{formatMoney(totalCosts).toUpperCase()}
                    </p>
                  </div>
                  <div className="p-6 rounded-none border border-white/5 bg-white/[0.02] backdrop-blur-3xl shadow-2xl">
                    <p className="text-[10px] text-muted-foreground/30 font-black uppercase tracking-[0.15em] mb-3">
                      NET CASH FLOW
                    </p>
                    <p
                      className={cn(
                        "text-2xl font-display font-black tracking-tighter",
                        displayNetDelta >= 0 ? "text-emerald-500" : "text-rose-500"
                      )}
                    >
                      {displayNetDelta >= 0 ? "+" : ""}
                      {formatMoney(displayNetDelta).toUpperCase()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-center gap-8 py-4 bg-black/40 border-y border-white/5">
                  <div className="flex items-center gap-4">
                    <span className="text-[10px] font-black uppercase tracking-[0.15em] text-muted-foreground/20">
                      OPENING CASH:
                    </span>
                    <span className="text-sm font-black text-muted-foreground/40">
                      {formatMoney(cashBefore).toUpperCase()}
                    </span>
                  </div>
                  <ArrowRight className="h-4 w-4 text-white/5" />
                  <div className="flex items-center gap-4">
                    <span className="text-[10px] font-black uppercase tracking-[0.15em] text-primary/40">
                      CLOSING CASH:
                    </span>
                    <span
                      className={cn(
                        "text-xl font-black ",
                        displayCashAfter < 0 ? "text-rose-500" : "text-primary"
                      )}
                    >
                      {formatMoney(displayCashAfter).toUpperCase()}
                    </span>
                  </div>
                </div>
              </div>

              {/* Headlines */}
              {headlines.length > 0 && (
                <div className="space-y-6">
                  <div className="flex items-center gap-4">
                    <Newspaper className="h-4 w-4 text-muted-foreground/40" />
                    <h4 className="text-[11px] font-black uppercase tracking-[0.15em] text-muted-foreground/40">
                      THE TRADES SUMMARY
                    </h4>
                    <div className="h-px bg-white/5 flex-1" />
                  </div>
                  <div className="grid grid-cols-1 gap-3">
                    {headlines.map((h: NewsEvent) => (
                      <button
                        key={h.id}
                        onClick={() => setSelectedHeadline(h)}
                        className="w-full text-left text-[11px] font-black text-muted-foreground/30 hover:text-primary transition-all duration-700 p-5 rounded-none bg-black border border-white/5 hover:border-primary/40 group flex items-center gap-6"
                      >
                        <div className="w-2 h-2 bg-white/10 group-hover:bg-primary group-hover:rotate-90 transition-all duration-700 shrink-0" />
                        <span className="tracking-tight uppercase">{h.headline}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="bg-black/80 border-t border-white/5 p-8">
            <button
              onClick={resolveCurrentModal}
              className="w-full h-16 bg-primary text-black font-display font-black uppercase tracking-[0.15em] text-xs hover:shadow-[0_0_80px_rgba(var(--primary),0.5)] hover:scale-[1.02] active:scale-95 transition-all duration-700 group relative overflow-hidden"
            >
              <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/40 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-1000" />
              CONFIRM REPORT AND CONTINUE
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <NewsStoryModal
        headline={selectedHeadline}
        open={!!selectedHeadline}
        onClose={() => setSelectedHeadline(null)}
      />
    </>
  );
};
