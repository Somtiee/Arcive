"use client";

import { Download, Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useAccount } from "wagmi";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { SettlementStatusBadge } from "@/components/payments/listing-status-badge";
import { buildClaimShareUrl, encodeSignedClaim } from "@/lib/arc/access-claim";
import { formatUsdcDisplay } from "@/lib/arc/payments";
import { arcTxExplorerUrl } from "@/lib/arc/transactions";
import {
  BUYER_DOWNLOADABLE_STATES,
  usePurchases,
  stateLabel,
  type PurchaseRecord,
} from "@/lib/arc/purchase-store";
import { useSignAccessClaim } from "@/lib/arc/use-access-claim";
import { shortenAddress } from "@/lib/utils";

/**
 * Buyer dashboard: paid purchases and their cross-chain state.
 * Downloads are kicked off through the existing file-open flow in the My Files view (the buyer's
 * local file index gains a share-link entry after the seller authorises them on Morse).
 */
export function PurchasesView() {
  const { address: arcAddress } = useAccount();
  const purchases = usePurchases("buyer", arcAddress ?? null);

  if (!arcAddress) {
    return <EmptyState title="Connect your Arc wallet" description="Sign in with Arc to see your purchases." />;
  }

  const groups = {
    active: purchases.filter((p) => !isTerminal(p)),
    history: purchases.filter(isTerminal),
  };

  return (
    <div className="flex flex-col gap-6">
      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Active purchases</h2>
        {groups.active.length === 0 ? (
          <EmptyState title="No active purchases" description="Buy a listing from the Access Marketplace to see it here." />
        ) : (
          <div className="flex flex-col gap-2">
            {groups.active.map((p) => (
              <PurchaseRow key={p.key} purchase={p} />
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">History</h2>
        {groups.history.length === 0 ? (
          <EmptyState title="No history yet" description="Completed, expired or refunded purchases will appear here." />
        ) : (
          <div className="flex flex-col gap-2">
            {groups.history.map((p) => (
              <PurchaseRow key={p.key} purchase={p} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function isTerminal(p: PurchaseRecord): boolean {
  return p.state === "completed" || p.state === "expired" || p.state === "refunded" || p.state === "payment_failed";
}

function PurchaseRow({ purchase }: { purchase: PurchaseRecord }) {
  const signClaim = useSignAccessClaim();
  const [signing, setSigning] = React.useState(false);

  async function regenerateClaim() {
    if (!purchase.purchaseId || !purchase.arcTxHash) {
      toast.error("No Arc transaction recorded for this purchase.");
      return;
    }
    try {
      setSigning(true);
      const signed = await signClaim({
        purchaseId: BigInt(purchase.purchaseId),
        listingId: BigInt(purchase.listingId),
        arcTxHash: purchase.arcTxHash,
      });
      const encoded = encodeSignedClaim(signed);
      const url = buildClaimShareUrl(window.location.origin, encoded);
      await navigator.clipboard.writeText(url).catch(() => undefined);
      toast.success("New access claim copied — resend to the seller.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sign claim.");
    } finally {
      setSigning(false);
    }
  }

  const canDownload = BUYER_DOWNLOADABLE_STATES.includes(purchase.state);
  const settlementStatus =
    purchase.state === "access_granted" || purchase.state === "completed"
      ? "access-granted"
      : purchase.state === "payment_failed" || purchase.state === "authorization_failed"
        ? "failed"
        : purchase.state === "access_pending" || purchase.state === "authorization_submitted"
          ? "access-pending"
          : purchase.state === "payment_confirmed"
            ? "payment-confirmed"
            : purchase.state === "awaiting_payment" || purchase.state === "payment_submitted"
              ? "payment-pending"
              : "payment-pending";

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">Listing #{purchase.listingId}</div>
          <div className="text-xs text-muted-foreground">
            Seller <code className="font-mono">{shortenAddress(purchase.sellerArcAddress)}</code>
            {purchase.priceWei !== "0" ? <> · {formatUsdcDisplay(BigInt(purchase.priceWei))}</> : null}
          </div>
        </div>
        <SettlementStatusBadge status={settlementStatus} />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <Badge variant="muted">{stateLabel(purchase.state)}</Badge>
        {purchase.arcTxHash ? (
          <a className="text-primary underline" href={arcTxExplorerUrl(purchase.arcTxHash)} target="_blank" rel="noreferrer noopener">
            Arc tx
          </a>
        ) : null}
        {purchase.suiAuthorizationDigest ? (
          <code className="font-mono text-[11px]">Sui digest {purchase.suiAuthorizationDigest.slice(0, 10)}…</code>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-2">
        {purchase.state === "payment_confirmed" || purchase.state === "access_pending" ? (
          <Button size="sm" onClick={regenerateClaim} disabled={signing}>
            {signing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Resend access claim to seller
          </Button>
        ) : null}
        {canDownload && purchase.morseFileId ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              const url = `/dashboard?view=shared&file=${encodeURIComponent(purchase.morseFileId ?? "")}`;
              window.location.href = url;
            }}
          >
            <Download className="h-4 w-4" />
            Download in Shared with me
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
