"use client";

/**
 * Cross-chain access checks. An Arc payment never grants access by itself; these read Sui to see
 * whether the Morse RecipientFile bought through a listing actually lists the buyer's Sui address.
 */

import { normalizeSuiAddress } from "@mysten/sui/utils";
import type { Hex } from "viem";

import { morseEntryCommitment } from "@/lib/arc/marketplace";
import type { MorseStorageAdapter } from "@/lib/storage/morse-adapter";
import { discoverSharedFiles } from "@/lib/storage/recovery";

/** Whether a Morse file id is the one a listing committed to on Arc. */
export function matchesListingCommitment(morseFileId: string, morseEntry: Hex): boolean {
  return morseEntryCommitment(morseFileId).toLowerCase() === morseEntry.toLowerCase();
}

/** Reads the live RecipientFile and reports whether `suiAddress` is a member. */
export async function isRecipientOnChain(adapter: MorseStorageAdapter, morseFileId: string, suiAddress: string): Promise<boolean> {
  const file = await adapter.getFile(morseFileId);
  const target = normalizeSuiAddress(suiAddress);
  return file.members.some((member) => normalizeSuiAddress(member) === target);
}

/**
 * Finds the file a purchase paid for among files shared with the buyer, matched by the listing's
 * on-chain commitment, and confirms membership on chain. Returns null while access is not granted.
 */
export async function findPurchasedFileAccess(
  adapter: MorseStorageAdapter,
  args: { morseEntry: Hex; buyerSui: string; knownMorseFileId?: string | null },
): Promise<{ morseFileId: string } | null> {
  if (args.knownMorseFileId && matchesListingCommitment(args.knownMorseFileId, args.morseEntry)) {
    return (await isRecipientOnChain(adapter, args.knownMorseFileId, args.buyerSui)) ? { morseFileId: args.knownMorseFileId } : null;
  }
  const shared = await discoverSharedFiles(adapter, normalizeSuiAddress(args.buyerSui));
  const match = shared.find((entry) => matchesListingCommitment(entry.morseFileId, args.morseEntry));
  return match ? { morseFileId: match.morseFileId } : null;
}
