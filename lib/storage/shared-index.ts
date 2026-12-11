"use client";

import { useSyncExternalStore } from "react";

import type { NetworkTier } from "@/lib/config/networks";

import type { SharedFileEntry } from "./recovery";

/**
 * Files other wallets shared with this Sui address, remembered in this browser. Membership is always
 * re-checked on chain before use; this list only saves rediscovering them. Real names are filled in
 * after a successful decryption.
 */

const listeners = new Map<string, Set<() => void>>();
const snapshots = new Map<string, SharedFileEntry[]>();
const EMPTY: SharedFileEntry[] = [];

export function sharedIndexKey(network: NetworkTier, address: string) {
  return `arcive:shared:v1:${network}:${address.toLowerCase()}`;
}

export function readSharedIndex(network: NetworkTier, address: string): SharedFileEntry[] {
  const key = sharedIndexKey(network, address);
  const cached = snapshots.get(key);
  if (cached) return cached;
  let entries: SharedFileEntry[] = [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? "[]") as unknown;
    if (Array.isArray(parsed)) {
      entries = parsed.filter(
        (entry): entry is SharedFileEntry => Boolean(entry) && typeof (entry as SharedFileEntry).morseFileId === "string",
      );
    }
  } catch {
    entries = [];
  }
  snapshots.set(key, entries);
  return entries;
}

export function updateSharedIndex(
  network: NetworkTier,
  address: string,
  update: (entries: SharedFileEntry[]) => SharedFileEntry[],
) {
  const key = sharedIndexKey(network, address);
  const next = update(readSharedIndex(network, address));
  snapshots.set(key, next);
  try {
    window.localStorage.setItem(key, JSON.stringify(next));
  } catch {
    // Keep the in-memory copy.
  }
  listeners.get(key)?.forEach((listener) => listener());
}

export function mergeSharedEntries(existing: SharedFileEntry[], found: SharedFileEntry[]): SharedFileEntry[] {
  const byId = new Map(existing.map((entry) => [entry.morseFileId, entry]));
  for (const entry of found) {
    const known = byId.get(entry.morseFileId);
    byId.set(entry.morseFileId, known ? { ...entry, name: known.name, mimeType: known.mimeType, discoveredAt: known.discoveredAt } : entry);
  }
  return [...byId.values()].sort((a, b) => b.discoveredAt - a.discoveredAt);
}

export function useSharedIndex(network: NetworkTier, address: string | null): SharedFileEntry[] {
  return useSyncExternalStore(
    (listener) => {
      if (!address) return () => undefined;
      const key = sharedIndexKey(network, address);
      const set = listeners.get(key) ?? new Set();
      set.add(listener);
      listeners.set(key, set);
      return () => set.delete(listener);
    },
    () => (address ? readSharedIndex(network, address) : EMPTY),
    () => EMPTY,
  );
}
