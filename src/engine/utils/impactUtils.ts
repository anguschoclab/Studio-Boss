import { CRISIS_POOLS, CrisisTemplate } from "../data/crises.data";

export function getCrisisData(id: string): CrisisTemplate | undefined {
  return CRISIS_POOLS.find((c) => c.id === id);
}

