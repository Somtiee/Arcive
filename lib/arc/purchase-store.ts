"use client";

/**
 * Cross-chain purchase state machine for the ARCIVE Access Marketplace.
 *
 * ARC and SUI are independent networks. A successful Arc payment does NOT automatically grant Seal
 * access on Sui; the seller must call Morse `addRecipient` with the buyer's verified Sui address.
 * This store tracks the state each purchase is in from the current browser's point of view.
 *
 * There are TWO views on the same underlying data:
 *   - **Buyer view** (keyed by buyer Arc address): purchases the user has made.
 *   - **Seller view** (keyed by seller Arc address): purchases of the user's listings for which
 *     a buyer has provided a verified access claim (see access-claim.ts).
 *
 * State transitions are append-only; a failed step is recorded in `history` for the dashboard.
 *
 * The Arc contract in Phase 05 uses *direct settlement*. There is no on-chain escrow and no
 * contract refund flow, so `refund_pending` / `refunded` states exist in the enum for UX
 * completeness only when the seller issues an off-chain refund; the contract itself is silent on
 * that transition.
 */

import { useSyncExternalStore } from "react";

import type { NetworkTier } from "@/lib/config/networks";

export type PurchaseState =
  | "draft"
  | "awaiting_payment"
  | "payment_submitted"
  | "payment_confirmed"
  | "access_pending"
  | "authorization_submitted"
  | "access_granted"
  | "completed"
  | "payment_failed"
  | "authorization_failed"
  | "refund_pending"
  | "refunded"
  | "expired";

export type PurchaseRecord = {
  /** Composite key: `${tier}:${listingId}:${arcTxHash}`. Stable across both parties. */
  key: string;
  tier: NetworkTier;
  /** On-chain purchase id emitted by the marketplace contract. Null until payment_confirmed. */
  purchaseId: string | null;
  listingId: string;
  arcTxHash: `0x${string}` | null;
  buyerArcAddress: string; // lowercase
  sellerArcAddress: string; // lowercase
  /** Native 18-decimal USDC as string. */
  priceWei: string;
  /** Morse RecipientFile id the seller must authorise against. Known after the seller's metadata links it. */
  morseFileId: string | null;
  /** Buyer-provided, Sui-wallet-signed Sui address (set when the buyer's AccessClaim is imported). */
  buyerSuiAddress: string | null;
  /** Sui transaction digest of the `addRecipient` call. Known once the seller authorises. */
  suiAuthorizationDigest: string | null;
  state: PurchaseState;
  history: Array<{ at: number; state: PurchaseState; note?: string }>;
  updatedAt: number;
};

const VERSION = 1;

function key(role: "buyer" | "seller", address: string) {
  return `arcive:purchases:v${VERSION}:${role}:${address.toLowerCase()}`;
}

type Store = { version: number; items: PurchaseRecord[] };

const snapshots = new Map<string, Store>();
const listeners = new Map<string, Set<() => void>>();

function storage(): Storage | null {
  return typeof window === "undefined" ? null : window.localStorage;
}

function empty(): Store {
  return { version: VERSION, items: [] };
}

function read(role: "buyer" | "seller", address: string): Store {
  const k = key(role, address);
  const cached = snapshots.get(k);
  if (cached) return cached;
  const raw = storage()?.getItem(k);
  if (!raw) {
    snapshots.set(k, empty());
    return snapshots.get(k)!;
  }
  try {
    const parsed = JSON.parse(raw) as Store;
    if (parsed.version !== VERSION || !Array.isArray(parsed.items)) {
      snapshots.set(k, empty());
      return snapshots.get(k)!;
    }
    snapshots.set(k, parsed);
    return parsed;
  } catch {
    snapshots.set(k, empty());
    return snapshots.get(k)!;
  }
}

function write(role: "buyer" | "seller", address: string, store: Store) {
  const k = key(role, address);
  snapshots.set(k, store);
  try {
    storage()?.setItem(k, JSON.stringify(store));
  } catch {
    // quota / private mode
  }
  listeners.get(k)?.forEach((l) => l());
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (ev) => {
    if (!ev.key?.startsWith("arcive:purchases:")) return;
    snapshots.delete(ev.key);
    listeners.get(ev.key)?.forEach((l) => l());
  });
}

const sortedCache = new WeakMap<Store, PurchaseRecord[]>();

/**
 * Newest first. The result is cached per store snapshot, so repeated calls return the same array
 * until the store changes (useSyncExternalStore requires a stable snapshot).
 */
export function listPurchases(role: "buyer" | "seller", address: string): PurchaseRecord[] {
  const store = read(role, address);
  let sorted = sortedCache.get(store);
  if (!sorted) {
    sorted = store.items.slice().sort((a, b) => b.updatedAt - a.updatedAt);
    sortedCache.set(store, sorted);
  }
  return sorted;
}

export function getPurchase(role: "buyer" | "seller", address: string, key: string): PurchaseRecord | null {
  return read(role, address).items.find((i) => i.key === key) ?? null;
}

