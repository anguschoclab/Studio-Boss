import { ContentFlag } from "@/engine/types";
import { RandomGenerator } from "../../utils/rng";

/**
 * Derives a project's content flags from its genre and target audience.
 *
 * This is the fuel line the rating system never had: the full pipeline
 * (rating evaluation, regional penalties, theater-access economics,
 * edit-for-rating, director's cuts) existed but nothing ever assigned
 * content flags, so every project silently rated itself G/TV-G.
 *
 * Flags are probabilistic per genre — not every horror film has gore — and
 * the target audience modulates severity: a production aimed at families
 * is crafted to avoid adult content entirely, while adult-skewing prestige
 * material keeps the full table. Deterministic for a given rng seed.
 */

type FlagTable = Partial<Record<ContentFlag, number>>;

/** Probability each flag appears, keyed by lowercase genre substring. */
const GENRE_FLAG_TABLES: Array<{ match: string; table: FlagTable }> = [
  { match: "horror", table: { violence: 0.9, gore: 0.6, supernatural: 0.7, profanity: 0.3 } },
  { match: "war", table: { violence: 0.9, gore: 0.3, profanity: 0.5, political: 0.3 } },
  { match: "action", table: { violence: 0.95, profanity: 0.4, drug_use: 0.1 } },
  { match: "superhero", table: { violence: 0.85, profanity: 0.15 } },
  { match: "martial arts", table: { violence: 0.9 } },
  { match: "thriller", table: { violence: 0.8, profanity: 0.6, drug_use: 0.3 } },
  { match: "crime", table: { violence: 0.8, profanity: 0.65, drug_use: 0.45, gambling: 0.3 } },
  { match: "western", table: { violence: 0.7, profanity: 0.3 } },
  { match: "comedy", table: { profanity: 0.5, drug_use: 0.15, sexual_content: 0.15, nudity: 0.1 } },
  { match: "dark comedy", table: { profanity: 0.7, drug_use: 0.35, violence: 0.3 } },
  { match: "drama", table: { profanity: 0.4, political: 0.25, drug_use: 0.3, nudity: 0.15 } },
  { match: "romance", table: { sexual_content: 0.3, nudity: 0.25, profanity: 0.2 } },
  { match: "sci-fi", table: { violence: 0.5, profanity: 0.15 } },
  { match: "fantasy", table: { violence: 0.5, supernatural: 0.6 } },
  { match: "adventure", table: { violence: 0.5 } },
  { match: "documentary", table: { political: 0.3, profanity: 0.15 } },
  { match: "satire", table: { political: 0.6, profanity: 0.5 } },
  { match: "epic", table: { violence: 0.6 } },
];

const SEVERE_FLAGS: ContentFlag[] = ["gore", "nudity", "sexual_content", "drug_use"];

/** Genres whose very premise is family-safe; no content rolls at all. */
const CLEAN_GENRES = ["animation", "musical", "kids", "family", "sitcom"];

export function deriveContentFlags(
  genre: string,
  targetAudience: string,
  rng: RandomGenerator
): ContentFlag[] {
  const normalized = (genre || "").toLowerCase();
  const isFamilyAudience = targetAudience === "Family";
  const isCleanGenre = CLEAN_GENRES.some((g) => normalized.includes(g));

  if (isCleanGenre) {
    return [];
  }

  const table: FlagTable = {};
  for (const { match, table: genreTable } of GENRE_FLAG_TABLES) {
    if (normalized.includes(match)) {
      for (const flag of Object.keys(genreTable) as ContentFlag[]) {
        table[flag] = Math.max(table[flag] ?? 0, genreTable[flag] ?? 0);
      }
    }
  }

  const flags: ContentFlag[] = [];
  for (const flag of Object.keys(table) as ContentFlag[]) {
    if (isFamilyAudience && SEVERE_FLAGS.includes(flag)) continue;
    let probability = table[flag] ?? 0;
    if (isFamilyAudience) {
      // Family-skewing productions sand down even mild edges.
      probability *= flag === "violence" || flag === "profanity" ? 0.15 : 0.5;
    }
    if (rng.next() < probability) {
      flags.push(flag);
    }
  }

  return flags;
}
