"use client";

/**
 * Activity timeline for the connected user.
 *
 * Sources:
 *   - Arc chain: marketplace events in a bounded recent block window that involve the connected
 *     Arc address (as seller or buyer). Times come from the block header; when a block's time
 *     could not be read within the request budget, the event keeps its block number and shows
 *     "time unknown". Times are never invented.
 *   - App index (this browser): uploads, folders, trash, and each purchase's access status.
 *
 * Sui events are not read here. Membership and transactions are checked per item in the
 * Verification Centre.
 */

import { parseEventLogs, type Address, type Log, type PublicClient } from "viem";

import { ARCIVE_MARKETPLACE_ABI } from "@/lib/arc/abi";
import { getArcPublicClient, tryMarketplaceAddress } from "@/lib/arc/marketplace";
import { listPurchases, stateLabel } from "@/lib/arc/purchase-store";
import { getMarketplaceDeployBlock, getNetworkConfig, type NetworkTier } from "@/lib/config/networks";
import { readFileIndex } from "@/lib/storage/file-index";

import type { ActivityEvent } from "./types";

/** Arc produces a block every 0.5 s: 600,000 blocks is about 3.5 days of marketplace history. */
export const DEFAULT_LOOKBACK_BLOCKS = BigInt(600_000);
/** Public Arc RPCs answer eth_getLogs for at most 10,000 blocks per request. */
const PAGE_BLOCKS = BigInt(10_000);
const MAX_PAGES = 60;
const PAGE_CONCURRENCY = 3;
/** Upper bound on block-header reads per refresh, to respect public RPC limits. */
const MAX_TIMESTAMP_READS = 40;
const TIMESTAMP_CONCURRENCY = 5;

export type AggregateOptions = {
  arcAddress?: `0x${string}` | null;
  suiAddress?: string | null;
  lookbackBlocks?: bigint;
  limit?: number;
  client?: PublicClient;
  marketplace?: Address | null;
};

export type ActivityResult = {
  events: ActivityEvent[];
  arcScan: { scanned: boolean; fromBlock: string | null; toBlock: string | null; error: string | null; timesUnknown: number };
};

export async function aggregateActivity(opts: AggregateOptions = {}): Promise<ActivityResult> {
  const tier = getNetworkConfig().arc.tier;
  const events: ActivityEvent[] = [...localFileEvents(tier, opts.suiAddress ?? null), ...localPurchaseEvents(tier, opts.arcAddress ?? null)];
  const arcScan: ActivityResult["arcScan"] = { scanned: false, fromBlock: null, toBlock: null, error: null, timesUnknown: 0 };

  const marketplace = opts.marketplace === undefined ? tryMarketplaceAddress() : opts.marketplace;
  if (marketplace && opts.arcAddress) {
    try {
      const scan = await arcEvents(tier, marketplace, opts.arcAddress, opts);
      events.push(...scan.events);
      Object.assign(arcScan, { scanned: true, fromBlock: scan.fromBlock, toBlock: scan.toBlock, timesUnknown: scan.timesUnknown });
    } catch (err) {
      arcScan.error = err instanceof Error ? err.message : "Arc RPC request failed.";
    }
  }

  return { events: sortEvents(events).slice(0, opts.limit ?? 500), arcScan };
}

/** Newest first. Events with an unknown time sort after timed events, by block number. */
export function sortEvents(events: ActivityEvent[]): ActivityEvent[] {
  return [...events].sort((a, b) => {
    if (a.at !== null && b.at !== null) return b.at - a.at;
    if (a.at !== null) return -1;
    if (b.at !== null) return 1;
    return Number(BigInt(b.blockNumber ?? "0") - BigInt(a.blockNumber ?? "0"));
  });
}

