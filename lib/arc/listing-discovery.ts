"use client";

/**
 * Discover listings on Arc by reading `ListingCreated` and `ListingDeactivated` logs.
 *
 * MVP strategy: pull the N most recent `ListingCreated` events via `eth_getLogs` from the latest
 * block backwards, resolve each listingId through `getListing()` to fold in the current price and
 * active flag, then drop deactivated ones.
 *
 * This does NOT implement a global marketplace index. A dedicated indexer (the goal of a later
 * phase) would scale further; for now, a bounded recent window matches ARCIVE's use case where
 * buyers browse new listings and then jump to specific detail pages via share links.
 */

import { parseEventLogs, type Address } from "viem";

import { ARCIVE_MARKETPLACE_ABI } from "@/lib/arc/abi";
import {
  getArcPublicClient,
  readListing,
  requireMarketplaceAddress,
  type Listing,
} from "@/lib/arc/marketplace";

export type DiscoveredListing = Listing & {
  /** Block at which the listing was created. */
  createdBlock: bigint;
  arcTxHash: `0x${string}`;
};

type DiscoverOptions = {
  /** How far back (in blocks) to scan. Default: 50_000. */
  lookbackBlocks?: bigint;
  /** Max number of events to request from the RPC per page. */
  pageSize?: bigint;
  /** Max listings to return after filtering. */
  limit?: number;
  /** Only listings from this seller. */
  seller?: Address;
  /** Include inactive listings. Default false. */
  includeInactive?: boolean;
};

/**
 * Scan the configured Arc chain for recent listings. Chunked in `pageSize` block ranges to avoid
 * public-RPC log limits.
 */
export async function discoverRecentListings(opts: DiscoverOptions = {}): Promise<DiscoveredListing[]> {
  const client = getArcPublicClient();
  const address = requireMarketplaceAddress();
  const lookback = opts.lookbackBlocks ?? 50_000n;
  const pageSize = opts.pageSize ?? 5_000n;
  const limit = opts.limit ?? 48;

  const latest = await client.getBlockNumber();
  const from = latest > lookback ? latest - lookback : 0n;

  const events: { listingId: bigint; blockNumber: bigint; txHash: `0x${string}` }[] = [];

  let cursor = latest;
  while (cursor >= from && events.length < limit * 4) {
    const start = cursor - pageSize + 1n > from ? cursor - pageSize + 1n : from;
    const logs = await client.getLogs({
      address,
      event: ARCIVE_MARKETPLACE_ABI.find((i) => i.type === "event" && i.name === "ListingCreated") as never,
      fromBlock: start,
      toBlock: cursor,
    });
    const parsed = parseEventLogs({
      abi: ARCIVE_MARKETPLACE_ABI,
      eventName: "ListingCreated",
      logs,
    });
    for (const log of parsed) {
      events.push({
        listingId: log.args.listingId,
        blockNumber: log.blockNumber ?? 0n,
        txHash: log.transactionHash ?? ("0x" as `0x${string}`),
      });
    }
    if (start === from) break;
    cursor = start - 1n;
  }

  events.sort((a, b) => (b.blockNumber === a.blockNumber ? 0 : b.blockNumber > a.blockNumber ? 1 : -1));

  const out: DiscoveredListing[] = [];
  for (const ev of events) {
    if (out.length >= limit) break;
    try {
      const listing = await readListing(ev.listingId);
      if (opts.seller && listing.seller.toLowerCase() !== opts.seller.toLowerCase()) continue;
      if (!opts.includeInactive && !listing.active) continue;
      out.push({ ...listing, createdBlock: ev.blockNumber, arcTxHash: ev.txHash });
    } catch {
      // Listing id disappeared between log and read: ignore.
    }
  }
  return out;
}