export function buildPurchaseKey(tier: NetworkTier, listingId: string, arcTxHash: string | null, buyer: string) {
  // When the tx hash is unknown (very early draft state) fall back to buyer+listing to avoid
  // collisions across buyers' drafts. Once the hash is known the draft is replaced (see finalizeDraft).
  return arcTxHash ? `${tier}:${listingId}:${arcTxHash.toLowerCase()}` : `${tier}:${listingId}:draft:${buyer.toLowerCase()}`;
}

/** Removes a draft once its confirmed record (keyed by tx hash) exists. */
export function removePurchase(role: "buyer" | "seller", address: string, key: string) {
  const store = read(role, address);
  if (!store.items.some((i) => i.key === key)) return;
  write(role, address, { version: VERSION, items: store.items.filter((i) => i.key !== key) });
}

const ALLOWED: Record<PurchaseState, readonly PurchaseState[]> = {
  draft: ["awaiting_payment", "payment_failed"],
  awaiting_payment: ["payment_submitted", "payment_confirmed", "payment_failed"],
  payment_submitted: ["payment_confirmed", "payment_failed"],
  payment_confirmed: ["access_pending", "authorization_submitted", "access_granted", "refund_pending", "expired"],
  access_pending: ["authorization_submitted", "access_granted", "authorization_failed", "refund_pending", "expired"],
  authorization_submitted: ["access_granted", "authorization_failed"],
  authorization_failed: ["authorization_submitted", "access_granted", "refund_pending"],
  access_granted: ["completed"],
  payment_failed: ["awaiting_payment"],
  refund_pending: ["refunded"],
  completed: [],
  refunded: [],
  expired: [],
};

/** Whether the state machine allows moving from `from` to `to`. Staying put is always allowed. */
export function canTransition(from: PurchaseState, to: PurchaseState): boolean {
  return from === to || ALLOWED[from].includes(to);
}

/**
 * Inserts or updates a record. An existing record never moves backwards: re-importing a claim for a
 * purchase that already has access granted keeps the granted state.
 */
export function putPurchase(role: "buyer" | "seller", address: string, record: PurchaseRecord): PurchaseRecord {
  const store = read(role, address);
  const existing = store.items.find((i) => i.key === record.key);
  if (existing && !canTransition(existing.state, record.state)) return existing;
  const others = store.items.filter((i) => i.key !== record.key);
  const history =
    existing && existing.state !== record.state
      ? [...existing.history, ...record.history.filter((h) => h.at > (existing.history.at(-1)?.at ?? 0))]
      : existing
        ? existing.history
        : record.history;
  const next = { ...existing, ...record, history, updatedAt: Date.now() };
  write(role, address, { version: VERSION, items: [next, ...others] });
  return next;
}

/** Moves a record to `nextState`. Returns null (and writes nothing) for an illegal transition. */
export function transitionPurchase(
  role: "buyer" | "seller",
  address: string,
  key: string,
  nextState: PurchaseState,
  patch?: Partial<PurchaseRecord>,
  note?: string,
): PurchaseRecord | null {
  const store = read(role, address);
  const idx = store.items.findIndex((i) => i.key === key);
  if (idx === -1) return null;
  const current = store.items[idx];
  if (!canTransition(current.state, nextState)) return null;
  const next: PurchaseRecord = {
    ...current,
    ...patch,
    state: nextState,
    history: [...current.history, { at: Date.now(), state: nextState, note }],
    updatedAt: Date.now(),
  };
  const items = [...store.items];
  items[idx] = next;
  write(role, address, { version: VERSION, items });
  return next;
}

export function usePurchases(role: "buyer" | "seller", address: string | null): PurchaseRecord[] {
  return useSyncExternalStore(
    (listener) => {
      if (!address) return () => undefined;
      const k = key(role, address);
      const set = listeners.get(k) ?? new Set();
      set.add(listener);
      listeners.set(k, set);
      return () => set.delete(listener);
    },
    () => (address ? listPurchases(role, address) : NO_PURCHASES),
    () => NO_PURCHASES,
  );
}

/** A stable empty snapshot: returning a fresh [] each call makes useSyncExternalStore loop forever. */
const NO_PURCHASES: PurchaseRecord[] = [];

/** States that still need the seller to act. */
export const SELLER_ACTIONABLE_STATES: readonly PurchaseState[] = [
  "payment_confirmed",
  "access_pending",
  "authorization_failed",
];

/** States that let the buyer download. */
export const BUYER_DOWNLOADABLE_STATES: readonly PurchaseState[] = ["access_granted", "completed"];

export function isTerminal(state: PurchaseState): boolean {
  return state === "completed" || state === "refunded" || state === "expired" || state === "payment_failed";
}

export function stateLabel(state: PurchaseState): string {
  switch (state) {
    case "draft":
      return "Draft";
    case "awaiting_payment":
      return "Awaiting payment";
    case "payment_submitted":
      return "Payment submitted";
    case "payment_confirmed":
      return "Payment confirmed";
    case "access_pending":
      return "Access pending";
    case "authorization_submitted":
      return "Authorizing on Sui";
    case "access_granted":
      return "Access granted";
    case "completed":
      return "Completed";
    case "payment_failed":
      return "Payment failed";
    case "authorization_failed":
      return "Authorization failed";
    case "refund_pending":
      return "Refund pending";
    case "refunded":
      return "Refunded";
    case "expired":
      return "Expired";
  }
}
