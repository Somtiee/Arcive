"use client";

import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Globe, Loader2, Lock, Receipt, UserPlus, Store } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useAccount } from "wagmi";

import { CATEGORY_LABEL } from "@/components/marketplace/category";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  ListingStatusBadge,
  SettlementStatusBadge,
} from "@/components/payments/listing-status-badge";
import { extractClaimFromText } from "@/lib/arc/access-claim";
import { verifyAccessClaimFromString, decodeSignedClaim } from "@/lib/arc/use-access-claim";
import {
  discoverRecentListings,
  type DiscoveredListing,
} from "@/lib/arc/listing-discovery";
import { getListingMetadata, useListingMetadataList } from "@/lib/arc/listing-metadata";
import { isRecipientOnChain, matchesListingCommitment } from "@/lib/arc/access-check";
import { describeListingFile, useListingFile } from "@/lib/arc/listing-file";
import { readListing, readPurchase, readSellerHistory, tryMarketplaceAddress, verifyPurchaseOnChain, type Purchase } from "@/lib/arc/marketplace";
import { MarketplaceUnavailable } from "@/components/marketplace/marketplace-unavailable";
import { formatUsdcDisplay } from "@/lib/arc/payments";
import {
  buildPurchaseKey,
  putPurchase,
  stateLabel,
  transitionPurchase,
  usePurchases,
  type PurchaseRecord,
} from "@/lib/arc/purchase-store";
import { useDeactivateListing } from "@/lib/arc/use-marketplace";
import { getNetworkConfig } from "@/lib/config/networks";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";
import { shortenAddress } from "@/lib/utils";

/**
 * Seller dashboard: My listings, Pending authorisations, Completed sales.
 * Claim import URL: /dashboard?view=sales#claim=<encoded> (fragment: never sent to a server)
 */
