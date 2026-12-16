import { GameState } from "@/engine/types";
import {
  addContractsToIndex,
  addContractsToTalentIndex,
  removeContractsByTalentFromIndex,
  removeContractsByProjectFromTalentIndex,
} from "../../utils";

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
  const contractsByProjectId = addContractsToIndex(
    state.entities.contractsByProjectId,
    newContracts
  );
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

export function handleContractRemoved(
  state: GameState,
  impact: import("@/engine/types").StateImpact
): GameState {
  const { projectId, talentId } = impact.payload as { projectId: string; talentId: string };
  if (!projectId || !talentId) return state;
  const contracts = { ...state.entities.contracts };
  const projectResult = removeContractsByTalentFromIndex(
    state.entities.contractsByProjectId,
    contracts,
    projectId,
    talentId
  );
  const talentResult = removeContractsByProjectFromTalentIndex(
    state.entities.contractsByTalentId,
    contracts,
    projectId,
    talentId
  );
  for (const cId of projectResult.removedIds) {
    delete contracts[cId];
  }
  return {
    ...state,
    entities: {
      ...state.entities,
      contracts,
      contractsByProjectId: projectResult.index,
      contractsByTalentId: talentResult.index,
    },
  };
}
