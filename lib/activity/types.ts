/**
 * Activity timeline across Arc and local ARCIVE state.
 *
 * Every event carries a `source` tag so the UI can draw the on/off-chain boundary clearly. Local
 * events are never presented as blockchain transactions in the UI.
 */

import type { NetworkTier } from "@/lib/config/networks";

export type ActivitySource = "arc-chain" | "sui-chain" | "app-index";

export type ActivityKind =
  // Arc
  | "listing-created"
  | "listing-updated"
  | "listing-deactivated"
  | "purchase-completed"
  | "payment-settled"
  // Cross-chain status tracked by the app
  | "access-status"
  // Sui / Morse
  | "file-registered"
  | "recipient-added"
  | "recipient-removed"
  // App
  | "upload-completed"
  | "file-renamed"
  | "file-moved"
  | "file-trashed"
  | "file-restored"
  | "folder-created"
  | "verification-run"
  | "profile-updated";

export type ActivityCategory = "storage" | "payments" | "sharing" | "access" | "verification" | "profile";

export const KIND_CATEGORY: Record<ActivityKind, ActivityCategory> = {
  "listing-created": "payments",
  "listing-updated": "payments",
  "listing-deactivated": "payments",
  "purchase-completed": "payments",
  "payment-settled": "payments",
  "access-status": "access",
  "file-registered": "storage",
  "recipient-added": "sharing",
  "recipient-removed": "sharing",
  "upload-completed": "storage",
  "file-renamed": "storage",
  "file-moved": "storage",
  "file-trashed": "storage",
  "file-restored": "storage",
  "folder-created": "storage",
  "verification-run": "verification",
  "profile-updated": "profile",
};

export type ActivityEvent = {
  /** Stable composite id (source + kind + chain tx / app id). */
  id: string;
  tier: NetworkTier;
  source: ActivitySource;
  kind: ActivityKind;
  title: string;
  /** Detail shown on hover / expand. */
  detail?: string;
  /** Unix millis. For Arc events, the block time; null when it could not be read. */
  at: number | null;
  /** Arc block number, for chain events. */
  blockNumber?: string;
  /** The connected user's side of a payment or listing event. */
  role?: "buyer" | "seller";
  /** Optional on-chain references. */
  arcTxHash?: `0x${string}`;
  suiTxDigest?: string;
  listingId?: string;
  purchaseId?: string;
  morseFileId?: string;
  walrusBlobId?: string;
  arciveFileId?: string;
  /** Amount in native 18-decimal USDC wei, when applicable. */
  amountWei?: string;
  /** Protocol fee of a purchase, in native USDC wei. */
  protocolFeeWei?: string;
  /** Status snapshot, when applicable. */
  status?: "ok" | "failed" | "pending";
};
