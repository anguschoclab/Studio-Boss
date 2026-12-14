import { GameState } from "@/engine/types";
import { addContractsToIndex, addContractsToTalentIndex } from "../../utils";

/**
 * Contract-related impact handlers — extracted from inline registry lambdas.
 */

export function handleContractAdded(
  state: GameState,
  impact: import("@/engine/types").StateImpact
): GameState {
  const { contract } = impact.payload as { contract: import("@/engine/types").Contract };
  const contracts = { ...state.entities.contracts, [contract.id]: contract };
  const newContracts = [contract];
  const contractsByProjectId = addContractsToIndex(state.entities.contractsByProjectId, newContracts);
  const contractsByTalentId = addContractsToTalentIndex(
    state.entities.contractsByTalentId,
    newContracts
  );
  return {
    ...state,
    entities: {
      ...state.entities,
      contracts,
      contractsByProjectId,
      contractsByTalentId,
    },
  };
}
