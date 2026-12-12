"use client";

/**
 * Off-chain listing metadata for the Access Marketplace.
 *
 * The Arc contract only stores a 32-byte content digest and a Morse entry hash — nothing
 * human-readable. Seller-visible metadata (title, description, category, preview, Morse file id,
 * encryption claim) lives here, keyed by Arc tier + listingId. Stored in localStorage so a seller
 * can continue to manage their listings without a server; a future phase can add a shared index.
 *
 * SECURITY: these records NEVER contain decryption keys, Seal session material or plaintext
 * filenames beyond what the seller chose to publish. A buyer sees only the published fields; the
 * Morse file id is public (it's already an on-chain object id).
 */

import { useSyncExternalStore } from "react";

import type { NetworkTier } from "@/lib/config/networks";

export type ListingCategory =
  | "research"
  | "design"
  | "data"
  | "media"
  | "document"
  | "code"
  | "other";

export type ListingMetadata = {
  tier: NetworkTier;
  listingId: string;
  sellerArcAddress: string; // lowercase hex
  /** Public display title the seller chose. Not the real filename. */
  title: string;
  /** Short seller-authored description. May be empty. */
  description: string;
  category: ListingCategory;
  /** Optional preview image URL (data URL or Walrus aggregator URL). */
  previewUrl: string | null;
  /** Morse RecipientFile id. Required so the seller can authorise buyers. Public on-chain id. */
  morseFileId: string;
  /** Internal ARCIVE file id (ArciveFileRecord.id) so the seller dashboard can link back. */
  arciveFileId: string;
  /** "seal" or "none"; lets the UI label whether access is encryption-gated. */
  encryption: "seal" | "none";
  /** Optional expiry (unix ms) after which the seller should stop authorising buyers. */
  expiresAt: number | null;
  createdAt: number;
};

const VERSION = 1;

function key(tier: NetworkTier, seller: string) {
  return `arcive:listing-metadata:v${VERSION}:${tier}:${seller.toLowerCase()}`;
}

type Store = { version: number; items: ListingMetadata[] };

function storage(): Storage | null {
  return typeof window === "undefined" ? null : window.localStorage;
}

const snapshots = new Map<string, Store>();
const listeners = new Map<string, Set<() => void>>();

function emptyStore(): Store {
  return { version: VERSION, items: [] };
}

function read(tier: NetworkTier, seller: string): Store {
  const k = key(tier, seller);
  const cached = snapshots.get(k);
  if (cached) return cached;
  const raw = storage()?.getItem(k);
  if (!raw) {
    snapshots.set(k, emptyStore());
    return snapshots.get(k)!;
  }
  try {
    const parsed = JSON.parse(raw) as Store;
    if (parsed.version !== VERSION || !Array.isArray(parsed.items)) {
      snapshots.set(k, emptyStore());
      return snapshots.get(k)!;
    }
    snapshots.set(k, parsed);
    return parsed;
  } catch {
    snapshots.set(k, emptyStore());
    return snapshots.get(k)!;
  }
}

function write(tier: NetworkTier, seller: string, store: Store) {
  const k = key(tier, seller);
  snapshots.set(k, store);
  try {
    storage()?.setItem(k, JSON.stringify(store));
  } catch {
    // quota / private mode — in-memory copy still works for this session
  }
  listeners.get(k)?.forEach((l) => l());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (ev) => {
    if (!ev.key?.startsWith("arcive:listing-metadata:")) return;
    snapshots.delete(ev.key);
    listeners.get(ev.key)?.forEach((l) => l());
  });
}

export function listListingMetadata(tier: NetworkTier, seller: string): ListingMetadata[] {
  return read(tier, seller).items;
}

export function getListingMetadata(
  tier: NetworkTier,
  seller: string,
  listingId: string,
): ListingMetadata | null {
  return read(tier, seller).items.find((i) => i.listingId === listingId) ?? null;
}

export function putListingMetadata(meta: ListingMetadata) {
  const store = read(meta.tier, meta.sellerArcAddress);
  const others = store.items.filter((i) => i.listingId !== meta.listingId);
  write(meta.tier, meta.sellerArcAddress, { version: VERSION, items: [meta, ...others] });
}

export function patchListingMetadata(
  tier: NetworkTier,
  seller: string,
  listingId: string,
  patch: Partial<ListingMetadata>,
) {
  const store = read(tier, seller);
  const items = store.items.map((i) => (i.listingId === listingId ? { ...i, ...patch, listingId: i.listingId } : i));
  write(tier, seller, { version: VERSION, items });
}

export function removeListingMetadata(tier: NetworkTier, seller: string, listingId: string) {
  const store = read(tier, seller);
  write(tier, seller, { version: VERSION, items: store.items.filter((i) => i.listingId !== listingId) });
}

export function useListingMetadataList(tier: NetworkTier, seller: string | null) {
  return useSyncExternalStore(
    (listener) => {
      if (!seller) return () => undefined;
      const k = key(tier, seller);
      const set = listeners.get(k) ?? new Set();
      set.add(listener);
      listeners.set(k, set);
      return () => set.delete(listener);
    },
    () => (seller ? read(tier, seller).items : NO_METADATA),
    () => NO_METADATA,
  );
}

/** A stable empty snapshot for useSyncExternalStore. */
const NO_METADATA: ReturnType<typeof read>["items"] = [];
