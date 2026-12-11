"use client";

import { useState } from "react";
import { toast } from "sonner";
import { useAccount, useChainId } from "wagmi";

import { Button } from "@/components/ui/button";
import { PurchaseSummary } from "@/components/payments/purchase-summary";
import { SettlementStatusBadge, type SettlementStatus } from "@/components/payments/listing-status-badge";
import { usePurchaseListing } from "@/lib/arc/use-marketplace";
import { readListing, type Listing } from "@/lib/arc/marketplace";
import { arcTxExplorerUrl } from "@/lib/arc/transactions";
import { getConfiguredArcChain } from "@/lib/arc/wagmi";

/**
 * Buyer-side flow: confirm the price (re-read live so an updateListing race can't silently change
 * what gets paid), purchase, show the Arc explorer receipt, and surface the Arc → Sui trust boundary
 * via the settlement badge. The UI explicitly says that access is granted on Sui separately — the
 * contract makes no cross-chain atomicity claim.
 */
export function PurchaseFlow({
  listing,
  onPurchased,
}: {
  listing: Listing;
  onPurchased?: (purchaseId: bigint, txHash: `0x${string}`) => void;
}) {
  const { address } = useAccount();
  const chainId = useChainId();
  const configuredChain = getConfiguredArcChain();
  const onWrongChain = chainId !== undefined && chainId !== configuredChain.id;

  const { state, purchase, reset } = usePurchaseListing();
  const [livePrice, setLivePrice] = useState<bigint>(listing.price);
  const [livePriceChecked, setLivePriceChecked] = useState(false);

  async function confirm() {
    if (!address) {
      toast.error("Connect your Arc wallet first.");
      return;
    }
    if (onWrongChain) {
      toast.error(`Switch wallet to ${configuredChain.name} first.`);
      return;
    }
    // Re-read the on-chain price to protect the buyer from a concurrent updateListing. The contract
    // also rejects mispayment, so this is only to give the user a chance to accept the new price.
    const fresh = await readListing(listing.listingId);
    if (!fresh.active) {
      toast.error("Listing is no longer active.");
      return;
    }
    if (fresh.price !== livePrice) {
      setLivePrice(fresh.price);
      setLivePriceChecked(true);
      toast.message("Price was updated — please confirm the new price.");
      return;
    }
    try {
      const result = await purchase(listing.listingId, fresh.price);
      const hash = state.status === "success" ? state.hash : undefined;
      toast.success("Payment confirmed.");
      if (hash && onPurchased) onPurchased(result.purchaseId, hash);
    } catch {
      // state.error renders below
    }
  }

  const settlement: SettlementStatus =
    state.status === "error"
      ? "failed"
      : state.status === "success"
        ? "access-pending"
        : state.status === "pending"
          ? "payment-pending"
          : state.status === "awaiting_signature"
            ? "awaiting-signature"
            : "payment-pending";

  return (
    <div className="flex flex-col gap-4">
      <PurchaseSummary listing={{ ...listing, price: livePrice }} />
      {livePriceChecked ? (
        <p className="text-xs text-warning">
          The seller updated the price. Review it above before confirming.
        </p>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <Button onClick={confirm} disabled={state.status === "awaiting_signature" || state.status === "pending" || onWrongChain}>
          {renderActionLabel(state.status)}
        </Button>
        <SettlementStatusBadge status={settlement} />
      </div>

      {state.status === "success" ? (
        <div className="flex flex-col gap-1 rounded-md border border-border bg-surface p-3 text-xs">
          <span className="text-foreground">Payment confirmed on {configuredChain.name}.</span>
          <span className="text-muted-foreground">
            Access on Sui is granted by ARCIVE separately — this page will reflect the grant once
            Seal publishes it.
          </span>
          <a
            className="text-primary hover:underline"
            href={arcTxExplorerUrl(state.hash)}
            target="_blank"
            rel="noreferrer noopener"
          >
            View transaction on Arc Explorer
          </a>
        </div>
      ) : null}

      {state.status === "error" ? (
        <div className="flex items-center justify-between gap-3 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
          <span>{state.error.message}</span>
          <button onClick={reset} className="underline">
            Retry
          </button>
        </div>
      ) : null}

      {onWrongChain ? (
        <p className="text-xs text-warning">
          Wallet is on chain {chainId}. Switch to {configuredChain.name} (chain id {configuredChain.id}) to continue.
        </p>
      ) : null}
    </div>
  );
}

function renderActionLabel(status: ReturnType<typeof usePurchaseListing>["state"]["status"]) {
  switch (status) {
    case "preparing":
      return "Preparing…";
    case "awaiting_signature":
      return "Confirm in wallet…";
    case "pending":
      return "Confirming on Arc…";
    case "success":
      return "Payment confirmed";
    default:
      return "Pay with USDC";
  }
}
