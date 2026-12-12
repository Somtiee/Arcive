"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, Globe, Loader2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { useAccount } from "wagmi";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { PublicDownloadButton } from "@/components/marketplace/public-download-button";
import { SettlementStatusBadge } from "@/components/payments/listing-status-badge";
import { findPurchasedFileAccess } from "@/lib/arc/access-check";
import { buildClaimShareUrl, encodeSignedClaim } from "@/lib/arc/access-claim";
import { describeListingFile, useListingFile } from "@/lib/arc/listing-file";
import { readListing, verifyPurchaseOnChain } from "@/lib/arc/marketplace";
import { formatUsdcDisplay } from "@/lib/arc/payments";
import { arcTxExplorerUrl } from "@/lib/arc/transactions";
import {
  BUYER_DOWNLOADABLE_STATES,
  transitionPurchase,
  usePurchases,
  stateLabel,
  type PurchaseRecord,
} from "@/lib/arc/purchase-store";
import { useSignAccessClaim } from "@/lib/arc/use-access-claim";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";
import { shortenAddress } from "@/lib/utils";

/**
 * Buyer dashboard: paid purchases and their cross-chain state. "Access granted" is only set after
 * the buyer's Sui address is read back from the purchased file's Morse recipients, where the file
 * is identified by the listing's on-chain commitment.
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
  const engine = useStorageEngine();
  const { address: arcAddress } = useAccount();
  const [signing, setSigning] = React.useState(false);
  const [checking, setChecking] = React.useState(false);

  // Public files need no Sui authorisation: find the listed file on chain and let the buyer download it.
  const listing = useQuery({
    queryKey: ["arc-listing", purchase.tier, purchase.listingId],
    queryFn: () => readListing(BigInt(purchase.listingId)),
    staleTime: 60_000,
  });
  const fileQuery = useListingFile(listing.data ?? null);
  const publicFile = fileQuery.data && !fileQuery.data.encrypted && fileQuery.data.blobMatchesListing ? fileQuery.data : null;
  const paid = !!purchase.arcTxHash && purchase.state !== "payment_failed" && purchase.state !== "awaiting_payment";
  React.useEffect(() => {
    if (!publicFile || !paid || !arcAddress) return;
    if (purchase.state !== "payment_confirmed" && purchase.state !== "access_pending" && purchase.state !== "authorization_failed") return;
    transitionPurchase(
      "buyer",
      arcAddress,
      purchase.key,
      "access_granted",
      { morseFileId: publicFile.morseFileId },
      "Public file on Walrus: no Sui authorisation needed.",
    );
  }, [publicFile, paid, arcAddress, purchase.key, purchase.state]);

  async function checkAccess() {
    if (!arcAddress || !purchase.arcTxHash || !purchase.buyerSuiAddress) {
      toast.error("This purchase has no verified Arc transaction or Sui recipient.");
      return;
    }
    try {
      setChecking(true);
      const verified = await verifyPurchaseOnChain(purchase.arcTxHash);
      const adapter = await engine.createAdapter();
      const found = await findPurchasedFileAccess(adapter, {
        morseEntry: verified.purchase.morseEntry,
        buyerSui: purchase.buyerSuiAddress,
        knownMorseFileId: purchase.morseFileId,
      });
      if (!found) {
        toast.message("Not granted yet: your Sui address is not a recipient of the purchased file on Sui.");
        return;
      }
      transitionPurchase("buyer", arcAddress, purchase.key, "access_granted", { morseFileId: found.morseFileId }, "Recipient membership confirmed on Sui.");
      toast.success("Access confirmed on Sui. You can download and decrypt the file.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not check access.");
    } finally {
      setChecking(false);
    }
  }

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
      if (arcAddress) transitionPurchase("buyer", arcAddress, purchase.key, "access_pending", undefined, "Signed access claim ready for seller.");
      toast.success("Access claim copied. Send it to the seller.");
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
        {publicFile && paid ? (
          <Badge variant="warning">
            <Globe className="mr-1 h-3 w-3" /> Public file · {describeListingFile(publicFile)}
          </Badge>
        ) : (
          <Badge variant="muted">{stateLabel(purchase.state)}</Badge>
        )}
        {purchase.arcTxHash ? (
          <a className="text-primary underline" href={arcTxExplorerUrl(purchase.arcTxHash)} target="_blank" rel="noreferrer noopener">
            Arc tx
          </a>
        ) : null}
        {purchase.suiAuthorizationDigest ? (
          <code className="font-mono text-[11px]">Sui digest {purchase.suiAuthorizationDigest.slice(0, 10)}…</code>
        ) : null}
      </div>

      {publicFile && paid ? (
        <div className="flex flex-wrap items-center gap-3">
          <PublicDownloadButton file={publicFile} listingId={purchase.listingId} />
          <span className="text-xs text-muted-foreground">Public on Walrus, so no seller step is needed. Checked against the listing on Arc.</span>
        </div>
      ) : (
      <div className="flex flex-wrap gap-2">
        {purchase.state === "payment_confirmed" || purchase.state === "access_pending" ? (
          <Button size="sm" onClick={regenerateClaim} disabled={signing}>
            {signing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {purchase.state === "access_pending" ? "Re-sign access claim" : "Sign access claim"}
          </Button>
        ) : null}
        {purchase.state === "payment_confirmed" || purchase.state === "access_pending" || purchase.state === "authorization_failed" ? (
          <Button size="sm" variant="outline" onClick={checkAccess} disabled={checking}>
            {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            Check access on Sui
          </Button>
        ) : null}
        {canDownload && purchase.morseFileId ? (
          <Button size="sm" variant="outline" asChild>
            <Link href={`/dashboard?view=shared&file=${encodeURIComponent(purchase.morseFileId)}`}>
              <Download className="h-4 w-4" />
              Download in Shared with me
            </Link>
          </Button>
        ) : null}
      </div>
      )}
    </Card>
  );
}
