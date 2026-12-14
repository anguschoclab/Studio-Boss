import { GameState, Franchise, StateImpact } from "@/engine/types";
import type {
  FranchiseUpdatedImpact,
  VaultAssetUpdatedImpact,
  VaultUpdatedImpact,
} from "@/engine/types/state.types";

/**
 * IP-related impact handlers
 * Pure functions that apply IP-related state impacts
 */

export function handleFranchiseUpdated(
  state: GameState,
  impact: FranchiseUpdatedImpact
): GameState {
  const { franchiseId, update } = impact.payload;
  const franchises = { ...state.ip.franchises };
  const franchise = franchises[franchiseId];
  if (franchise) {
    franchises[franchiseId] = { ...franchise, ...update };
  } else if (update.id === franchiseId) {
    // Creation path: emitters send the full franchise object on first write
    franchises[franchiseId] = update as Franchise;
  }
  return {
    ...state,
    ip: {
      ...state.ip,
      franchises,
    },
  };
}

export function handleVaultAssetUpdated(
  state: GameState,
  impact: VaultAssetUpdatedImpact
): GameState {
  const { assetId, update } = impact.payload;
  const vault = state.ip.vault.map((asset) =>
    asset.id === assetId ? { ...asset, ...update } : asset
  );
  return {
    ...state,
    ip: {
      ...state.ip,
      vault,
    },
  };
}


export function handleIpUpdated(state: GameState, impact: StateImpact): GameState {
  const { assetId, update } = impact.payload as {
    assetId: string;
    update: Partial<import("@/engine/types").IPAsset>;
  };
  const vault = state.ip.vault.map((asset) =>
    asset.id === assetId ? { ...asset, ...update } : asset
  );
  return {
    ...state,
    ip: {
      ...state.ip,
      vault,
    },
  };
}

export function handleVaultUpdated(state: GameState, impact: VaultUpdatedImpact): GameState {
  return {
    ...state,
    ip: { ...state.ip, vault: impact.payload.vault },
  };
}