export function SalesView({ pendingClaim }: { pendingClaim?: string | null }) {
  const { address: arcAddress } = useAccount();
  const tier = getNetworkConfig().arc.tier;
  const metadataList = useListingMetadataList(tier, arcAddress ?? null);
  const purchases = usePurchases("seller", arcAddress ?? null);

  const contractLive = tryMarketplaceAddress() !== null;
  const listings = useQuery({
    queryKey: ["marketplace", "my-listings", tier, arcAddress],
    enabled: !!arcAddress && contractLive,
    queryFn: () =>
      discoverRecentListings({ limit: 80, includeInactive: true, seller: arcAddress as `0x${string}` }),
    staleTime: 20_000,
  });

  if (!contractLive) return <MarketplaceUnavailable />;

  if (!arcAddress) {
    return <EmptyState title="Connect your Arc wallet" description="Sign in with Arc to manage your listings and sales." />;
  }

  return (
    <div className="flex flex-col gap-6">
      <PendingClaimImporter initialClaim={pendingClaim ?? null} />

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <Receipt className="h-4 w-4" /> Sales on Arc
        </h2>
        <OnChainSales seller={arcAddress as `0x${string}`} tier={tier} />
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <UserPlus className="h-4 w-4" /> Pending access requests
        </h2>
        <PendingAuthorizations purchases={purchases} />
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <Store className="h-4 w-4" /> My listings
        </h2>
        {listings.isLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : (listings.data?.length ?? 0) === 0 ? (
          <EmptyState title="No listings yet" description="Open a file from My files and choose Create listing." />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {(listings.data ?? []).map((l) => (
              <SellerListingCard key={l.listingId.toString()} listing={l} metadataList={metadataList} />
            ))}
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          <CheckCircle2 className="h-4 w-4" /> Completed purchases
        </h2>
        <CompletedPurchases purchases={purchases} />
      </section>
    </div>
  );
}

function SellerListingCard({
  listing,
  metadataList,
}: {
  listing: DiscoveredListing;
  metadataList: ReturnType<typeof useListingMetadataList>;
}) {
  const meta = metadataList.find((m) => m.listingId === listing.listingId.toString()) ?? null;
  const { state, deactivate } = useDeactivateListing();
  const inflight = state.status === "awaiting_signature" || state.status === "pending" || state.status === "preparing";

  async function onDeactivate() {
    try {
      await deactivate(listing.listingId);
      toast.success("Listing deactivated.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not deactivate.");
    }
  }

  return (
    <Card className="flex flex-col gap-3 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-sm font-semibold">{meta?.title || `Listing #${listing.listingId.toString()}`}</div>
          <div className="text-xs text-muted-foreground">
            {meta ? CATEGORY_LABEL[meta.category] : "Uncategorised"} · {formatUsdcDisplay(listing.price)}
          </div>
        </div>
        <ListingStatusBadge active={listing.active} />
      </div>
      {meta ? <p className="text-xs text-muted-foreground line-clamp-2">{meta.description}</p> : null}
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span className="font-mono">#{listing.listingId.toString()}</span>
        {listing.active ? (
          <Button size="sm" variant="ghost" onClick={onDeactivate} disabled={inflight}>
            {inflight ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Deactivate
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

function PendingAuthorizations({ purchases }: { purchases: PurchaseRecord[] }) {
  const pending = purchases.filter((p) => p.state === "payment_confirmed" || p.state === "access_pending" || p.state === "authorization_failed");
  if (pending.length === 0) {
    return (
      <EmptyState
        title="No pending requests"
        description="When a buyer pays and submits an access claim, they'll show up here for you to authorise."
      />
    );
  }
  return (
    <div className="flex flex-col gap-2">
      {pending.map((p) => (
        <PendingAuthorizationRow key={p.key} purchase={p} />
      ))}
    </div>
  );
}

function PendingAuthorizationRow({ purchase }: { purchase: PurchaseRecord }) {
  const engine = useStorageEngine();
  const { address: arcAddress } = useAccount();
  const [working, setWorking] = React.useState(false);

  async function authorise() {
    if (!arcAddress) return;
    if (!purchase.morseFileId) {
      toast.error("No Morse file id on this purchase. Link the file via your listing metadata first.");
      return;
    }
    if (!purchase.buyerSuiAddress || !purchase.arcTxHash) {
      toast.error("No verified Sui recipient on this purchase.");
      return;
    }
    try {
      setWorking(true);
      // Re-verify the payment and the file binding right before granting: local state is not proof.
      const verified = await verifyPurchaseOnChain(purchase.arcTxHash);
      if (verified.purchase.seller.toLowerCase() !== arcAddress.toLowerCase()) {
        throw new Error("This purchase belongs to a different seller.");
      }
      if (!matchesListingCommitment(purchase.morseFileId, verified.purchase.morseEntry)) {
        throw new Error("This file is not the one the buyer paid for (Morse commitment mismatch).");
      }
      const adapter = await engine.createAdapter();
      if (await isRecipientOnChain(adapter, purchase.morseFileId, purchase.buyerSuiAddress)) {
        transitionPurchase("seller", arcAddress, purchase.key, "access_granted", undefined, "Buyer was already a Morse recipient (checked on Sui).");
        toast.success("Buyer already has access. No new transaction was needed.");
        return;
      }
      transitionPurchase("seller", arcAddress, purchase.key, "authorization_submitted");
      const result = await adapter.addRecipient(purchase.morseFileId, purchase.buyerSuiAddress);
      const digest = (result as unknown as { digest?: string })?.digest ?? null;
      if (!(await isRecipientOnChain(adapter, purchase.morseFileId, purchase.buyerSuiAddress))) {
        throw new Error("The authorization transaction finished, but the buyer is not in the file's recipients on Sui.");
      }
      transitionPurchase("seller", arcAddress, purchase.key, "access_granted", {
        suiAuthorizationDigest: digest,
      }, "Buyer added as Morse recipient and confirmed on Sui.");
      toast.success("Buyer authorised on Morse and confirmed on Sui.");
    } catch (err) {
      transitionPurchase("seller", arcAddress, purchase.key, "authorization_failed", undefined, err instanceof Error ? err.message : "Authorisation failed.");
      toast.error(err instanceof Error ? err.message : "Could not authorise buyer.");
    } finally {
      setWorking(false);
    }
  }

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col gap-1">
          <div className="text-sm font-semibold">Listing #{purchase.listingId}</div>
          <div className="text-xs text-muted-foreground">
            Buyer <code className="font-mono">{shortenAddress(purchase.buyerArcAddress)}</code>
            {" · "}Sui <code className="font-mono">{shortenAddress(purchase.buyerSuiAddress ?? "", 6)}</code>
            {" · "}{formatUsdcDisplay(BigInt(purchase.priceWei))}
          </div>
        </div>
        <SettlementStatusBadge
          status={purchase.state === "authorization_failed" ? "failed" : "access-pending"}
        />
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <Button size="sm" onClick={authorise} disabled={working}>
          {working ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
          Authorise buyer on Morse
        </Button>
        <Badge variant="muted">{stateLabel(purchase.state)}</Badge>
      </div>
    </Card>
  );
}

function CompletedPurchases({ purchases }: { purchases: PurchaseRecord[] }) {
  const done = purchases.filter((p) => p.state === "access_granted" || p.state === "completed");
  if (done.length === 0) {
    return <EmptyState title="No completed sales yet" description="Authorised purchases will appear here." />;
  }
  return (
    <div className="flex flex-col gap-2">
      {done.map((p) => (
        <div key={p.key} className="flex items-center justify-between rounded-md border border-border bg-surface p-3 text-xs">
          <div>
            <div className="text-sm text-foreground">Listing #{p.listingId}</div>
            <div className="text-muted-foreground">
              Buyer <code className="font-mono">{shortenAddress(p.buyerArcAddress)}</code> · {formatUsdcDisplay(BigInt(p.priceWei))}
            </div>
          </div>
          <SettlementStatusBadge status="access-granted" />
        </div>
      ))}
    </div>
  );
}

function PendingClaimImporter({ initialClaim }: { initialClaim: string | null }) {
  const { address: arcAddress } = useAccount();
  const tier = getNetworkConfig().arc.tier;
  const [value, setValue] = React.useState(initialClaim ?? "");
  const [working, setWorking] = React.useState(false);
  const autoImportDone = React.useRef(false);

  const importClaim = React.useCallback(
    async (encoded: string) => {
      if (!arcAddress) return;
      try {
        setWorking(true);
        const { claim, purchase } = await verifyAccessClaimFromString(encoded, arcAddress as `0x${string}`);
        const key = buildPurchaseKey(tier, purchase.listingId.toString(), claim.arcTxHash, purchase.buyer);
        // The seller's own listing metadata names the file; it must match the on-chain commitment.
        const localFile = getListingMetadata(tier, arcAddress, purchase.listingId.toString())?.morseFileId ?? null;
        const morseFileId = localFile && matchesListingCommitment(localFile, purchase.morseEntry) ? localFile : null;
        const saved = putPurchase("seller", arcAddress, {
          key,
          tier,
          purchaseId: purchase.purchaseId.toString(),
          listingId: purchase.listingId.toString(),
          arcTxHash: claim.arcTxHash,
          buyerArcAddress: purchase.buyer.toLowerCase(),
          sellerArcAddress: arcAddress.toLowerCase(),
          priceWei: purchase.price.toString(),
          morseFileId,
          buyerSuiAddress: claim.buyerSui,
          suiAuthorizationDigest: null,
          state: "payment_confirmed",
          history: [{ at: Date.now(), state: "payment_confirmed", note: "Claim verified against the Arc contract." }],
          updatedAt: Date.now(),
        });
        if (saved.state !== "payment_confirmed") {
          toast.message(`This purchase is already ${stateLabel(saved.state).toLowerCase()}.`);
        } else if (!morseFileId) {
          toast.warning("Payment verified, but this browser has no listing file matching the on-chain commitment. Open the listing's file to authorise.");
        } else {
          toast.success(`Access claim verified for ${shortenAddress(purchase.buyer)}`);
        }
        setValue("");
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Claim could not be verified.");
      } finally {
        setWorking(false);
      }
    },
    [arcAddress, tier],
  );

  // Auto-import once if the URL carried a claim and we have a wallet.
  React.useEffect(() => {
    if (!initialClaim || !arcAddress || autoImportDone.current) return;
    autoImportDone.current = true;
    void importClaim(initialClaim);
  }, [initialClaim, arcAddress, importClaim]);

  function peek() {
    try {
      const decoded = decodeSignedClaim(value.trim());
      return decoded.claim;
    } catch {
      return null;
    }
  }
  const preview = value ? peek() : null;

  return (
    <Card className="flex flex-col gap-2 p-4">
      <h3 className="text-sm font-semibold">Import access claim</h3>
      <p className="text-xs text-muted-foreground">
        Paste the URL or claim code the buyer sent after paying. ARCIVE reads the purchase from the Arc
        contract, checks that the paying Arc wallet and the Sui recipient both signed, and queues the
        authorisation. Nothing is granted until you approve it.
      </p>
      <div className="flex gap-2">
        <Input
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="Paste the claim link or code"
          aria-label="Access claim link or code"
        />
        <Button onClick={() => importClaim(extractClaim(value))} disabled={!value || working}>
          {working ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Verify & import
        </Button>
      </div>
      {preview ? (
        <p className="text-[11px] text-muted-foreground">
          Unverified preview: purchase #{preview.purchaseId}, listing #{preview.listingId}, Sui{" "}
          <code className="font-mono">{shortenAddress(preview.buyerSui, 6)}</code>
        </p>
      ) : null}
    </Card>
  );
}

function extractClaim(input: string): string {
  return extractClaimFromText(input);
}

/** Every sale the marketplace contract recorded for this seller, newest first, read from Arc. */
function OnChainSales({ seller, tier }: { seller: `0x${string}`; tier: string }) {
  const sales = useQuery({
    queryKey: ["marketplace", "seller-sales", tier, seller],
    queryFn: async () => {
      const ids = await readSellerHistory(seller, 0n, 50n);
      const rows = await Promise.all(ids.map(async (id) => ({ id, purchase: await readPurchase(id) })));
      return rows.sort((a, b) => b.purchase.purchasedAt.getTime() - a.purchase.purchasedAt.getTime());
    },
    staleTime: 20_000,
    refetchInterval: 30_000,
  });
  if (sales.isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Reading your sales from Arc…
      </div>
    );
  }
  if (sales.isError) return <p className="text-sm text-destructive">Could not read your sales from Arc. Try again shortly.</p>;
  if (!sales.data || sales.data.length === 0) {
    return <EmptyState title="No sales yet" description="Purchases of your listings appear here as soon as they settle on Arc." />;
  }
  return (
    <div className="flex flex-col gap-2">
      {sales.data.map(({ id, purchase }) => (
        <OnChainSaleRow key={id.toString()} id={id} purchase={purchase} />
      ))}
    </div>
  );
}

function OnChainSaleRow({ id, purchase }: { id: bigint; purchase: Purchase }) {
  const listing = useQuery({
    queryKey: ["arc-listing", getNetworkConfig().arc.tier, purchase.listingId.toString()],
    queryFn: () => readListing(purchase.listingId),
    staleTime: 60_000,
  });
  const file = useListingFile(listing.data ?? null).data ?? null;
  const when = purchase.purchasedAt;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface p-3 text-xs">
      <div className="min-w-0">
        <div className="text-sm text-foreground">
          Sale #{id.toString()} · Listing #{purchase.listingId.toString()} · {formatUsdcDisplay(purchase.price)}
        </div>
        <div className="text-muted-foreground">
          Buyer <code className="font-mono">{shortenAddress(purchase.buyer)}</code> · {when.toLocaleString()}
          {file ? <> · {describeListingFile(file)}</> : null}
        </div>
      </div>
      {file && !file.encrypted ? (
        <Badge variant="success">
          <Globe className="mr-1 h-3 w-3" /> Public file: the buyer downloads it directly
        </Badge>
      ) : file ? (
        <Badge variant="primary">
          <Lock className="mr-1 h-3 w-3" /> Encrypted: authorise the buyer from their claim
        </Badge>
      ) : null}
    </div>
  );
}
