import { Scandal, ScandalType } from "@/engine/types";
import { RandomGenerator } from "../../utils/rng";

/**
 * Shared scandal constructor — the single factory behind every
 * SCANDAL_ADDED emitter in the engine.
 *
 * Harmonization contract (BUG-017): every scandal carries a consistent
 * "SND-" id prefix, weekDiscovered stamped at emission, explicit isPublic,
 * and a non-empty description. Emitters supply only the semantic fields;
 * structural completeness lives here and nowhere else.
 */
export function createScandal(input: {
  rng: RandomGenerator;
  week: number;
  talentId: string;
  type: ScandalType;
  severity: number;
  weeksRemaining: number;
  description: string;
  isPublic?: boolean;
}): Scandal {
  return {
    id: input.rng.uuid("SND"),
    talentId: input.talentId,
    type: input.type,
    severity: input.severity,
    weeksRemaining: input.weeksRemaining,
    description: input.description,
    isPublic: input.isPublic ?? true,
    weekDiscovered: input.week,
  };
}
