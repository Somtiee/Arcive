"use client";

/**
 * Hooks for building and verifying access claims (see access-claim.ts).
 *
 * Signing uses dapp-kit's `useSignPersonalMessage` with the currently connected Sui wallet, which
 * must match the Phase 03 linked identity in the active profile. We refuse to sign otherwise, so a
 * seller never receives a claim naming the wrong Sui address.
 */

import { useSignPersonalMessage } from "@mysten/dapp-kit";
import { useCurrentAccount } from "@mysten/dapp-kit";
import { useCallback } from "react";
import { useAccount } from "wagmi";

import {
  buildAccessClaim,
  claimMessage,
  decodeSignedClaim,
  encodeSignedClaim,
  verifySignedClaim,
  type AccessClaim,
  type SignedAccessClaim,
} from "@/lib/arc/access-claim";
import { decodePurchaseReceipt, requireMarketplaceAddress } from "@/lib/arc/marketplace";
import { waitForArcReceipt } from "@/lib/arc/transactions";
import { getConfiguredArcChain } from "@/lib/arc/wagmi";
import { useActiveProfile } from "@/lib/profile/use-profile";
import { getNetworkConfig } from "@/lib/config/networks";

export function useSignAccessClaim() {
  const { mutateAsync: signPersonalMessage } = useSignPersonalMessage();
  const account = useCurrentAccount();
  const profile = useActiveProfile();
  const { address: arcAddress } = useAccount();
  const tier = getNetworkConfig().arc.tier;
  const chainId = getConfiguredArcChain().id;

  return useCallback(
    async (args: { purchaseId: bigint; listingId: bigint; arcTxHash: `0x${string}` }): Promise<SignedAccessClaim> => {
      if (!arcAddress) throw new Error("Connect your Arc wallet first.");
      if (!account) throw new Error("Connect your Sui wallet first.");
      if (!profile?.linkedSui) {
        throw new Error("Link your Sui identity first (Account → Link Sui).");
      }
      if (profile.linkedSui.address.toLowerCase() !== account.address.toLowerCase()) {
        throw new Error("Connected Sui wallet does not match the linked identity. Reconnect the correct wallet.");
      }
      if (!profile.linkedSui.verified) {
        throw new Error("The linked Sui identity is not verified. Re-link with a signature first.");
      }
      const marketplace = requireMarketplaceAddress();
      const claim: AccessClaim = buildAccessClaim({
        tier,
        chainId,
        marketplace,
        purchaseId: args.purchaseId,
        listingId: args.listingId,
        arcTxHash: args.arcTxHash,
        buyerArc: arcAddress,
        buyerSui: account.address,
      });
      const { bytes } = claimMessage(claim);
      const { signature } = await signPersonalMessage({
        message: bytes,
        account,
        chain: `sui:${profile.linkedSui.tier}`,
      });
      return { claim, signature };
    },
    [arcAddress, account, profile, tier, chainId, signPersonalMessage],
  );
}

/**
 * Seller-side verification: given an encoded claim, re-fetch the Arc transaction, parse the
 * PurchaseCompleted event, and verify the claim's Sui signature + on-chain consistency.
 */
export async function verifyAccessClaimFromString(
  encoded: string,
  expectedSeller: `0x${string}` | null,
): Promise<{ claim: AccessClaim }> {
  const signed = decodeSignedClaim(encoded);
  const tier = getNetworkConfig().arc.tier;
  const chainId = getConfiguredArcChain().id;
  const marketplace = requireMarketplaceAddress();

  const receipt = await waitForArcReceipt(signed.claim.arcTxHash, { confirmations: 1, timeoutMs: 30_000 });
  const decoded = decodePurchaseReceipt(receipt);

  const claim = await verifySignedClaim(signed, {
    tier,
    chainId,
    marketplace,
    expectedSeller,
    expectedPurchaseId: decoded.purchaseId,
    expectedBuyerArc: decoded.buyer,
  });

  if (expectedSeller && decoded.seller.toLowerCase() !== expectedSeller.toLowerCase()) {
    throw new Error("This claim is for a listing you don't own.");
  }
  return { claim };
}

export { encodeSignedClaim, decodeSignedClaim };