function localFileEvents(tier: NetworkTier, suiAddress: string | null): ActivityEvent[] {
  if (!suiAddress) return [];
  const state = readFileIndex(tier, suiAddress);
  const out: ActivityEvent[] = [];
  for (const file of state.files) {
    out.push({
      id: `app:upload:${file.id}`,
      tier,
      source: "app-index",
      kind: "upload-completed",
      title: file.encryption === "seal" ? `Uploaded encrypted file: ${file.name}` : `Uploaded public file: ${file.name}`,
      detail: `Morse ${file.morseFileId.slice(0, 10)}… · Walrus ${file.walrusBlobId.slice(0, 10)}… · ${file.size.toLocaleString()} bytes`,
      at: file.uploadedAt,
      morseFileId: file.morseFileId,
      walrusBlobId: file.walrusBlobId,
      arciveFileId: file.id,
    });
    if (file.trashedAt) {
      out.push({
        id: `app:trashed:${file.id}:${file.trashedAt}`,
        tier,
        source: "app-index",
        kind: "file-trashed",
        title: `Moved to trash: ${file.name}`,
        at: file.trashedAt,
        arciveFileId: file.id,
      });
    }
  }
  for (const folder of state.folders) {
    out.push({ id: `app:folder:${folder.id}`, tier, source: "app-index", kind: "folder-created", title: `Created folder: ${folder.name}`, at: folder.createdAt });
  }
  return out;
}

/** Each purchase's cross-chain access status, as tracked in this browser. Payments come from Arc. */
function localPurchaseEvents(tier: NetworkTier, arcAddress: `0x${string}` | null): ActivityEvent[] {
  if (!arcAddress) return [];
  const toEvent = (role: "buyer" | "seller") => (p: ReturnType<typeof listPurchases>[number]): ActivityEvent => ({
    id: `app:access:${role}:${p.key}`,
    tier,
    source: "app-index",
    kind: "access-status",
    title: `${role === "buyer" ? "Bought" : "Sold"} listing #${p.listingId}: ${stateLabel(p.state)}`,
    detail: role === "buyer" ? "Access status tracked in this browser" : "Authorization status tracked in this browser",
    at: p.updatedAt,
    arcTxHash: p.arcTxHash ?? undefined,
    listingId: p.listingId,
    purchaseId: p.purchaseId ?? undefined,
    status:
      p.state === "payment_failed" || p.state === "authorization_failed"
        ? "failed"
        : p.state === "access_granted" || p.state === "completed"
          ? "ok"
          : "pending",
    role,
  });
  return [...listPurchases("buyer", arcAddress).map(toEvent("buyer")), ...listPurchases("seller", arcAddress).map(toEvent("seller"))];
}

