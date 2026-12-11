"use client";

/**
 * File verification: for an ARCIVE file record, fetch the actual Walrus blob and recompute its
 * digest, read the Morse `RecipientFile` object and check that the stored blob id matches the
 * file index. Each check is attributed to its source — nothing in this file manufactures a Morse
 * result from the app index alone.
 *
 * Encrypted files: we verify the stored (ciphertext) digest only. Plaintext digests are kept
 * private — the receipt deliberately does not publish them.
 */

import { fetchBlobViaProxy } from "@/lib/storage/walrus";
import { sha256Hex } from "@/lib/storage/digest";
import type { ArciveFileRecord } from "@/lib/storage/types";
import { getSuiClient } from "@/lib/sui/client";
import {
  RpcRecipientFilesReader,
  toRecipientFileId,
  type RecipientFile,
} from "@arcadiasystems/morse-sdk";
import { getStorageProfile } from "@/lib/storage/profile";

import type { VerificationCheck, VerificationStatus } from "./sources";

export type FileVerification = {
  arciveFileId: string;
  morseFileId: string;
  walrusBlobId: string;
  storedBytes: number | null;
  storedDigestExpected: string | null;
  storedDigestObserved: string | null;
  recipients: string[];
  storageEndEpoch: number | null;
  storageExpiresAtMs: number | null;
  checks: VerificationCheck[];
};

export async function verifyArciveFile(record: ArciveFileRecord, signal?: AbortSignal): Promise<FileVerification> {
  const checks: VerificationCheck[] = [];
  const now = () => Date.now();
  const profile = getStorageProfile();
  const suiClient = getSuiClient();

  // 1) Network consistency — record tier must equal the active profile tier.
  const tierCheck: VerificationStatus =
    record.network === profile.tier ? "verified" : "metadata-mismatch";
  checks.push({
    id: "file.tier",
    label: "Storage network",
    status: tierCheck,
    source: "app-index",
    detail:
      record.network === profile.tier
        ? `Record tier ${record.network} matches the active profile.`
        : `Record tier ${record.network} does NOT match the active profile ${profile.tier}.`,
    value: record.network,
    checkedAt: now(),
  });

  // 2) Morse RecipientFile exists on Sui.
  let recipientFile: RecipientFile | null = null;
  try {
    const reader = RpcRecipientFilesReader.fromConfig(suiClient, { packageId: profile.morse.packageId });
    recipientFile = await reader.getRecipientFile(toRecipientFileId(record.morseFileId));
    checks.push({
      id: "morse.entry",
      label: "Morse entry exists on Sui",
      status: "verified",
      source: "morse",
      detail: `Resolved RecipientFile ${record.morseFileId}.`,
      value: record.morseFileId,
      checkedAt: now(),
    });
  } catch (err) {
    checks.push({
      id: "morse.entry",
      label: "Morse entry exists on Sui",
      status: "failed",
      source: "morse",
      detail: err instanceof Error ? err.message : "Could not read Morse entry.",
      value: record.morseFileId,
      checkedAt: now(),
    });
  }

  // 3) Walrus blob id in the Morse entry matches our record.
  const storageEndEpoch: number | null = record.storageEndEpoch;
  const storageExpiresAtMs: number | null = record.storageExpiresAtMs;
  if (recipientFile) {
    const onChainBlobId = recipientFile.blobId ?? null;
    if (onChainBlobId && onChainBlobId === record.walrusBlobId) {
      checks.push({
        id: "morse.blob-binding",
        label: "Walrus blob id binding",
        status: "verified",
        source: "morse",
        detail: `RecipientFile.blobId matches the file record (${record.walrusBlobId}).`,
        value: record.walrusBlobId,
        checkedAt: now(),
      });
    } else {
      checks.push({
        id: "morse.blob-binding",
        label: "Walrus blob id binding",
        status: "metadata-mismatch",
        source: "morse",
        detail: `On-chain blob id ${onChainBlobId ?? "(none)"} ≠ record ${record.walrusBlobId}.`,
        checkedAt: now(),
      });
    }
  }

  // 4) Storage expiry.
  if (storageExpiresAtMs !== null) {
    const expired = storageExpiresAtMs < Date.now();
    checks.push({
      id: "walrus.storage-expiry",
      label: "Walrus storage window",
      status: expired ? "storage-expired" : "verified",
      source: "sui-chain",
      detail: expired
        ? `Storage window ended on ${new Date(storageExpiresAtMs).toISOString()}.`
        : `Storage window ends ≈ ${new Date(storageExpiresAtMs).toISOString()}.`,
      value: storageEndEpoch !== null ? `epoch ${storageEndEpoch}` : undefined,
      checkedAt: now(),
    });
  }

  // 5) Walrus blob retrieval + stored digest compare.
  let storedBytes: number | null = null;
  let storedDigestObserved: string | null = null;
  try {
    const bytes = await fetchBlobViaProxy(record.walrusBlobId, signal);
    storedBytes = bytes.length;
    storedDigestObserved = await sha256Hex(bytes);
    checks.push({
      id: "walrus.blob-fetched",
      label: "Walrus blob retrieval",
      status: "verified",
      source: "walrus",
      detail: `Fetched ${bytes.length.toLocaleString()} bytes through the aggregator proxy.`,
      value: `${bytes.length} bytes`,
      checkedAt: now(),
    });

    if (record.storedDigest) {
      const match = record.storedDigest === storedDigestObserved;
      checks.push({
        id: "integrity.stored-digest",
        label: "Stored digest (SHA-256, hex)",
        status: match ? "verified" : "failed",
        source: "local-compute",
        detail: match
          ? "SHA-256 of the stored bytes equals the recorded value."
          : "SHA-256 of the stored bytes does NOT equal the recorded value.",
        value: storedDigestObserved,
        checkedAt: now(),
      });
    } else {
      checks.push({
        id: "integrity.stored-digest",
        label: "Stored digest (SHA-256, hex)",
        status: "not-checked",
        source: "app-index",
        detail: "The local index has no stored digest for this file (likely recovered from chain).",
        value: storedDigestObserved,
        checkedAt: now(),
      });
    }
  } catch (err) {
    const code = (err as { code?: string }).code;
    checks.push({
      id: "walrus.blob-fetched",
      label: "Walrus blob retrieval",
      status: code === "blob-missing" ? "blob-unavailable" : "network-error",
      source: "walrus",
      detail: err instanceof Error ? err.message : "Walrus retrieval failed.",
      checkedAt: now(),
    });
  }

  return {
    arciveFileId: record.id,
    morseFileId: record.morseFileId,
    walrusBlobId: record.walrusBlobId,
    storedBytes,
    storedDigestExpected: record.storedDigest,
    storedDigestObserved,
    recipients: recipientFile?.members ? [...recipientFile.members] : record.recipients,
    storageEndEpoch,
    storageExpiresAtMs,
    checks,
  };
}
