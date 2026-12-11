/**
 * Transaction submission, confirmation and error classification for ArciveMarketplace calls.
 *
 * Signing goes through wagmi's `useWriteContract` in React land; the raw helpers here are provided
 * for non-React callers and for post-confirmation receipt handling that is the same either way.
 *
 * Confirmation policy
 * -------------------
 * Arc's finality is sub-second per the official docs ("Transactions are final in under 1 second").
 * We still wait for one confirmation — at Arc's block times this is a small cost that guarantees
 * the receipt's logs are stable enough to decode and index.
 */

import { BaseError, ContractFunctionRevertedError, type Hash, type TransactionReceipt } from "viem";

import { getArcPublicClient } from "@/lib/arc/marketplace";
import { getNetworkConfig } from "@/lib/config/networks";

export const DEFAULT_CONFIRMATIONS = 1;

/** Await the receipt for a transaction hash on the configured Arc chain. */
export async function waitForArcReceipt(
  hash: Hash,
  opts?: { confirmations?: number; timeoutMs?: number },
): Promise<TransactionReceipt> {
  const client = getArcPublicClient();
  return client.waitForTransactionReceipt({
    hash,
    confirmations: opts?.confirmations ?? DEFAULT_CONFIRMATIONS,
    timeout: opts?.timeoutMs ?? 60_000,
  });
}

export function arcTxExplorerUrl(hash: string): string {
  return `${getNetworkConfig().arc.explorerUrl}/tx/${hash}`;
}

export function arcAddressExplorerUrl(address: string): string {
  return `${getNetworkConfig().arc.explorerUrl}/address/${address}`;
}

// ---------------------------------------------------------------------------
// Error classification
// ---------------------------------------------------------------------------

export type ArcErrorKind =
  | "user_rejected"
  | "insufficient_funds"
  | "wrong_chain"
  | "listing_inactive"
  | "listing_not_found"
  | "not_seller"
  | "incorrect_payment"
  | "self_purchase"
  | "paused"
  | "rpc"
  | "unknown";

export type ArcError = {
  kind: ArcErrorKind;
  message: string;
  cause?: unknown;
};

const KIND_MESSAGES: Record<ArcErrorKind, string> = {
  user_rejected: "Transaction rejected in the wallet.",
  insufficient_funds: "Not enough USDC on Arc to pay the price plus gas.",
  wrong_chain: "The wallet is on a different Arc network than ARCIVE is configured for.",
  listing_inactive: "The listing is no longer active.",
  listing_not_found: "Listing not found on Arc.",
  not_seller: "Only the listing's seller can perform this action.",
  incorrect_payment: "Payment did not match the listing's current price.",
  self_purchase: "You cannot purchase your own listing.",
  paused: "The marketplace is paused.",
  rpc: "Could not reach the Arc RPC endpoint.",
  unknown: "Transaction failed on Arc.",
};

/** Classify a viem / wagmi error into a user-facing ARCIVE payment error. */
export function classifyArcError(err: unknown): ArcError {
  if (err instanceof BaseError) {
    const reverted = err.walk((e) => e instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    if (reverted) {
      const name = reverted.data?.errorName;
      switch (name) {
        case "ListingInactive":
          return { kind: "listing_inactive", message: KIND_MESSAGES.listing_inactive, cause: err };
        case "ListingNotFound":
          return { kind: "listing_not_found", message: KIND_MESSAGES.listing_not_found, cause: err };
        case "NotSeller":
          return { kind: "not_seller", message: KIND_MESSAGES.not_seller, cause: err };
        case "IncorrectPayment":
          return { kind: "incorrect_payment", message: KIND_MESSAGES.incorrect_payment, cause: err };
        case "SelfPurchase":
          return { kind: "self_purchase", message: KIND_MESSAGES.self_purchase, cause: err };
        case "EnforcedPause":
          return { kind: "paused", message: KIND_MESSAGES.paused, cause: err };
      }
    }
    const msg = (err.shortMessage || err.message || "").toLowerCase();
    if (msg.includes("user rejected") || msg.includes("user denied")) {
      return { kind: "user_rejected", message: KIND_MESSAGES.user_rejected, cause: err };
    }
    if (msg.includes("insufficient funds")) {
      return { kind: "insufficient_funds", message: KIND_MESSAGES.insufficient_funds, cause: err };
    }
    if (msg.includes("chain") && (msg.includes("mismatch") || msg.includes("not configured"))) {
      return { kind: "wrong_chain", message: KIND_MESSAGES.wrong_chain, cause: err };
    }
    if (msg.includes("http request failed") || msg.includes("fetch failed") || msg.includes("network request failed")) {
      return { kind: "rpc", message: KIND_MESSAGES.rpc, cause: err };
    }
  }
  return { kind: "unknown", message: KIND_MESSAGES.unknown, cause: err };
}