async function arcEvents(tier: NetworkTier, marketplace: Address, me: Address, opts: AggregateOptions) {
  const client = opts.client ?? getArcPublicClient();
  const latest = await client.getBlockNumber();
  const lookback = opts.lookbackBlocks ?? DEFAULT_LOOKBACK_BLOCKS;
  // Never scan before the contract existed: for a young contract that is the whole history in a few requests.
  const deployBlock = getMarketplaceDeployBlock(tier, marketplace) ?? 0n;
  const windowStart = latest > lookback ? latest - lookback : 0n;
  const from = deployBlock > windowStart ? deployBlock : windowStart;
  const mine = (a: string | undefined) => !!a && a.toLowerCase() === me.toLowerCase();

  // Newest pages first, a few requests at a time.
  const ranges: { fromBlock: bigint; toBlock: bigint }[] = [];
  for (let cursor = latest; ranges.length < MAX_PAGES && cursor >= from; ) {
    const start = cursor - PAGE_BLOCKS + 1n > from ? cursor - PAGE_BLOCKS + 1n : from;
    ranges.push({ fromBlock: start, toBlock: cursor });
    if (start === from) break;
    cursor = start - 1n;
  }
  const logs: Log[] = [];
  for (let i = 0; i < ranges.length; i += PAGE_CONCURRENCY) {
    const pages = await Promise.all(
      ranges.slice(i, i + PAGE_CONCURRENCY).map((range) => client.getLogs({ address: marketplace, ...range })),
    );
    for (const page of pages) logs.push(...page);
  }
  // getLogs is already scoped by address; filter again in case an RPC ignores the filter.
  const fromMarketplace = logs.filter((l) => l.address.toLowerCase() === marketplace.toLowerCase());

  const out: ActivityEvent[] = [];
  const base = (log: { transactionHash: `0x${string}` | null; logIndex: number | null; blockNumber: bigint | null }, key: string) => ({
    id: `arc:${key}:${log.transactionHash}:${log.logIndex}`,
    tier,
    source: "arc-chain" as const,
    at: null,
    blockNumber: log.blockNumber?.toString(),
    arcTxHash: log.transactionHash ?? undefined,
    status: "ok" as const,
  });

  for (const log of parseEventLogs({ abi: ARCIVE_MARKETPLACE_ABI, eventName: "ListingCreated", logs: fromMarketplace })) {
    if (!mine(log.args.seller)) continue;
    out.push({
      ...base(log, "listing-created"),
      kind: "listing-created",
      title: `Listing #${log.args.listingId.toString()} created`,
      listingId: log.args.listingId.toString(),
      amountWei: log.args.price.toString(),
      role: "seller",
    });
  }
  for (const log of parseEventLogs({ abi: ARCIVE_MARKETPLACE_ABI, eventName: "ListingUpdated", logs: fromMarketplace })) {
    if (!mine(log.args.seller)) continue;
    out.push({
      ...base(log, "listing-updated"),
      kind: "listing-updated",
      title: `Listing #${log.args.listingId.toString()} price changed`,
      listingId: log.args.listingId.toString(),
      amountWei: log.args.newPrice.toString(),
      role: "seller",
    });
  }
  for (const log of parseEventLogs({ abi: ARCIVE_MARKETPLACE_ABI, eventName: "ListingDeactivated", logs: fromMarketplace })) {
    if (!mine(log.args.seller)) continue;
    out.push({ ...base(log, "listing-deactivated"), kind: "listing-deactivated", title: `Listing #${log.args.listingId.toString()} deactivated`, listingId: log.args.listingId.toString(), role: "seller" });
  }
  for (const log of parseEventLogs({ abi: ARCIVE_MARKETPLACE_ABI, eventName: "PurchaseCompleted", logs: fromMarketplace })) {
    const asSeller = mine(log.args.seller);
    if (!asSeller && !mine(log.args.buyer)) continue;
    out.push({
      ...base(log, "purchase-completed"),
      kind: "purchase-completed",
      title: asSeller
        ? `Sold listing #${log.args.listingId.toString()} (purchase #${log.args.purchaseId.toString()})`
        : `Paid for listing #${log.args.listingId.toString()} (purchase #${log.args.purchaseId.toString()})`,
      listingId: log.args.listingId.toString(),
      purchaseId: log.args.purchaseId.toString(),
      amountWei: log.args.price.toString(),
      protocolFeeWei: log.args.protocolFee.toString(),
      role: asSeller ? "seller" : "buyer",
    });
  }

  const timesUnknown = await fillBlockTimes(client, out);
  return { events: out, fromBlock: from.toString(), toBlock: latest.toString(), timesUnknown };
}

/** Reads block headers for the newest blocks, bounded and deduplicated. Returns how many events stay untimed. */
export async function fillBlockTimes(client: Pick<PublicClient, "getBlock">, events: ActivityEvent[]): Promise<number> {
  const blocks = Array.from(new Set(events.map((e) => e.blockNumber).filter((b): b is string => !!b)))
    .sort((a, b) => (BigInt(b) > BigInt(a) ? 1 : -1))
    .slice(0, MAX_TIMESTAMP_READS);
  const times = new Map<string, number>();
  for (let i = 0; i < blocks.length; i += TIMESTAMP_CONCURRENCY) {
    const batch = blocks.slice(i, i + TIMESTAMP_CONCURRENCY);
    const results = await Promise.allSettled(batch.map((b) => client.getBlock({ blockNumber: BigInt(b) })));
    results.forEach((r, j) => {
      if (r.status === "fulfilled") times.set(batch[j], Number(r.value.timestamp) * 1_000);
    });
  }
  let unknown = 0;
  for (const event of events) {
    const t = event.blockNumber ? times.get(event.blockNumber) : undefined;
    if (t === undefined) unknown++;
    else event.at = t;
  }
  return unknown;
}
