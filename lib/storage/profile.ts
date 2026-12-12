import { morseConfig, type NetworkConfig } from "@arcadiasystems/morse-sdk";

import { getNetworkConfig, type ArciveNetworkConfig, type NetworkTier } from "@/lib/config/networks";

/**
 * Storage network profiles. ARCIVE has two, and they never mix:
 *
 *   Testnet: Arc Testnet + Sui Testnet + Walrus Testnet + Morse Testnet + Seal Testnet.
 *            Private encrypted storage and recipient sharing. ARCIVE v1 runs here.
 *   Mainnet: Arc Mainnet + Sui Mainnet + Walrus Mainnet + Morse Mainnet.
 *            Public storage only in v1. Mainnet private storage is scheduled for v2, once a
 *            commercial Seal key-server credential and a server-side key proxy are in place.
 *
 * The profile follows the Sui tier, because every storage transaction executes on Sui. The Arc tier is
 * checked against it so an Arc Mainnet account can never drive Testnet storage (or the reverse) unless
 * mixed networks were explicitly enabled in the config.
 */

export type StorageProfile = {
  tier: NetworkTier;
  label: string;
  shortLabel: string;
  morse: NetworkConfig;
  aggregatorUrl: string;
  uploadRelayUrl: string;
  uploadRelayMaxTipMist: number;
  walletChain: `sui:${NetworkTier}`;
  /** Whether this build can perform Seal encryption on this tier at all. Live validation is separate. */
  privateStorageSupported: boolean;
  /** Plain-language reason when private storage is not supported. */
  privateStorageUnsupportedReason: string | null;
};

export class NetworkMismatchError extends Error {
  constructor(
    readonly expected: NetworkTier,
    readonly actual: NetworkTier,
    what: string,
  ) {
    super(`${what} belongs to Sui ${actual}, but ARCIVE is running on Sui ${expected}. Switch networks to use it.`);
    this.name = "NetworkMismatchError";
  }
}

const MAINNET_PRIVATE_REASON =
  "Private files on Mainnet are coming soon. They need Seal key-server access on Mainnet, which ARCIVE is " +
  "setting up. Public uploads work today.";

export function buildStorageProfile(config: ArciveNetworkConfig): StorageProfile {
  const tier = config.sui.tier;
  // Morse's baked-in mainnet config has an empty Seal allowlist, and we never pass credentials here:
  // this object is also built in the browser.
  const morse = morseConfig({ network: tier, rpcUrl: config.sui.grpcUrl });
  return {
    tier,
    label: tier === "testnet" ? "Testnet" : "Mainnet",
    shortLabel: tier === "testnet" ? "Testnet" : "Mainnet",
    morse,
    aggregatorUrl: config.walrus.aggregatorUrl,
    uploadRelayUrl: config.walrus.uploadRelayUrl,
    uploadRelayMaxTipMist: config.walrus.uploadRelayMaxTipMist,
    walletChain: config.sui.walletChain,
    privateStorageSupported: tier === "testnet",
    privateStorageUnsupportedReason: tier === "testnet" ? null : MAINNET_PRIVATE_REASON,
  };
}

const cached = new Map<string, StorageProfile>();

export function getStorageProfile(): StorageProfile {
  const config = getNetworkConfig();
  let profile = cached.get(config.label);
  if (!profile) {
    profile = buildStorageProfile(config);
    cached.set(config.label, profile);
  }
  return profile;
}

/** Throws when a record or request from one tier reaches code running on the other. */
export function assertStorageTier(actual: NetworkTier, what: string, profile = getStorageProfile()) {
  if (actual !== profile.tier) {
    throw new NetworkMismatchError(profile.tier, actual, what);
  }
}

/**
 * The Arc account's chain must match the storage tier. ARCIVE records the Arc owner on every file, so an
 * Arc Mainnet identity attached to a Testnet upload would be a mixed-network record.
 */
export function arcTierForChainId(chainId: number | undefined): NetworkTier | null {
  if (chainId === 5042) return "mainnet";
  if (chainId === 5042002) return "testnet";
  return null;
}
