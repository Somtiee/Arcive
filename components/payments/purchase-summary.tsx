"use client";

import { type Listing } from "@/lib/arc/marketplace";
import { formatUsdcDisplay } from "@/lib/arc/payments";
import { arcAddressExplorerUrl } from "@/lib/arc/transactions";
import { shortenAddress } from "@/lib/utils";

/**
 * Displays what the buyer is about to pay and to whom. Shown right next to the confirm button so
 * the figures the wallet will see match the UI the user just read.
 */
export function PurchaseSummary({
  listing,
  protocolFeeBps,
}: {
  listing: Listing;
  protocolFeeBps?: number;
}) {
  const fee = protocolFeeBps ? (listing.price * BigInt(protocolFeeBps)) / 10_000n : 0n;
  const sellerGets = listing.price - fee;

  return (
    <div className="flex flex-col gap-2 rounded-md border border-border bg-surface p-3 text-sm">
      <Row label="Listing" value={`#${listing.listingId.toString()}`} />
      <Row
        label="Seller"
        value={
          <a
            className="text-primary hover:underline"
            href={arcAddressExplorerUrl(listing.seller)}
            target="_blank"
            rel="noreferrer noopener"
          >
            {shortenAddress(listing.seller)}
          </a>
        }
      />
      <Row label="Price" value={<span className="font-semibold">{formatUsdcDisplay(listing.price)}</span>} />
      {fee > 0n ? (
        <>
          <Row label="Protocol fee" value={formatUsdcDisplay(fee)} muted />
          <Row label="Seller receives" value={formatUsdcDisplay(sellerGets)} muted />
        </>
      ) : null}
    </div>
  );
}

function Row({ label, value, muted }: { label: string; value: React.ReactNode; muted?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={muted ? "text-xs text-muted-foreground" : "text-xs text-muted-foreground"}>{label}</span>
      <span className={muted ? "text-xs text-muted-foreground" : "text-sm text-foreground"}>{value}</span>
    </div>
  );
}
