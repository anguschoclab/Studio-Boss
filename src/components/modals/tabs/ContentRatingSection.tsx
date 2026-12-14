import { Project, ContentFlag } from "@/engine/types";
import { useGameStore } from "@/store/gameStore";
import { getBuzzPenaltyForFlag } from "@/engine/systems/ratings/ratingEditing";
import { MARKET_CONFIGS } from "@/engine/data/ratingMarkets";
import { Badge } from "@/components/ui/badge";
import { ShieldAlert, Scissors } from "lucide-react";
import { cn } from "@/lib/utils";
import { type ProjectId } from "@/engine/types/shared.types";

const EDITABLE_STATES = ["development", "needs_greenlight", "production", "post_production"];

const FLAG_LABELS: Record<ContentFlag, string> = {
  violence: "Violence",
  profanity: "Profanity",
  nudity: "Nudity",
  gore: "Gore",
  drug_use: "Drug Use",
  political: "Political Content",
  lgbtq_themes: "LGBTQ+ Themes",
  sexual_content: "Sexual Content",
  religious: "Religious Themes",
  supernatural: "Supernatural",
  gambling: "Gambling",
};

interface ContentRatingSectionProps {
  project: Project;
}

/**
 * Content & ratings panel: the project's real rating, its content flags,
 * regional market consequences, and — while the film can still be recut —
 * per-flag studio edit actions wired to the ratings pipeline.
 */
export const ContentRatingSection = ({ project }: ContentRatingSectionProps) => {
  const requestStudioEditAction = useGameStore((s) => s.requestStudioEditAction);
  const studioId = useGameStore((s) => s.gameState?.studio.id);

  const flags = project.contentFlags ?? [];
  const rating = project.rating ?? "Unrated";
  const isPlayerOwned = !project.ownerId || project.ownerId === studioId;
  const editable = isPlayerOwned && EDITABLE_STATES.includes(project.state);

  const bannedMarkets = (project.regionalRatings ?? [])
    .filter((r) => r.isBanned)
    .map((r) => MARKET_CONFIGS[r.market]?.displayName ?? r.market);
  const restrictedMarkets = (project.regionalRatings ?? [])
    .filter((r) => !r.isBanned && r.restrictionLevel !== "none")
    .map((r) => MARKET_CONFIGS[r.market]?.displayName ?? r.market);

  const hasSanitizedCut = project.availableCuts?.some((c) => c.type === "sanitized") ?? false;

  return (
    <div className="bg-black/40 p-5 rounded-none border border-white/5/50 space-y-4">
      <div className="flex items-center gap-2">
        <ShieldAlert className="w-4 h-4 text-amber-400" />
        <span className="text-[10px] font-black uppercase text-slate-500 tracking-[0.2em]">
          Content &amp; Rating
        </span>
        <span className="ml-auto">
          <Badge
            variant="outline"
            className={cn(
              "text-xs font-black px-2 py-0.5 border",
              rating === "NC-17" || rating === "TV-MA"
                ? "border-rose-500/50 text-rose-400"
                : rating === "R"
                  ? "border-amber-500/50 text-amber-400"
                  : "border-emerald-500/50 text-emerald-400"
            )}
          >
            {rating}
          </Badge>
        </span>
      </div>

      {flags.length === 0 ? (
        <p className="text-xs text-slate-500 italic">
          No content flags — suitable for all audiences.
        </p>
      ) : (
        <div className="space-y-2">
          {flags.map((flag) => (
            <div
              key={flag}
              className="flex items-center gap-2 text-xs p-2 rounded-none bg-black/30 border border-white/5"
            >
              <span className="font-bold text-slate-300">{FLAG_LABELS[flag] ?? flag}</span>
              {editable && (
                <button
                  type="button"
                  aria-label={`Edit out ${FLAG_LABELS[flag] ?? flag}`}
                  onClick={() => requestStudioEditAction(project.id as ProjectId, flag)}
                  className="ml-auto flex items-center gap-1 px-2 py-1 text-[10px] font-black uppercase tracking-wider text-slate-400 hover:text-amber-300 border border-white/10 hover:border-amber-500/40 rounded-none transition-colors"
                >
                  <Scissors className="w-3 h-3" aria-hidden="true" />
                  Edit out (-{getBuzzPenaltyForFlag(flag)} buzz)
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {(bannedMarkets.length > 0 || restrictedMarkets.length > 0) && (
        <div className="pt-2 border-t border-white/5 space-y-1">
          {bannedMarkets.length > 0 && (
            <p className="text-[11px] text-rose-400/90">
              Banned in: {bannedMarkets.join(", ")} — those markets contribute no revenue.
            </p>
          )}
          {restrictedMarkets.length > 0 && (
            <p className="text-[11px] text-amber-400/80">
              Restricted in: {restrictedMarkets.join(", ")} — reduced revenue share.
            </p>
          )}
        </div>
      )}

      {hasSanitizedCut && (
        <p className="text-[11px] text-slate-500 italic pt-1 border-t border-white/5">
          A sanitized cut exists — the director may want to release their original cut later.
        </p>
      )}
    </div>
  );
};

export default ContentRatingSection;
