"use client";

/**
 * Dashboard analytics.
 *
 * Every number is computed from a specific source — either the local file index or the local
 * purchase store. The overview card next to a number names that source. None of these numbers
 * are maintained by a frontend counter; they are derived every render.
 */

import { readFileIndex } from "@/lib/storage/file-index";
import { listPurchases } from "@/lib/arc/purchase-store";
import { getNetworkConfig, type NetworkTier } from "@/lib/config/networks";

export type Analytics = {
  tier: NetworkTier;
  files: {
    count: number;
    availableCount: number;
    expiredCount: number;
    cumulativeBytes: number;
    activeShares: number;
  };
  payments: {
    purchaseCount: number;
    totalPaidWei: bigint;
    totalEarnedWei: bigint;
    pendingBuyerCount: number;
    pendingSellerCount: number;
  };
};

export function computeAnalytics(args: {
  arcAddress: `0x${string}` | null;
  suiAddress: string | null;
}): Analytics {
  const tier = getNetworkConfig().arc.tier;
  const index = args.suiAddress ? readFileIndex(tier, args.suiAddress) : null;
  const buyer = args.arcAddress ? listPurchases("buyer", args.arcAddress) : [];
  const seller = args.arcAddress ? listPurchases("seller", args.arcAddress) : [];

  const files = (index?.files ?? []).filter((f) => !f.trashedAt);
  const availableCount = files.filter((f) => f.availability === "available" || f.availability === "expiring").length;
  const expiredCount = files.filter((f) => f.availability === "expired").length;
  // Cumulative plaintext bytes, not "currently stored". Expired blobs' bytes still count in the
  // cumulative total.
  const cumulativeBytes = files.reduce((sum, f) => sum + (Number.isFinite(f.size) ? f.size : 0), 0);
  // Active shares = encrypted files whose on-chain recipients list is non-empty.
  const activeShares = files.filter((f) => f.encryption === "seal" && (f.recipients?.length ?? 0) > 0).length;

  const sumWei = (list: typeof buyer) =>
    list
      .filter((p) => p.state === "access_granted" || p.state === "completed" || p.state === "payment_confirmed")
      .reduce((acc, p) => acc + (p.priceWei && p.priceWei !== "0" ? BigInt(p.priceWei) : 0n), 0n);

  return {
    tier,
    files: { count: files.length, availableCount, expiredCount, cumulativeBytes, activeShares },
    payments: {
      purchaseCount: buyer.length,
      totalPaidWei: sumWei(buyer),
      totalEarnedWei: sumWei(seller),
      pendingBuyerCount: buyer.filter((p) => p.state !== "completed" && p.state !== "access_granted" && p.state !== "payment_failed").length,
      pendingSellerCount: seller.filter((p) => p.state === "payment_confirmed" || p.state === "access_pending" || p.state === "authorization_failed").length,
    },
  };
}
