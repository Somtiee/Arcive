"use client";

/**
 * Sui / Seal authorization verification.
 *
 * What we can verify independently:
 *   1. A Sui transaction digest exists and succeeded (via gRPC).
 *   2. A specific Sui address is in the `RecipientFile`'s on-chain member list (via Morse).
 *
 * What we CANNOT verify without live keys:
 *   3. That Seal key servers will actually release the decryption key to that address — the only
 *      honest way to establish this is to perform an actual decrypt. We explicitly surface that
 *      limit with status "pending" on the "decryption tested" check unless the UI reports it.
 */

import { toRecipientFileId, RpcRecipientFilesReader } from "@arcadiasystems/morse-sdk";
import { getSuiClient } from "@/lib/sui/client";
import { getStorageProfile } from "@/lib/storage/profile";

import type { VerificationCheck } from "./sources";

export type SuiAuthorizationVerification = {
  morseFileId: string;
  recipient: string;
  suiAuthorizationDigest: string | null;
  isMember: boolean | null;
  checks: VerificationCheck[];
};

export async function verifySuiAuthorization(args: {
  morseFileId: string;
  recipient: string;
  suiAuthorizationDigest: string | null;
  decryptionTested?: boolean;
}): Promise<SuiAuthorizationVerification> {
  const profile = getStorageProfile();
  const suiClient = getSuiClient();
  const checks: VerificationCheck[] = [];
  const now = () => Date.now();

  let isMember: boolean | null = null;

  // 1) On-chain membership check.
  try {
    const reader = RpcRecipientFilesReader.fromConfig(suiClient, { packageId: profile.morse.packageId });
    const file = await reader.getRecipientFile(toRecipientFileId(args.morseFileId));
    const members = (file.members ?? []).map((m) => m.toLowerCase());
    isMember = members.includes(args.recipient.toLowerCase());
    checks.push({
      id: "sui.membership",
      label: "Recipient is in RecipientFile",
      status: isMember ? "verified" : "failed",
      source: "morse",
      detail: isMember
        ? "The given Sui address is in the Morse RecipientFile's member list."
        : "The given Sui address is NOT in the RecipientFile member list; Seal will refuse.",
      value: args.recipient,
      checkedAt: now(),
    });
  } catch (err) {
    checks.push({
      id: "sui.membership",
      label: "Recipient is in RecipientFile",
      status: "network-error",
      source: "morse",
      detail: err instanceof Error ? err.message : "Could not read RecipientFile.",
      value: args.recipient,
      checkedAt: now(),
    });
  }

  // 2) Optional Sui tx digest check.
  if (args.suiAuthorizationDigest) {
    try {
      const tx = await suiClient.core.getTransaction({ digest: args.suiAuthorizationDigest });
      const ok = tx.$kind === "Transaction";
      checks.push({
        id: "sui.tx",
        label: "Authorization transaction confirmed",
        status: ok ? "verified" : "failed",
        source: "sui-chain",
        detail: ok
          ? `Sui transaction ${args.suiAuthorizationDigest.slice(0, 10)}… executed successfully.`
          : `Sui transaction ${args.suiAuthorizationDigest.slice(0, 10)}… did NOT succeed.`,
        value: args.suiAuthorizationDigest,
        checkedAt: now(),
      });
    } catch (err) {
      checks.push({
        id: "sui.tx",
        label: "Authorization transaction confirmed",
        status: "network-error",
        source: "sui-chain",
        detail: err instanceof Error ? err.message : "Sui transaction fetch failed.",
        value: args.suiAuthorizationDigest,
        checkedAt: now(),
      });
    }
  } else {
    checks.push({
      id: "sui.tx",
      label: "Authorization transaction confirmed",
      status: "not-checked",
      source: "app-index",
      detail: "No Sui transaction digest recorded for this authorization.",
      checkedAt: now(),
    });
  }

  // 3) Decryption actually tested. Honest default: pending until a real decrypt runs.
  checks.push({
    id: "seal.decrypt-test",
    label: "Decryption actually tested",
    status: args.decryptionTested ? "verified" : "pending",
    source: args.decryptionTested ? "local-compute" : "app-index",
    detail: args.decryptionTested
      ? "A successful end-to-end decrypt was recorded by the buyer's client."
      : "Seal key release is not independently proved by a transaction; a successful decrypt attempt is the authoritative test.",
    checkedAt: now(),
  });

  return {
    morseFileId: args.morseFileId,
    recipient: args.recipient,
    suiAuthorizationDigest: args.suiAuthorizationDigest,
    isMember,
    checks,
  };
}
