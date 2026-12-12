"use client";

/**
 * Discover listings on Arc by reading them straight from the marketplace contract.
 *
 * The contract numbers listings 0, 1, 2… and exposes `nextListingId`, so the newest listings are read by id,
 * newest first, through `getListing()` (current price and active flag included). Nothing depends on block
 * ranges: Arc produces a block every 0.5 s, so a log scan over a fixed window would silently drop any listing
 * older than a few hours. A dedicated indexer could add search over very large catalogues later.
 */

import type { Address } from "viem";

import { ARCIVE_MARKETPLACE_ABI } from "@/lib/arc/abi";
import {
  getArcPublicClient,
  readListing,
  requireMarketplaceAddress,
  type Listing,
} from "@/lib/arc/marketplace";

export type DiscoveredListing = Listing;

type DiscoverOptions = {
  /** Max listings to return after filtering. Default 48. */
  limit?: number;
  /** Most listing ids to read, newest first. Default 400; bounds RPC load when filters skip many. */
  maxScan?: number;
  /** Only listings from this seller. */
  seller?: Address;
  /** Include inactive listings. Default false. */
  includeInactive?: boolean;
};

// Public Arc RPCs rate-limit bursts; a few reads at a time keeps us under it (viem also retries 429s).
const READ_CONCURRENCY = 4;

/** The newest listings on the configured Arc chain, newest first. */
export async function discoverRecentListings(opts: DiscoverOptions = {}): Promise<DiscoveredListing[]> {
  const client = getArcPublicClient();
  const address = requireMarketplaceAddress();
  const limit = opts.limit ?? 48;
  const maxScan = BigInt(opts.maxScan ?? 400);

  const next = await client.readContract({ address, abi: ARCIVE_MARKETPLACE_ABI, functionName: "nextListingId" });
  const lowest = next > maxScan ? next - maxScan : 0n;

  const out: DiscoveredListing[] = [];
  let id = next - 1n;
  while (id >= lowest && out.length < limit) {
    const batch: bigint[] = [];
    for (; batch.length < READ_CONCURRENCY && id >= lowest; id--) batch.push(id);
    const listings = await Promise.all(batch.map((listingId) => readListing(listingId).catch(() => null)));
    for (const listing of listings) {
      if (!listing || out.length >= limit) continue;
      if (opts.seller && listing.seller.toLowerCase() !== opts.seller.toLowerCase()) continue;
      if (!opts.includeInactive && !listing.active) continue;
      out.push(listing);
    }
  }
  return out;
}
