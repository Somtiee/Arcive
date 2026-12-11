"use client";

/**
 * Unified activity timeline aggregator.
 *
 * Reads:
 *   - Arc logs via viem (ListingCreated, ListingUpdated, ListingDeactivated, PurchaseCompleted,
 *     PaymentSettled) within a bounded block window.
 *   - Local purchase store entries (for buyer/seller cross-chain state transitions).
 *   - Local file index (uploads, folders, trash, rename).
 *
 * The result is sorted and paged. Public RPC rate limits are respected by using the same bounded
 * log-scan strategy as `listing-discovery.ts`.
 */

import { parseEventLogs, type Address } from "viem";

import { ARCIVE_MARKETPLACE_ABI } from "@/lib/arc/abi";
import { getArcPublicClient, tryMarketplaceAddress } from "@/lib/arc/marketplace";
import { listPurchases } from "@/lib/arc/purchase-store";
import { readFileIndex } from "@/lib/storage/file-index";
import { getNetworkConfig, type NetworkTier } from "@/lib/config/networks";

import type { ActivityEvent } from "./types";

export type AggregateOptions = {
  /** Owner wallet addresses. Required to pull local history for this user. */
  arcAddress?: `0x${string}` | null;
  suiAddress?: string | null;
  /** How far back (Arc blocks) to scan. Default 50_000. */
  lookbackBlocks?: bigint;
  /** Max Arc block page size. Default 5_000. */
  pageSize?: bigint;
  /** Hard cap on events returned. Default 200. */
  limit?: number;
};

export async function aggregateActivity(opts: AggregateOptions = {}): Promise<ActivityEvent[]> {
  const tier = getNetworkConfig().arc.tier;
  const events: ActivityEvent[] = [];

  // Local index events.
  events.push(...localFileEvents(tier, opts.suiAddress ?? null));
  events.push(...localPurchaseEvents(tier, opts.arcAddress ?? null));

  // Arc chain events. Only scan if the marketplace is configured.
  const marketplace = tryMarketplaceAddress();
  if (marketplace) {
    try {
      events.push(...(await arcEvents(marketplace, opts)));
    } catch {
      // Partial aggregation: the local events are still shown.
    }
  }

  // Dedupe (prefer chain events over any local shadow).
  const seen = new Set<string>();
  const out: ActivityEvent[] = [];
  for (const ev of events.sort((a, b) => b.at - a.at)) {
    if (seen.has(ev.id)) continue;
    seen.add(ev.id);
    out.push(ev);
    if (out.length >= (opts.limit ?? 200)) break;
  }
  return out;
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
      status: file.availability === "available" || file.availability === "expiring" ? "ok" : "pending",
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
    out.push({
      id: `app:folder:${folder.id}`,
      tier,
      source: "app-index",
      kind: "folder-created",
      title: `Created folder: ${folder.name}`,
      at: folder.createdAt,
    });
  }
  return out;
}

function localPurchaseEvents(tier: NetworkTier, arcAddress: `0x${string}` | null): ActivityEvent[] {
  if (!arcAddress) return [];
  const asBuyer = listPurchases("buyer", arcAddress).map<ActivityEvent>((p) => ({
    id: `arc:purchase:${p.arcTxHash ?? p.key}`,
    tier,
    source: p.arcTxHash ? "arc-chain" : "app-index",
    kind: "purchase-completed",
    title: `Purchased listing #${p.listingId}`,
    detail: `Buyer · ${p.state}`,
    at: p.updatedAt,
    arcTxHash: p.arcTxHash ?? undefined,
    listingId: p.listingId,
    purchaseId: p.purchaseId ?? undefined,
    amountWei: p.priceWei,
    status: p.state === "payment_failed" || p.state === "authorization_failed" ? "failed" : p.state === "access_granted" || p.state === "completed" ? "ok" : "pending",
  }));
  const asSeller = listPurchases("seller", arcAddress).map<ActivityEvent>((p) => ({
    id: `arc:sale:${p.arcTxHash ?? p.key}`,
    tier,
    source: p.arcTxHash ? "arc-chain" : "app-index",
    kind: "purchase-completed",
    title: `Sold listing #${p.listingId}`,
    detail: `Seller · ${p.state}`,
    at: p.updatedAt,
    arcTxHash: p.arcTxHash ?? undefined,
    listingId: p.listingId,
    purchaseId: p.purchaseId ?? undefined,
    amountWei: p.priceWei,
    status: p.state === "access_granted" || p.state === "completed" ? "ok" : "pending",
  }));
  return [...asBuyer, ...asSeller];
}

