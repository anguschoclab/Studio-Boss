import React from "react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Newspaper, ArrowRight } from "lucide-react";
import { NewsEvent } from "@/engine/types";
import { cn } from "@/lib/utils";

interface NewsStoryModalProps {
  headline: NewsEvent | null;
  open: boolean;
  onClose: () => void;
}

/**
 * Generate procedural article content from a headline.
 * Body copy is sentence case — uppercase is reserved for headlines and
 * micro-labels per the design bible; long-form uppercase prose is illegible.
 */
function generateArticleContent(headline: NewsEvent): string[] {
  const paragraphs: string[] = [];
  const text = headline.headline;

  // Generate contextual paragraphs based on category
  if (headline.category === "market") {
    paragraphs.push(
      `Industry analysts are closely watching developments as ${text}.`,
      `Sources close to the situation suggest this trend could reshape the entertainment landscape for the coming quarter. Multiple executives speaking on condition of anonymity confirmed the significance of these numbers.`,
      `"This is exactly the kind of market shift we've been anticipating," said one senior analyst at a major investment bank. "The implications for studio valuations and content spending cannot be understated."`,
      `Wall Street responded cautiously, with entertainment sector stocks showing mixed signals in early trading. Several institutional investors are reportedly reassessing their positions in light of these developments.`
    );
  } else if (headline.category === "talent") {
    paragraphs.push(
      `In a development that has sent ripples through the industry, ${text}.`,
      `Insiders describe the situation as a defining moment for the talent involved, with representation at major agencies scrambling to position their clients favorably.`,
      `The move is expected to have cascading effects on upcoming productions and could significantly impact the current awards season trajectory.`,
      `Industry observers note this follows a broader pattern of talent leveraging their market position in an increasingly competitive landscape.`
    );
  } else if (headline.category === "rival") {
    paragraphs.push(
      `The competitive landscape shifted dramatically as ${text}.`,
      `This aggressive move has caught rivals off guard, forcing several studios to reconsider their upcoming slate strategy. Board members at competing studios are reportedly convening emergency sessions.`,
      `"We're seeing a chess match play out in real time," noted one entertainment lawyer. "The strategic implications of this decision will be felt across the industry for years to come."`,
      `Market share projections for the coming fiscal year are being revised across the board in response.`
    );
  } else if (headline.category === "awards") {
    paragraphs.push(
      `Awards season has taken an unexpected turn as ${text}.`,
      `Campaign strategists for competing films and series are recalibrating their approaches, with several high-profile For Your Consideration events being hastily reorganized.`,
      `Voting members contacted for comment expressed surprise at the development, with many acknowledging it could fundamentally alter the race.`,
      `Historical precedent suggests this type of late-breaking development tends to favor the boldest campaigns.`
    );
  } else {
    paragraphs.push(
      `In breaking entertainment news, ${text}.`,
      `The development comes at a crucial time for the industry, with multiple stakeholders weighing the potential impact on their operations.`,
      `Further details are expected to emerge in the coming days as the situation continues to develop.`
    );
  }

  return paragraphs;
}

const CATEGORY_STYLES: Record<string, { color: string; label: string }> = {
  market: { color: "text-blue-500 border-blue-500/20 bg-blue-500/5", label: "MARKET ANALYSIS" },
  talent: { color: "text-violet-500 border-violet-500/20 bg-violet-500/5", label: "TALENT REPORT" },
  rival: { color: "text-rose-500 border-rose-500/20 bg-rose-500/5", label: "RIVAL INTEL" },
  awards: { color: "text-amber-500 border-amber-500/20 bg-amber-500/5", label: "AWARDS DESK" },
  general: {
    color: "text-emerald-500 border-emerald-500/20 bg-emerald-500/5",
    label: "BREAKING NEWS",
  },
  rumor: { color: "text-primary border-primary/20 bg-primary/5", label: "INDUSTRY RUMOR" },
};

export const NewsStoryModal: React.FC<NewsStoryModalProps> = ({ headline, open, onClose }) => {
  if (!headline) return null;

  const style = CATEGORY_STYLES[headline.category || "general"] || CATEGORY_STYLES.general;
  const paragraphs = generateArticleContent(headline);

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-xl bg-black/95 backdrop-blur-3xl border border-white/10 shadow-[0_0_100px_rgba(0,0,0,0.9)] p-0 rounded-none overflow-hidden">
        {/* Article Header */}
        <div className="p-10 pb-8 space-y-6 border-b border-white/5 bg-gradient-to-br from-white/[0.02] to-transparent relative">
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-primary/40 via-primary to-primary/40" />

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div
                className={cn(
                  "px-4 py-1 text-[9px] font-black uppercase tracking-[0.15em] border rounded-none shadow-2xl",
                  style.color
                )}
              >
                {style.label}
              </div>
              <div className="h-4 w-px bg-white/10" />
              <span className="text-[10px] font-black font-mono text-muted-foreground/40 tracking-widest uppercase">
                WEEK {headline.week}
              </span>
            </div>
            <Newspaper className="h-5 w-5 text-primary/20" aria-hidden="true" />
          </div>

          <h2 className="font-display font-black text-3xl leading-[1.1] tracking-tighter text-foreground uppercase">
            {headline.headline.toUpperCase()}
          </h2>

          <p className="text-[11px] font-black uppercase tracking-[0.15em] text-primary">
            The Trades · Industry Report
          </p>
        </div>

        {/* Article Body */}
        <ScrollArea className="max-h-[500px]">
          <div className="p-10 space-y-8">
            {paragraphs.map((p, i) => (
              <p
                key={i}
                className={cn(
                  "text-[13px] leading-relaxed text-muted-foreground/70 font-medium tracking-tight",
                  i === 0 && "text-foreground font-semibold border-l-2 border-primary pl-6 py-2"
                )}
              >
                {p}
              </p>
            ))}
          </div>
        </ScrollArea>

        <div className="p-8 border-t border-white/5 flex justify-end bg-black/40">
          <button
            aria-label="Close article"
            onClick={onClose}
            className="h-12 px-8 bg-white/5 border border-white/10 text-muted-foreground hover:text-primary hover:border-primary/40 hover:bg-primary/5 transition-all duration-700 font-black uppercase tracking-[0.15em] text-[10px] rounded-none group flex items-center gap-4"
          >
            Close
            <ArrowRight
              aria-hidden="true"
              className="h-4 w-4 group-hover:translate-x-2 transition-transform duration-700"
            />
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
