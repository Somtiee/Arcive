/**
 * Activity analytics. Each figure says where it comes from:
 *   - Payments: PurchaseCompleted events read from Arc in the scanned block window. Amounts come
 *     from the chain event, never from the app's local purchase records.
 *   - Storage: this browser's file index (what was uploaded from here or recovered from chain).
 *   - Access: purchase status tracked in this browser.
 */

import type { ActivityEvent } from "@/lib/activity/types";
import type { PurchaseRecord } from "@/lib/arc/purchase-store";
import type { ArciveFileRecord } from "@/lib/storage/types";

export type Analytics = {
  payments: {
    /** Sales and purchases found on Arc in the scanned window. */
    salesCount: number;
    purchasesCount: number;
    /** Seller proceeds: price minus protocol fee, summed over sales. */
    earnedWei: bigint;
    paidWei: bigint;
  };
  storage: {
    files: number;
    encryptedFiles: number;
    /** Sum of plaintext sizes of files not in the trash. */
    bytes: number;
    /** Encrypted files the index records as shared with at least one recipient. */
    sharedFiles: number;
  };
  access: {
    awaitingSellerAction: number;
    awaitingAccess: number;
  };
};

const sellerWaiting: readonly PurchaseRecord["state"][] = ["payment_confirmed", "access_pending", "authorization_failed"];
const buyerWaiting: readonly PurchaseRecord["state"][] = ["payment_confirmed", "access_pending", "authorization_submitted", "authorization_failed"];

export function computeAnalytics(args: {
  events: readonly ActivityEvent[];
  files: readonly ArciveFileRecord[];
  bought: readonly PurchaseRecord[];
  sold: readonly PurchaseRecord[];
}): Analytics {
  const chainPurchases = args.events.filter((e) => e.source === "arc-chain" && e.kind === "purchase-completed");
  const seen = new Set<string>();
  const unique = chainPurchases.filter((e) => {
    const key = `${e.arcTxHash}:${e.purchaseId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const sales = unique.filter((e) => e.role === "seller");
  const purchases = unique.filter((e) => e.role === "buyer");
  const amount = (e: ActivityEvent) => BigInt(e.amountWei ?? "0");
  const fee = (e: ActivityEvent) => BigInt(e.protocolFeeWei ?? "0");

  const live = args.files.filter((f) => !f.trashedAt);
  return {
    payments: {
      salesCount: sales.length,
      purchasesCount: purchases.length,
      earnedWei: sales.reduce((sum, e) => sum + amount(e) - fee(e), 0n),
      paidWei: purchases.reduce((sum, e) => sum + amount(e), 0n),
    },
    storage: {
      files: live.length,
      encryptedFiles: live.filter((f) => f.encryption === "seal").length,
      bytes: live.reduce((sum, f) => sum + (Number.isFinite(f.size) ? f.size : 0), 0),
      sharedFiles: live.filter((f) => f.encryption === "seal" && (f.recipients?.length ?? 0) > 0).length,
    },
    access: {
      awaitingSellerAction: args.sold.filter((p) => sellerWaiting.includes(p.state)).length,
      awaitingAccess: args.bought.filter((p) => buyerWaiting.includes(p.state)).length,
    },
  };
}
