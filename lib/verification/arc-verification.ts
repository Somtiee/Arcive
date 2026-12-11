"use client";

/**
 * Arc payment verification. Reads the transaction receipt, confirms it against the configured
 * marketplace contract, decodes `PurchaseCompleted` and `PaymentSettled`, and reports each piece
 * as a separate check. A reverted or missing transaction never collapses to "verified".
 */

import { parseEventLogs, type Address } from "viem";

import { ARCIVE_MARKETPLACE_ABI } from "@/lib/arc/abi";
import { getArcPublicClient, requireMarketplaceAddress } from "@/lib/arc/marketplace";
import { getConfiguredArcChain } from "@/lib/arc/wagmi";
import { arcTxExplorerUrl } from "@/lib/arc/transactions";
import { getNetworkConfig } from "@/lib/config/networks";

import type { VerificationCheck } from "./sources";

export type ArcPaymentVerification = {
  arcTxHash: `0x${string}`;
  arcChainId: number;
  arcExplorerUrl: string;
  marketplace: Address;
  blockNumber: bigint | null;
  purchaseId: bigint | null;
  listingId: bigint | null;
  buyer: Address | null;
  seller: Address | null;
  priceWei: bigint | null;
  protocolFeeWei: bigint | null;
  checks: VerificationCheck[];
};

export async function verifyArcPayment(
  arcTxHash: `0x${string}`,
  opts: { expectedListingId?: bigint; expectedBuyer?: Address; expectedSeller?: Address } = {},
): Promise<ArcPaymentVerification> {
  const chain = getConfiguredArcChain();
  const marketplace = requireMarketplaceAddress();
  const client = getArcPublicClient();
  const checks: VerificationCheck[] = [];
  const now = () => Date.now();

  let blockNumber: bigint | null = null;
  let receiptStatus: "success" | "reverted" | null = null;
  let receipt;

  try {
    receipt = await client.getTransactionReceipt({ hash: arcTxHash });
    blockNumber = receipt.blockNumber ?? null;
    receiptStatus = receipt.status;
    checks.push({
      id: "arc.receipt",
      label: "Transaction receipt",
      status: receipt.status === "success" ? "verified" : "failed",
      source: "arc-chain",
      detail:
        receipt.status === "success"
          ? `Confirmed in block ${receipt.blockNumber?.toString() ?? "?"}.`
          : "Transaction was reverted by the EVM.",
      value: arcTxHash,
      checkedAt: now(),
    });
  } catch (err) {
    checks.push({
      id: "arc.receipt",
      label: "Transaction receipt",
      status: "network-error",
      source: "arc-chain",
      detail: err instanceof Error ? err.message : "Could not fetch receipt from Arc RPC.",
      checkedAt: now(),
    });
    return {
      arcTxHash,
      arcChainId: chain.id,
      arcExplorerUrl: arcTxExplorerUrl(arcTxHash),
      marketplace,
      blockNumber,
      purchaseId: null,
      listingId: null,
      buyer: null,
      seller: null,
      priceWei: null,
      protocolFeeWei: null,
      checks,
    };
  }

  if (receipt.to && receipt.to.toLowerCase() !== marketplace.toLowerCase()) {
    checks.push({
      id: "arc.contract-address",
      label: "Marketplace contract",
      status: "metadata-mismatch",
      source: "arc-chain",
      detail: `Transaction target was ${receipt.to}; expected ${marketplace}.`,
      value: receipt.to,
      checkedAt: now(),
    });
  } else {
    checks.push({
      id: "arc.contract-address",
      label: "Marketplace contract",
      status: "verified",
      source: "arc-chain",
      detail: "Transaction targeted the configured marketplace contract.",
      value: marketplace,
      checkedAt: now(),
    });
  }

  let purchaseId: bigint | null = null;
  let listingId: bigint | null = null;
  let buyer: Address | null = null;
  let seller: Address | null = null;
  let priceWei: bigint | null = null;
  let protocolFeeWei: bigint | null = null;

  if (receiptStatus === "success") {
    const purchaseLogs = parseEventLogs({
      abi: ARCIVE_MARKETPLACE_ABI,
      eventName: "PurchaseCompleted",
      logs: receipt.logs,
    });
    if (purchaseLogs.length !== 1) {
      checks.push({
        id: "arc.purchase-event",
        label: "PurchaseCompleted event",
        status: "metadata-mismatch",
        source: "arc-chain",
        detail: `Expected exactly 1 PurchaseCompleted log, found ${purchaseLogs.length}.`,
        checkedAt: now(),
      });
    } else {
      const { args } = purchaseLogs[0];
      purchaseId = args.purchaseId;
      listingId = args.listingId;
      buyer = args.buyer;
      seller = args.seller;
      priceWei = args.price;
      protocolFeeWei = args.protocolFee;
      checks.push({
        id: "arc.purchase-event",
        label: "PurchaseCompleted event",
        status: "verified",
        source: "arc-chain",
        detail: `Purchase #${purchaseId.toString()} of listing #${listingId.toString()} decoded from the receipt.`,
        checkedAt: now(),
      });

      if (opts.expectedListingId !== undefined && listingId !== opts.expectedListingId) {
        checks.push({
          id: "arc.listing-id",
          label: "Listing id",
          status: "metadata-mismatch",
          source: "arc-chain",
          detail: `Event listing id ${listingId.toString()} ≠ expected ${opts.expectedListingId.toString()}.`,
          checkedAt: now(),
        });
      }
      if (opts.expectedBuyer && buyer.toLowerCase() !== opts.expectedBuyer.toLowerCase()) {
        checks.push({
          id: "arc.buyer",
          label: "Buyer",
          status: "metadata-mismatch",
          source: "arc-chain",
          detail: `Event buyer ${buyer} ≠ expected ${opts.expectedBuyer}.`,
          checkedAt: now(),
        });
      }
      if (opts.expectedSeller && seller.toLowerCase() !== opts.expectedSeller.toLowerCase()) {
        checks.push({
          id: "arc.seller",
          label: "Seller",
          status: "metadata-mismatch",
          source: "arc-chain",
          detail: `Event seller ${seller} ≠ expected ${opts.expectedSeller}.`,
          checkedAt: now(),
        });
      }

      const settledLogs = parseEventLogs({
        abi: ARCIVE_MARKETPLACE_ABI,
        eventName: "PaymentSettled",
        logs: receipt.logs,
      });
      if (settledLogs.length === 1 && settledLogs[0].args.purchaseId === purchaseId) {
        checks.push({
          id: "arc.payment-settled",
          label: "PaymentSettled event",
          status: "verified",
          source: "arc-chain",
          detail: `Seller received ${settledLogs[0].args.sellerAmount.toString()} native-USDC wei.`,
          checkedAt: now(),
        });
      } else {
        checks.push({
          id: "arc.payment-settled",
          label: "PaymentSettled event",
          status: "metadata-mismatch",
          source: "arc-chain",
          detail: "No matching PaymentSettled event was emitted alongside this purchase.",
          checkedAt: now(),
        });
      }
    }
  }

  return {
    arcTxHash,
    arcChainId: chain.id,
    arcExplorerUrl: arcTxExplorerUrl(arcTxHash),
    marketplace,
    blockNumber,
    purchaseId,
    listingId,
    buyer,
    seller,
    priceWei,
    protocolFeeWei,
    checks: [
      ...checks,
      {
        id: "arc.network",
        label: "Arc network",
        status: "verified",
        source: "app-index",
        detail: `ARCIVE is configured for Arc ${getNetworkConfig().arc.tier} (chain id ${chain.id}).`,
        checkedAt: now(),
      },
    ],
  };
}