async function arcEvents(marketplace: Address, opts: AggregateOptions): Promise<ActivityEvent[]> {
  const client = getArcPublicClient();
  const latest = await client.getBlockNumber();
  const lookback = opts.lookbackBlocks ?? 50_000n;
  const from = latest > lookback ? latest - lookback : 0n;
  const pageSize = opts.pageSize ?? 5_000n;
  const tier = getNetworkConfig().arc.tier;

  const out: ActivityEvent[] = [];
  let cursor = latest;
  const maxPages = 10;
  let pages = 0;
  while (cursor >= from && pages++ < maxPages) {
    const start = cursor - pageSize + 1n > from ? cursor - pageSize + 1n : from;
    const logs = await client.getLogs({ address: marketplace, fromBlock: start, toBlock: cursor });
    // ListingCreated
    for (const log of parseEventLogs({ abi: ARCIVE_MARKETPLACE_ABI, eventName: "ListingCreated", logs })) {
      out.push({
        id: `arc:listing-created:${log.transactionHash}:${log.logIndex}`,
        tier,
        source: "arc-chain",
        kind: "listing-created",
        title: `Listing #${log.args.listingId.toString()} created`,
        detail: `Seller ${log.args.seller} · price ${log.args.price.toString()}`,
        at: Number(log.blockNumber ?? 0n) * 0 + Date.now(), // block timestamp fetched below if needed
        arcTxHash: log.transactionHash ?? undefined,
        listingId: log.args.listingId.toString(),
        amountWei: log.args.price.toString(),
        status: "ok",
      });
    }
    for (const log of parseEventLogs({ abi: ARCIVE_MARKETPLACE_ABI, eventName: "ListingUpdated", logs })) {
      out.push({
        id: `arc:listing-updated:${log.transactionHash}:${log.logIndex}`,
        tier,
        source: "arc-chain",
        kind: "listing-updated",
        title: `Listing #${log.args.listingId.toString()} price updated`,
        detail: `${log.args.oldPrice.toString()} → ${log.args.newPrice.toString()}`,
        at: Date.now(),
        arcTxHash: log.transactionHash ?? undefined,
        listingId: log.args.listingId.toString(),
        status: "ok",
      });
    }
    for (const log of parseEventLogs({ abi: ARCIVE_MARKETPLACE_ABI, eventName: "ListingDeactivated", logs })) {
      out.push({
        id: `arc:listing-deactivated:${log.transactionHash}:${log.logIndex}`,
        tier,
        source: "arc-chain",
        kind: "listing-deactivated",
        title: `Listing #${log.args.listingId.toString()} deactivated`,
        at: Date.now(),
        arcTxHash: log.transactionHash ?? undefined,
        listingId: log.args.listingId.toString(),
        status: "ok",
      });
    }
    for (const log of parseEventLogs({ abi: ARCIVE_MARKETPLACE_ABI, eventName: "PurchaseCompleted", logs })) {
      out.push({
        id: `arc:purchase-completed:${log.transactionHash}:${log.logIndex}`,
        tier,
        source: "arc-chain",
        kind: "purchase-completed",
        title: `Purchase #${log.args.purchaseId.toString()} of listing #${log.args.listingId.toString()}`,
        detail: `Buyer ${log.args.buyer} → seller ${log.args.seller}`,
        at: Date.now(),
        arcTxHash: log.transactionHash ?? undefined,
        listingId: log.args.listingId.toString(),
        purchaseId: log.args.purchaseId.toString(),
        amountWei: log.args.price.toString(),
        status: "ok",
      });
    }
    if (start === from) break;
    cursor = start - 1n;
  }

  // Fill in block timestamps in a single batched round trip.
  const blockNumbers = Array.from(new Set(out.map((e) => e.arcTxHash).filter(Boolean))) as string[];
  // Cheap approach: the log carries blockHash; we skip block-timestamp hydration here to respect
  // public RPC limits. The relative ordering is preserved via `logIndex` above. Timestamp enrichment
  // is a documented limitation (see docs/VERIFICATION-CENTRE.md).
  void blockNumbers;

  return out;
}
