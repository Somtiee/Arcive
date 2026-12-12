"use client";

import { useQuery } from "@tanstack/react-query";
import { Loader2, Search } from "lucide-react";
import * as React from "react";

import { ALL_CATEGORIES, CATEGORY_LABEL } from "@/components/marketplace/category";
import { ListingCard } from "@/components/marketplace/listing-card";
import { ListingDetailDialog } from "@/components/marketplace/listing-detail-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import {
  discoverRecentListings,
  type DiscoveredListing,
} from "@/lib/arc/listing-discovery";
import {
  getListingMetadata,
  type ListingCategory,
  type ListingMetadata,
} from "@/lib/arc/listing-metadata";
import { MarketplaceUnavailable } from "@/components/marketplace/marketplace-unavailable";
import { evaluateMarketplaceCapabilities } from "@/lib/arc/marketplace-capabilities";
import { getNetworkConfig } from "@/lib/config/networks";

type Filter = { q: string; category: ListingCategory | "all" };

export function MarketplaceView() {
  const caps = evaluateMarketplaceCapabilities();
  const tier = getNetworkConfig().arc.tier;
  const [filter, setFilter] = React.useState<Filter>({ q: "", category: "all" });
  const [openListing, setOpenListing] = React.useState<DiscoveredListing | null>(null);

  const query = useQuery({
    queryKey: ["marketplace", "discover", tier],
    enabled: caps.contractConfigured.state === "available",
    queryFn: () => discoverRecentListings({ limit: 60 }),
    staleTime: 30_000,
  });

  const withMeta = React.useMemo(() => {
    return (query.data ?? []).map((listing) => ({
      listing,
      meta: getListingMetadata(tier, listing.seller.toLowerCase(), listing.listingId.toString()),
    }));
  }, [query.data, tier]);

  const filtered = React.useMemo(() => {
    const needle = filter.q.trim().toLowerCase();
    return withMeta.filter(({ listing, meta }) => {
      if (filter.category !== "all" && meta?.category !== filter.category) return false;
      if (!needle) return true;
      const hay = [meta?.title, meta?.description, listing.seller, listing.listingId.toString()]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [withMeta, filter]);

  if (caps.contractConfigured.state === "unavailable") {
    return <MarketplaceUnavailable />;
  }

  return (
    <div className="flex flex-col gap-4">
      <MarketplaceHeader caps={caps} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search listings…"
            value={filter.q}
            onChange={(e) => setFilter((f) => ({ ...f, q: e.target.value }))}
            className="pl-9"
          />
        </div>
        <select
          value={filter.category}
          onChange={(e) => setFilter((f) => ({ ...f, category: e.target.value as Filter["category"] }))}
          className="h-10 rounded-md border border-border bg-surface px-3 text-sm text-foreground outline-none focus-visible:border-primary"
          aria-label="Filter by category"
        >
          <option value="all">All categories</option>
          {ALL_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABEL[c]}
            </option>
          ))}
        </select>
      </div>

      {query.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Scanning Arc for recent listings…
        </div>
      ) : query.isError ? (
        <EmptyState
          title="Could not reach Arc"
          description="The Arc RPC endpoint did not respond. Try again in a moment."
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={filter.q || filter.category !== "all" ? "No listings match your filter" : "No listings yet"}
          description={
            filter.q || filter.category !== "all"
              ? "Try a different search or category."
              : "Create a listing from your files to seed the marketplace."
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map(({ listing, meta }) => (
            <ListingCard
              key={listing.listingId.toString()}
              listing={listing}
              meta={meta}
              onOpen={() => setOpenListing(listing)}
            />
          ))}
        </div>
      )}

      {openListing ? (
        <ListingDetailDialog
          listing={openListing}
          onClose={() => {
            setOpenListing(null);
            query.refetch();
          }}
          meta={getListingMetadata(tier, openListing.seller.toLowerCase(), openListing.listingId.toString())}
        />
      ) : null}
    </div>
  );
}

function MarketplaceHeader({ caps }: { caps: ReturnType<typeof evaluateMarketplaceCapabilities> }) {
  const tier = getNetworkConfig().arc.tier;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
      <h2 className="text-base font-semibold">Access Marketplace</h2>
      {tier === "mainnet" ? (
        <p className="text-xs text-muted-foreground">
          Pay USDC on Arc Mainnet for files published on Walrus Mainnet. Payment settles directly to the
          seller and is recorded on Arc. Mainnet files are public for now, so a purchase pays the creator; it
          does not unlock encryption.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          Pay USDC on Arc {tier} to access encrypted files on Walrus. Payment settles directly to the
          seller; the seller then authorises your Sui wallet on Morse so Seal releases the decryption
          key to you. Payment and authorisation are separate on-chain steps; see each purchase for its
          current state.
        </p>
      )}
      {caps.paidPrivateListings.state === "unavailable" ? (
        <div className="rounded-md border border-warning/30 bg-warning/10 p-2 text-xs">
          {tier === "mainnet" ? (
            <>
              <strong className="font-semibold">Encrypted access listings are coming to Mainnet.</strong> They arrive
              with private Mainnet files. On Testnet they work today.
            </>
          ) : (
            <>
              <strong className="font-semibold">Paid private listings are disabled on {tier}.</strong>{" "}
              {caps.paidPrivateListings.reason}
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
