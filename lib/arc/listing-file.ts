"use client";

import { buildRecipientFileEventTypes, RpcRecipientFilesReader, toRecipientFileId } from "@arcadiasystems/morse-sdk";
import { useQuery } from "@tanstack/react-query";
import { keccak256, toBytes, type Hex } from "viem";

import { morseEntryCommitment } from "@/lib/arc/marketplace";
import { getStorageProfile } from "@/lib/storage/profile";
import { getSuiClient } from "@/lib/sui/client";
import { queryEvents } from "@/lib/sui/queries";

/**
 * The Walrus file behind a marketplace listing, found from the listing's on-chain commitment alone.
 *
 * A listing stores keccak256(Morse file id) and keccak256(Walrus blob id) on Arc, not the ids
 * themselves, and its title lives in the seller's browser. Anyone can still find the file: scan recent
 * Morse RecipientFileCreated events on Sui for the id whose hash matches, then read that record. For a
 * public file this is all a buyer needs to download it, so public listings need no seller step.
 */

export type ListingFile = {
  morseFileId: string;
  owner: string;
  blobId: string;
  contentType: string;
  size: number;
  encrypted: boolean;
  createdAtMs: number;
  /** The record's Walrus blob id hashes to the listing's content digest. */
  blobMatchesListing: boolean;
};

const SCAN_PAGES = 10;
const found = new Map<string, Promise<ListingFile | null>>();

async function lookup(morseEntry: Hex, contentDigest: Hex): Promise<ListingFile | null> {
  const profile = getStorageProfile();
  const morse = profile.morse;
  const types = buildRecipientFileEventTypes(morse.recipientFileEventOriginPackageId ?? morse.packageId);
  let cursor: string | null = null;
  let id: string | null = null;
  for (let page = 0; page < SCAN_PAGES && !id; page += 1) {
    const result = await queryEvents({ type: types.RecipientFileCreated }, { cursor, order: "descending" });
    for (const event of result.data) {
      const candidate = String(event.parsedJson?.file ?? "");
      if (candidate && morseEntryCommitment(candidate).toLowerCase() === morseEntry.toLowerCase()) {
        id = candidate;
        break;
      }
    }
    if (!result.hasNextPage || !result.nextCursor) break;
    cursor = result.nextCursor;
  }
  if (!id) return null;
  const reader = RpcRecipientFilesReader.fromConfig(getSuiClient(), { packageId: morse.packageId });
  const file = await reader.getRecipientFile(toRecipientFileId(id));
  const prefix = await reader.getRecipientFileSealPrefix(toRecipientFileId(id));
  return {
    morseFileId: file.id,
    owner: file.owner,
    blobId: file.blobId,
    contentType: file.contentType,
    size: Number(file.size),
    encrypted: prefix !== null,
    createdAtMs: file.createdAtMs,
    blobMatchesListing: keccak256(toBytes(file.blobId)).toLowerCase() === contentDigest.toLowerCase(),
  };
}

/** Finds a listing's file. Found files are cached for the session; misses are retried next time. */
export function findListingFile(listing: { morseEntry: Hex; contentDigest: Hex }): Promise<ListingFile | null> {
  const key = `${getStorageProfile().tier}:${listing.morseEntry.toLowerCase()}`;
  let promise = found.get(key);
  if (!promise) {
    promise = lookup(listing.morseEntry, listing.contentDigest).then(
      (file) => {
        if (!file) found.delete(key);
        return file;
      },
      (error) => {
        found.delete(key);
        throw error;
      },
    );
    found.set(key, promise);
  }
  return promise;
}

export function useListingFile(listing: { morseEntry: Hex; contentDigest: Hex } | null) {
  return useQuery({
    queryKey: ["listing-file", getStorageProfile().tier, listing?.morseEntry ?? null],
    enabled: !!listing,
    queryFn: () => findListingFile(listing!),
    staleTime: 5 * 60_000,
    retry: 1,
  });
}

/** "PNG image · 376 KB" style label. */
export function describeListingFile(file: Pick<ListingFile, "contentType" | "size">): string {
  const type = file.contentType || "application/octet-stream";
  const sub = type.split("/")[1]?.split(/[;+]/)[0]?.toUpperCase() ?? "";
  const kind = type.startsWith("image/")
    ? `${sub} image`
    : type.startsWith("video/")
      ? `${sub} video`
      : type.startsWith("audio/")
        ? `${sub} audio`
        : type === "application/pdf"
          ? "PDF document"
          : type === "application/octet-stream"
            ? "File"
            : `${sub || "File"} file`;
  const kb = file.size / 1024;
  const size = kb < 1024 ? `${Math.max(1, Math.round(kb))} KB` : `${(kb / 1024).toFixed(1)} MB`;
  return `${kind} · ${size}`;
}
