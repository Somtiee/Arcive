"use client";

/**
 * Marketplace capabilities for the Access Marketplace.
 *
 * Phase 06 adds paid access. The rules below are drawn from the brief and from what the storage
 * layer can currently prove:
 *   - Paid gated access depends on genuine encryption + recipient authorisation. That is Seal.
 *   - Seal on Mainnet has not been validated end-to-end in this app, so paid private listings are
 *     disabled on Mainnet. Public files can still be *shared* via a link, but a Mainnet "paid"
 *     listing would be misleading — anyone with the Walrus blob id can read the file.
 *   - On Testnet, paid private listings are enabled once the live Seal check passes.
 *
 * The value of `paidPrivateListings` is derived from the storage profile; frontend code must not
 * set it to true via a flag.
 */

import { getStorageProfile, type StorageProfile } from "@/lib/storage/profile";
import { tryMarketplaceAddress } from "@/lib/arc/marketplace";

export type MarketplaceCapability = {
  state: "available" | "unavailable";
  reason: string | null;
};

export type MarketplaceCapabilities = {
  /** Can a seller list a *paid, gated* access product? */
  paidPrivateListings: MarketplaceCapability;
  /** Can a buyer purchase listings? */
  purchases: MarketplaceCapability;
  /** Is the contract deployed and configured on this tier? */
  contractConfigured: MarketplaceCapability;
};

export function evaluateMarketplaceCapabilities(profile: StorageProfile = getStorageProfile()): MarketplaceCapabilities {
  const contractAddress = tryMarketplaceAddress();
  const contractConfigured: MarketplaceCapability = contractAddress
    ? { state: "available", reason: null }
    : {
        state: "unavailable",
        reason:
          profile.tier === "mainnet"
            ? "The Access Marketplace is coming to Arc Mainnet. It works today on Testnet."
            : "The Access Marketplace contract is not configured for Arc Testnet on this deployment.",
      };

  // Paid private listings require the storage tier to support private storage.
  const paidPrivateListings: MarketplaceCapability = !profile.privateStorageSupported
    ? {
        state: "unavailable",
        reason:
          profile.privateStorageUnsupportedReason ??
          "Private storage is unavailable on this network, so paid gated access cannot be offered.",
      }
    : contractConfigured.state === "available"
      ? { state: "available", reason: null }
      : { state: "unavailable", reason: contractConfigured.reason };

  const purchases: MarketplaceCapability = contractConfigured;

  return { paidPrivateListings, purchases, contractConfigured };
}
