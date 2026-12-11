import { SealClient, type KeyServerConfig } from "@mysten/seal";
import type { SuiGrpcClient } from "@mysten/sui/grpc";

import type { StorageProfile } from "./profile";

/**
 * What this deployment can actually do, established by live checks rather than configuration flags.
 *
 * - Public upload needs the Walrus upload relay to answer.
 * - Private (Seal) upload on Testnet needs the pinned Morse key servers to answer and pass the Seal
 *   SDK's proof-of-possession check. If they do not, private upload is shown as unavailable; it is never
 *   downgraded to a public upload.
 * - Private upload on Mainnet stays off: it needs commercial key-server credentials kept server-side and
 *   a verified end-to-end encrypt/decrypt test, neither of which exists yet.
 */

export type CapabilityState = "available" | "unavailable" | "checking";

export type Capability = { state: CapabilityState; detail: string };

export type StorageCapabilities = {
  tier: StorageProfile["tier"];
  publicUpload: Capability;
  privateUpload: Capability;
  recipientSharing: Capability;
  checkedAt: number | null;
};

export function initialCapabilities(profile: StorageProfile): StorageCapabilities {
  const checking: Capability = { state: "checking", detail: "Checking live services..." };
  const mainnetOff: Capability = { state: "unavailable", detail: profile.privateStorageUnsupportedReason ?? "" };
  return {
    tier: profile.tier,
    publicUpload: checking,
    privateUpload: profile.privateStorageSupported ? checking : mainnetOff,
    recipientSharing: profile.privateStorageSupported ? checking : mainnetOff,
    checkedAt: null,
  };
}

/** Live probe of the Walrus upload relay used by every browser upload. */
export async function probeUploadRelay(profile: StorageProfile, signal?: AbortSignal): Promise<Capability> {
  try {
    const response = await fetch(`${profile.uploadRelayUrl}/v1/tip-config`, { cache: "no-store", signal });
    if (!response.ok) {
      return { state: "unavailable", detail: `The Walrus upload relay answered ${response.status}.` };
    }
    return { state: "available", detail: `Walrus ${profile.shortLabel} upload relay is reachable.` };
  } catch {
    return { state: "unavailable", detail: "The Walrus upload relay could not be reached." };
  }
}

/**
 * Live probe of the Seal key servers pinned by Morse for this network: fetches their on-chain records
 * and verifies each server's proof of possession of its key.
 */
export async function probeSealKeyServers(profile: StorageProfile, suiClient: SuiGrpcClient): Promise<Capability> {
  if (!profile.privateStorageSupported) {
    return { state: "unavailable", detail: profile.privateStorageUnsupportedReason ?? "Private storage is off." };
  }
  const serverConfigs = [...(profile.morse.sealKeyServers ?? [])] as KeyServerConfig[];
  if (serverConfigs.length === 0) {
    return { state: "unavailable", detail: "No Seal key servers are configured for this network." };
  }
  try {
    const client = new SealClient({ suiClient, serverConfigs, verifyKeyServers: true, timeout: 15_000 });
    const servers = await client.getKeyServers();
    if (servers.size < serverConfigs.length) {
      return { state: "unavailable", detail: `Only ${servers.size} of ${serverConfigs.length} Seal key servers responded.` };
    }
    return {
      state: "available",
      detail: `${servers.size} Seal ${profile.shortLabel} key servers verified (Morse recipient policy).`,
    };
  } catch {
    return { state: "unavailable", detail: "Seal key servers did not respond or failed verification." };
  }
}

export async function checkCapabilities(profile: StorageProfile, suiClient: SuiGrpcClient): Promise<StorageCapabilities> {
  const [publicUpload, seal] = await Promise.all([probeUploadRelay(profile), probeSealKeyServers(profile, suiClient)]);
  const privateUpload: Capability =
    publicUpload.state !== "available" && seal.state === "available"
      ? { state: "unavailable", detail: publicUpload.detail }
      : seal;
  return {
    tier: profile.tier,
    publicUpload,
    privateUpload,
    recipientSharing: privateUpload.state === "available"
      ? { state: "available", detail: "Recipients are enforced by Seal key servers through the Morse file's member list." }
      : privateUpload,
    checkedAt: Date.now(),
  };
}
