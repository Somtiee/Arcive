"use client";

/**
 * Arc payment verification, reported check by check. A payment is only "verified" when the receipt
 * succeeded, the transaction called the configured marketplace, the marketplace (not some other
 * contract) emitted PurchaseCompleted and PaymentSettled, and the contract's stored purchase record
 * agrees with the event.
 */

import { parseEventLogs, type Address, type PublicClient } from "viem";

import { ARCIVE_MARKETPLACE_ABI } from "@/lib/arc/abi";
import { getArcPublicClient, requireMarketplaceAddress } from "@/lib/arc/marketplace";
import { arcTxExplorerUrl } from "@/lib/arc/transactions";
import { getConfiguredArcChain } from "@/lib/arc/wagmi";

import type { VerificationCheck } from "./sources";

export type ArcPaymentVerification = {
  arcTxHash: `0x${string}`;
  arcChainId: number;
  arcExplorerUrl: string;
  marketplace: Address;
  blockNumber: bigint | null;
  /** Block timestamp read from Arc, in unix millis. */
  blockTimeMs: number | null;
  purchaseId: bigint | null;
  listingId: bigint | null;
  buyer: Address | null;
  seller: Address | null;
  priceWei: bigint | null;
  protocolFeeWei: bigint | null;
  checks: VerificationCheck[];
};

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export async function verifyArcPayment(
  arcTxHash: `0x${string}`,
  opts: { expectedListingId?: bigint; expectedBuyer?: Address; expectedSeller?: Address; client?: PublicClient; marketplace?: Address } = {},
): Promise<ArcPaymentVerification> {
  const chain = getConfiguredArcChain();
  const marketplace = opts.marketplace ?? requireMarketplaceAddress();
  const client = opts.client ?? getArcPublicClient();
  const checks: VerificationCheck[] = [];
  const add = (check: Omit<VerificationCheck, "checkedAt" | "source"> & { source?: VerificationCheck["source"] }) =>
    checks.push({ source: "arc-chain", checkedAt: Date.now(), ...check });

  const result: ArcPaymentVerification = {
    arcTxHash,
    arcChainId: chain.id,
    arcExplorerUrl: arcTxExplorerUrl(arcTxHash),
    marketplace,
    blockNumber: null,
    blockTimeMs: null,
    purchaseId: null,
    listingId: null,
    buyer: null,
    seller: null,
    priceWei: null,
    protocolFeeWei: null,
    checks,
  };

  let receipt;
  try {
    receipt = await client.getTransactionReceipt({ hash: arcTxHash });
  } catch (err) {
    add({
      id: "arc.receipt",
      label: "Transaction receipt",
      status: "network-error",
      detail: err instanceof Error ? err.message : "Could not fetch the receipt from the Arc RPC.",
      value: arcTxHash,
    });
    return result;
  }

  result.blockNumber = receipt.blockNumber;
  add({
    id: "arc.receipt",
    label: "Transaction receipt",
    status: receipt.status === "success" ? "verified" : "failed",
    detail: receipt.status === "success" ? `Succeeded in block ${receipt.blockNumber.toString()}.` : "The transaction was reverted. A reverted call is not a payment.",
    value: arcTxHash,
  });
  if (receipt.status !== "success") return result;

  try {
    const block = await client.getBlock({ blockNumber: receipt.blockNumber });
    result.blockTimeMs = Number(block.timestamp) * 1_000;
  } catch {
    // Timestamp is informational; leave it unknown rather than guessing.
  }

  const calledMarketplace = !!receipt.to && same(receipt.to, marketplace);
  add({
    id: "arc.contract-address",
    label: "Marketplace contract",
    status: calledMarketplace ? "verified" : "metadata-mismatch",
    detail: calledMarketplace ? "The transaction called the configured ARCIVE marketplace." : `The transaction called ${receipt.to ?? "no contract"}, not ${marketplace}.`,
    value: receipt.to ?? undefined,
  });

  const fromMarketplace = receipt.logs.filter((log) => same(log.address, marketplace));
  const purchaseLogs = parseEventLogs({ abi: ARCIVE_MARKETPLACE_ABI, eventName: "PurchaseCompleted", logs: fromMarketplace });
  if (purchaseLogs.length !== 1) {
    add({
      id: "arc.purchase-event",
      label: "PurchaseCompleted event",
      status: "metadata-mismatch",
      detail: `Expected exactly one PurchaseCompleted event emitted by the marketplace, found ${purchaseLogs.length}.`,
    });
    return result;
  }
  const event = purchaseLogs[0].args;
  Object.assign(result, {
    purchaseId: event.purchaseId,
    listingId: event.listingId,
    buyer: event.buyer,
    seller: event.seller,
    priceWei: event.price,
    protocolFeeWei: event.protocolFee,
  });
  add({
    id: "arc.purchase-event",
    label: "PurchaseCompleted event",
    status: "verified",
    detail: `The marketplace emitted purchase #${event.purchaseId.toString()} of listing #${event.listingId.toString()}.`,
  });

  try {
    const stored = await client.readContract({
      address: marketplace,
      abi: ARCIVE_MARKETPLACE_ABI,
      functionName: "getPurchase",
      args: [event.purchaseId],
    });
    const agrees =
      stored.listingId === event.listingId &&
      same(stored.buyer, event.buyer) &&
      same(stored.seller, event.seller) &&
      stored.price === event.price &&
      stored.protocolFee === event.protocolFee;
    add({
      id: "arc.contract-record",
      label: "Contract purchase record",
      status: agrees ? "verified" : "metadata-mismatch",
      detail: agrees ? "getPurchase() on the marketplace returns the same buyer, seller, listing and amount." : "The marketplace's stored purchase disagrees with the event.",
    });
  } catch (err) {
    add({
      id: "arc.contract-record",
      label: "Contract purchase record",
      status: "network-error",
      detail: err instanceof Error ? err.message : "Could not read getPurchase() from the marketplace.",
    });
  }

  const expect = (id: string, label: string, ok: boolean, detail: string) =>
    add({ id, label, status: ok ? "verified" : "metadata-mismatch", detail });
  if (opts.expectedListingId !== undefined) {
    expect("arc.listing-id", "Listing", event.listingId === opts.expectedListingId, `On chain: #${event.listingId.toString()}; recorded: #${opts.expectedListingId.toString()}.`);
  }
  if (opts.expectedBuyer) {
    expect("arc.buyer", "Buyer", same(event.buyer, opts.expectedBuyer), `On chain: ${event.buyer}; recorded: ${opts.expectedBuyer}.`);
  }
  if (opts.expectedSeller) {
    expect("arc.seller", "Seller", same(event.seller, opts.expectedSeller), `On chain: ${event.seller}; recorded: ${opts.expectedSeller}.`);
  }

  const settled = parseEventLogs({ abi: ARCIVE_MARKETPLACE_ABI, eventName: "PaymentSettled", logs: fromMarketplace });
  const settledOk =
    settled.length === 1 &&
    settled[0].args.purchaseId === event.purchaseId &&
    same(settled[0].args.seller, event.seller) &&
    settled[0].args.sellerAmount + settled[0].args.protocolFee === event.price;
  add({
    id: "arc.payment-settled",
    label: "Settlement to seller",
    status: settledOk ? "verified" : "metadata-mismatch",
    detail: settledOk
      ? `The seller received ${settled[0].args.sellerAmount.toString()} wei of native USDC; fee ${settled[0].args.protocolFee.toString()} wei.`
      : "No matching PaymentSettled event from the marketplace accounts for the full price.",
  });

  return result;
}
