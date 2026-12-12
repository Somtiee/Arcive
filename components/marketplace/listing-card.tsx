"use client";

import { Lock, Globe } from "lucide-react";
import * as React from "react";

import { CATEGORY_LABEL } from "@/components/marketplace/category";
import { ListingStatusBadge } from "@/components/payments/listing-status-badge";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatUsdcDisplay } from "@/lib/arc/payments";
import type { DiscoveredListing } from "@/lib/arc/listing-discovery";
import { describeListingFile, useListingFile } from "@/lib/arc/listing-file";
import type { ListingMetadata } from "@/lib/arc/listing-metadata";
import { shortenAddress } from "@/lib/utils";

type Props = {
  listing: DiscoveredListing;
  /** Seller-published metadata. May be unknown (seller is on another device / cache). */
  meta: ListingMetadata | null;
  onOpen(): void;
};

export function ListingCard({ listing, meta, onOpen }: Props) {
  const title = meta?.title || `Listing #${listing.listingId.toString()}`;
  // Without the seller's notes (they live in the seller's browser), describe the file found on Sui.
  const file = useListingFile(listing).data ?? null;
  const description =
    meta?.description || (file ? `${describeListingFile(file)} on Walrus.` : "No description provided by the seller.");
  const encrypted = file ? file.encrypted : meta?.encryption === "seal";
  return (
    <Card interactive className="flex cursor-pointer flex-col overflow-hidden" onClick={onOpen}>
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-gradient-to-br from-primary/10 via-surface to-accent/10">
        {meta?.previewUrl ? (
          // Allow raw aggregator URLs and data URLs. The buyer's browser sandboxes any content.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={meta.previewUrl} alt="" className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center text-6xl font-semibold text-primary/20">
            {title.slice(0, 1).toUpperCase()}
          </div>
        )}
        <div className="absolute left-2 top-2 flex gap-1.5">
          <ListingStatusBadge active={listing.active} />
          {encrypted ? (
            <Badge variant="primary">
              <Lock className="mr-1 h-3 w-3" /> Encrypted
            </Badge>
          ) : (
            <Badge variant="warning">
              <Globe className="mr-1 h-3 w-3" /> Public
            </Badge>
          )}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-1 text-sm font-semibold text-foreground">{title}</h3>
          <span className="shrink-0 text-sm font-semibold text-primary">{formatUsdcDisplay(listing.price)}</span>
        </div>
        <p className="line-clamp-2 text-xs text-muted-foreground">{description}</p>
        <div className="mt-auto flex items-center justify-between text-[11px] text-muted-foreground">
          <span>{meta ? CATEGORY_LABEL[meta.category] : "Uncategorised"}</span>
          <span className="font-mono">{shortenAddress(listing.seller)}</span>
        </div>
      </div>
    </Card>
  );
}
