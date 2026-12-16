import { useMemo } from "react";
import { Talent } from "@/engine/types/talent.types";
import { TabsContent } from "@/components/ui/tabs";
import { useGameStore } from "@/store/gameStore";
import { getTVRecommendationsForTalent, validateTVRecommendationAcceptance } from "@/engine/public";
import { TV_FORMATS } from "@/engine/data/tvFormats";
import { formatMoney } from "@/engine/utils";
import { Tv, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";

/**
 * TV development opportunities for a talent (Phase 10 item 6).
 *
 * Honesty contract: every blocker the accept button shows comes from the same
 * validation function the action runs — the disabled state IS the rejection
 * reason, never a divergent guess. Costs shown are the talent's real fee,
 * with the scouting estimate labeled as an estimate.
 */
export const TVOpportunitiesTab = ({ talent }: { talent: Talent }) => {
  const gameState = useGameStore((s) => s.gameState);
  const acceptTVRecommendation = useGameStore((s) => s.acceptTVRecommendation);

  const recommendations = useMemo(
    () => (gameState ? getTVRecommendationsForTalent(talent.id, gameState) : []),
    [gameState, talent.id]
  );

  const cards = useMemo(() => {
    if (!gameState) return [];
    return recommendations.map((rec) => ({
      rec,
      validation: validateTVRecommendationAcceptance(gameState, rec.id),
    }));
  }, [gameState, recommendations]);

  const handleAccept = (recId: string) => {
    const result = acceptTVRecommendation(recId);
    if (result.ok) {
      toast.success("Series development started — the project is now in your pipeline");
    } else {
      toast.error(result.reason ?? "Could not develop this opportunity");
    }
  };

  return (
    <TabsContent
      value="tv"
      className="space-y-6 animate-in fade-in slide-in-from-bottom-2 duration-300 focus-visible:outline-none"
    >
      {cards.length === 0 ? (
        <div className="glass-panel p-10 rounded-none text-center space-y-3">
          <Tv className="w-8 h-8 mx-auto text-muted-foreground/30" strokeWidth={1} />
          <p className="text-sm text-muted-foreground/60 font-medium italic">
            No television development opportunities for {talent.name} right now.
          </p>
          <p className="text-[11px] text-muted-foreground/40">
            Scout assessments refresh every four weeks for active established talent.
          </p>
        </div>
      ) : (
        cards.map(({ rec, validation }) => (
          <div key={rec.id} className="glass-panel p-6 rounded-none space-y-4">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <h4 className="text-base font-bold text-foreground">
                  {rec.suggestedShowTitles[0] ?? "Untitled Series"}
                </h4>
                <p className="text-[11px] text-muted-foreground/70 uppercase tracking-wider">
                  {TV_FORMATS[rec.format]?.name ?? rec.format} ·{" "}
                  {rec.roleType.replace(/_/g, " ")} · {rec.releaseModel} release
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-lg font-bold text-primary">{rec.matchScore}</p>
                <p className="text-[9px] text-muted-foreground/50 uppercase tracking-wider">
                  match
                </p>
              </div>
            </div>

            {rec.reasoning.length > 0 && (
              <ul className="space-y-1">
                {rec.reasoning.slice(0, 3).map((r, i) => (
                  <li key={i} className="text-[12px] text-slate-400 italic">
                    — {r}
                  </li>
                ))}
              </ul>
            )}

            <div className="flex items-center justify-between border-t border-white/5 pt-4">
              <div className="text-[12px] text-muted-foreground/70">
                {validation.ok ? (
                  <span>
                    Signing cost:{" "}
                    <span className="text-foreground font-semibold">
                      {formatMoney(validation.cost ?? 0)}
                    </span>
                    <span className="text-muted-foreground/40">
                      {" "}
                      (scout estimate {formatMoney(rec.estimatedFee)})
                    </span>
                  </span>
                ) : (
                  <span className="text-amber-500/80">{validation.reason}</span>
                )}
                <span className="block text-[10px] text-muted-foreground/40 mt-0.5">
                  Offer expires week {rec.expiresWeek}
                </span>
              </div>

              {rec.accepted ? (
                <span className="flex items-center gap-2 text-emerald-500 text-sm font-semibold">
                  <CheckCircle2 className="w-4 h-4" /> In development
                </span>
              ) : validation.ok ? (
                <button
                  onClick={() => handleAccept(rec.id)}
                  className="px-5 py-2 bg-primary text-primary-foreground text-sm font-bold uppercase tracking-wider hover:bg-primary/90 transition-colors"
                >
                  Develop series
                </button>
              ) : (
                <span className="flex items-center gap-2 text-muted-foreground/40 text-sm">
                  <XCircle className="w-4 h-4" /> Unavailable
                </span>
              )}
            </div>
          </div>
        ))
      )}
    </TabsContent>
  );
};
