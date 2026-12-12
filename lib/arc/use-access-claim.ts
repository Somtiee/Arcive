"use client";

/**
 * Hooks for building and verifying access claims (see access-claim.ts).
 *
 * The buyer signs with the connected Sui wallet (which must be the verified linked identity) and
 * then with the Arc wallet that paid. The seller verifies both signatures against a purchase read
 * from the Arc contract itself.
 */

import { useCurrentAccount, useSignPersonalMessage } from "@mysten/dapp-kit";
import { useCallback } from "react";
import { useAccount, useSignMessage } from "wagmi";

import {
  buildAccessClaim,
  claimMessage,
  decodeSignedClaim,
  encodeSignedClaim,
  verifySignedClaim,
  type AccessClaim,
  type ArcSignatureVerifier,
  type SignedAccessClaim,
} from "@/lib/arc/access-claim";
import {
  getArcPublicClient,
  requireMarketplaceAddress,
  verifyPurchaseOnChain,
  type Purchase,
} from "@/lib/arc/marketplace";
import { getConfiguredArcChain } from "@/lib/arc/wagmi";
import { useActiveProfile } from "@/lib/profile/use-profile";
import { getNetworkConfig } from "@/lib/config/networks";

export function useSignAccessClaim() {
  const { mutateAsync: signPersonalMessage } = useSignPersonalMessage();
  const { signMessageAsync } = useSignMessage();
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
      // Refuse to sign for a purchase this Arc wallet did not make.
      const verified = await verifyPurchaseOnChain(args.arcTxHash);
      if (verified.purchase.buyer.toLowerCase() !== arcAddress.toLowerCase()) {
        throw new Error("This purchase was paid by a different Arc wallet.");
      }
      const claim: AccessClaim = buildAccessClaim({
        tier,
        chainId,
        marketplace: requireMarketplaceAddress(),
        purchaseId: verified.purchase.purchaseId,
        listingId: verified.purchase.listingId,
        arcTxHash: args.arcTxHash,
        buyerArc: arcAddress,
        buyerSui: account.address,
      });
      const { message, bytes } = claimMessage(claim);
      const { signature: suiSignature } = await signPersonalMessage({
        message: bytes,
        account,
        chain: `sui:${profile.linkedSui.tier}`,
      });
      const arcSignature = await signMessageAsync({ account: arcAddress, message });
      return { claim, suiSignature, arcSignature };
    },
    [arcAddress, account, profile, tier, chainId, signPersonalMessage, signMessageAsync],
  );
}

/** viem's verifyMessage over the Arc RPC handles EOAs and ERC-1271 smart accounts. */
export const verifyArcSignatureOnChain: ArcSignatureVerifier = ({ address, message, signature }) =>
  getArcPublicClient().verifyMessage({ address, message, signature });

/**
 * Seller-side verification: the purchase is verified on Arc, it must belong to this seller, and
 * both signatures must cover exactly that purchase.
 */
export async function verifyAccessClaimFromString(
  encoded: string,
  expectedSeller: `0x${string}`,
): Promise<{ claim: AccessClaim; purchase: Purchase }> {
  const signed = decodeSignedClaim(encoded);
  const verified = await verifyPurchaseOnChain(signed.claim.arcTxHash);
  if (verified.purchase.seller.toLowerCase() !== expectedSeller.toLowerCase()) {
    throw new Error("This claim is for a listing you don't own.");
  }
  const claim = await verifySignedClaim(signed, {
    tier: getNetworkConfig().arc.tier,
    chainId: getConfiguredArcChain().id,
    marketplace: verified.marketplace,
    purchase: verified.purchase,
    verifyArcSignature: verifyArcSignatureOnChain,
  });
  return { claim, purchase: verified.purchase };
}

export { encodeSignedClaim, decodeSignedClaim };
