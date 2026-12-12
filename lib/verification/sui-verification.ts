"use client";

/**
 * Sui / Seal authorization verification.
 *
 * Independently checkable:
 *   1. The Sui address is in the Morse RecipientFile's on-chain member list. Seal key servers
 *      check this same list before releasing a key.
 *   2. A recorded authorization transaction digest exists and executed successfully.
 *
 * Not provable from chain state alone: that Seal will actually release a key to that address.
 * Only a real decryption shows that (see runDecryptTest), so the check stays "not checked" here.
 */

import { normalizeSuiAddress } from "@mysten/sui/utils";

import type { MorseStorageAdapter } from "@/lib/storage/morse-adapter";
import { getSuiClient } from "@/lib/sui/client";

import { readOnlyAdapter } from "./file-verification";
import type { VerificationCheck } from "./sources";

export type SuiAuthorizationVerification = {
  morseFileId: string;
  recipient: string | null;
  suiAuthorizationDigest: string | null;
  isMember: boolean | null;
  checks: VerificationCheck[];
};

export async function verifySuiAuthorization(args: {
  morseFileId: string;
  /** Null when the address was withheld: only the transaction digest is checked. */
  recipient: string | null;
  suiAuthorizationDigest: string | null;
  adapter?: MorseStorageAdapter;
  getTransaction?: (digest: string) => Promise<{ $kind: string }>;
}): Promise<SuiAuthorizationVerification> {
  const adapter = args.adapter ?? readOnlyAdapter();
  const getTransaction = args.getTransaction ?? ((digest: string) => getSuiClient().core.getTransaction({ digest }));
  const checks: VerificationCheck[] = [];
  const add = (check: Omit<VerificationCheck, "checkedAt">) => checks.push({ ...check, checkedAt: Date.now() });
  let isMember: boolean | null = null;

  if (args.recipient) try {
    const file = await adapter.getFile(args.morseFileId);
    const target = normalizeSuiAddress(args.recipient);
    isMember = file.members.some((member) => normalizeSuiAddress(member) === target);
    add({
      id: "sui.membership",
      label: "Recipient in the Morse file",
      status: isMember ? "verified" : "failed",
      source: "morse",
      detail: isMember
        ? "This Sui address is in the file's on-chain recipient list, which Seal key servers check."
        : "This Sui address is NOT in the file's recipient list. Seal will refuse it new keys.",
      value: args.recipient,
    });
  } catch (err) {
    add({
      id: "sui.membership",
      label: "Recipient in the Morse file",
      status: "network-error",
      source: "morse",
      detail: err instanceof Error ? err.message : "Could not read the Morse file.",
      value: args.recipient,
    });
  }

  if (args.suiAuthorizationDigest) {
    try {
      const tx = await getTransaction(args.suiAuthorizationDigest);
      const ok = tx.$kind === "Transaction";
      add({
        id: "sui.tx",
        label: "Authorization transaction",
        status: ok ? "verified" : "failed",
        source: "sui-chain",
        detail: ok ? "The recorded Sui transaction executed successfully." : "The recorded Sui transaction failed on chain.",
        value: args.suiAuthorizationDigest,
      });
    } catch (err) {
      add({
        id: "sui.tx",
        label: "Authorization transaction",
        status: "network-error",
        source: "sui-chain",
        detail: err instanceof Error ? err.message : "Could not fetch the Sui transaction.",
        value: args.suiAuthorizationDigest,
      });
    }
  }

  return { morseFileId: args.morseFileId, recipient: args.recipient, suiAuthorizationDigest: args.suiAuthorizationDigest, isMember, checks };
}
