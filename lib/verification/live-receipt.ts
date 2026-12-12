"use client";

/**
 * Re-runs a public receipt's checks live from its identifiers. The receipt page shows these
 * results as the authoritative status; the snapshot inside the link is shown only as "claimed".
 */

import { getConfiguredArcChain } from "@/lib/arc/wagmi";
import { getNetworkConfig, getMarketplaceAddress } from "@/lib/config/networks";

import { verifyArcPayment } from "./arc-verification";
import { verifyArciveFile } from "./file-verification";
import type { PublicReceipt } from "./share-receipt";
import { rollupStatus, type VerificationCheck, type VerificationStatus } from "./sources";
import { verifySuiAuthorization } from "./sui-verification";

export type LiveReverification = { overall: VerificationStatus; checks: VerificationCheck[]; blockTimeMs: number | null };

export async function reverifyPublicReceipt(receipt: PublicReceipt): Promise<LiveReverification> {
  const { sui } = getNetworkConfig();
  const now = Date.now();
  if (receipt.network !== sui.tier) {
    const checks: VerificationCheck[] = [
      {
        id: "receipt.network",
        label: "Network",
        status: "not-checked",
        source: "app-index",
        detail: `This receipt is for ${receipt.network}, but this ARCIVE deployment runs on ${sui.tier}. Open it on a ${receipt.network} deployment to re-verify.`,
        checkedAt: now,
      },
    ];
    return { overall: "not-checked", checks, blockTimeMs: null };
  }

  const checks: VerificationCheck[] = [];
  let blockTimeMs: number | null = null;

  if (receipt.arc) {
    const marketplace = getMarketplaceAddress(sui.tier);
    const chainOk = receipt.arc.chainId === getConfiguredArcChain().id;
    const marketOk = !!marketplace && (!receipt.arc.marketplace || receipt.arc.marketplace.toLowerCase() === marketplace.toLowerCase());
    if (!chainOk || !marketOk) {
      checks.push({
        id: "arc.contract-address",
        label: "Marketplace contract",
        status: "metadata-mismatch",
        source: "app-index",
        detail: "The receipt names a different Arc chain or marketplace than this deployment uses.",
        checkedAt: now,
      });
    } else {
      const payment = await verifyArcPayment(receipt.arc.txHash, {
        expectedListingId: receipt.arc.listingId ? BigInt(receipt.arc.listingId) : undefined,
        expectedBuyer: receipt.arc.buyer ?? undefined,
        expectedSeller: receipt.arc.seller ?? undefined,
      });
      blockTimeMs = payment.blockTimeMs;
      checks.push(...payment.checks);
    }
  }

  if (receipt.storage) {
    const file = await verifyArciveFile({
      id: receipt.receiptId,
      network: receipt.network,
      morseFileId: receipt.storage.morseFileId,
      walrusBlobId: receipt.storage.walrusBlobId,
      storedDigest: receipt.storage.storedDigest,
      encryption: receipt.storage.encrypted ? "seal" : "none",
    });
    // A third party cannot run the owner's decrypt test; drop that placeholder here.
    checks.push(...file.checks.filter((c) => c.id !== "seal.decrypt-test"));
  }

  if (receipt.access) {
    const access = await verifySuiAuthorization({
      morseFileId: receipt.access.morseFileId,
      recipient: receipt.access.recipient,
      suiAuthorizationDigest: receipt.access.suiAuthorizationDigest,
    });
    checks.push(...access.checks);
  }

  return { overall: rollupStatus(checks), checks, blockTimeMs };
}
