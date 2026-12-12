"use client";

/**
 * File verification. Each check names its source:
 *   - Morse SDK: the RecipientFile exists on Sui and records this file's Walrus blob id.
 *   - Sui chain: the Walrus Blob object's storage window (end epoch), read live.
 *   - Walrus: the aggregator serves bytes for the blob.
 *   - Local compute: SHA-256 of those bytes equals the stored digest recorded at upload.
 *
 * For an encrypted file the stored digest is the digest of the Seal ciphertext, not of the
 * plaintext. The plaintext digest can only be checked by decrypting, which `runDecryptTest` does
 * with the viewer's own Seal session; it never leaves the browser.
 */

import type { SessionKey } from "@mysten/seal";
import type { SuiGrpcClient } from "@mysten/sui/grpc";

import { sha256Hex } from "@/lib/storage/digest";
import { MorseStorageAdapter, type BlobFetcher } from "@/lib/storage/morse-adapter";
import { getStorageProfile, type StorageProfile } from "@/lib/storage/profile";
import type { ArciveFileRecord } from "@/lib/storage/types";
import { fetchBlobViaProxy } from "@/lib/storage/walrus";
import { getSuiClient } from "@/lib/sui/client";

import type { VerificationCheck } from "./sources";

export type FileVerification = {
  arciveFileId: string;
  network: StorageProfile["tier"];
  morseFileId: string;
  walrusBlobId: string;
  encrypted: boolean;
  storedBytes: number | null;
  storedDigestExpected: string | null;
  storedDigestObserved: string | null;
  recipients: string[];
  storageEndEpoch: number | null;
  storageExpiresAtMs: number | null;
  checks: VerificationCheck[];
};

function refuseWrites(): never {
  throw new Error("The verification adapter is read-only.");
}

/** A Morse adapter that can only read: it has no wallet, no Walrus signer and no Seal client. */
export function readOnlyAdapter(
  profile: StorageProfile = getStorageProfile(),
  suiClient: SuiGrpcClient = getSuiClient(),
  fetchBlob: BlobFetcher = fetchBlobViaProxy,
) {
  return new MorseStorageAdapter({
    profile,
    suiClient,
    seal: null,
    fetchBlob,
    createWallet: refuseWrites,
    getWalrusSigner: refuseWrites,
  });
}

/** The identifiers verification needs; a full ArciveFileRecord satisfies it. */
export type FileIdentifiers = Pick<ArciveFileRecord, "id" | "network" | "morseFileId" | "walrusBlobId" | "storedDigest" | "encryption"> & {
  recipients?: string[];
};

export async function verifyArciveFile(
  record: FileIdentifiers,
  deps: { adapter?: MorseStorageAdapter; fetchBlob?: BlobFetcher; signal?: AbortSignal } = {},
): Promise<FileVerification> {
  const adapter = deps.adapter ?? readOnlyAdapter();
  const fetchBlob = deps.fetchBlob ?? fetchBlobViaProxy;
  const profile = adapter.profile;
  const checks: VerificationCheck[] = [];
  const add = (check: Omit<VerificationCheck, "checkedAt">) => checks.push({ ...check, checkedAt: Date.now() });

  const result: FileVerification = {
    arciveFileId: record.id,
    network: record.network,
    morseFileId: record.morseFileId,
    walrusBlobId: record.walrusBlobId,
    encrypted: record.encryption === "seal",
    storedBytes: null,
    storedDigestExpected: record.storedDigest,
    storedDigestObserved: null,
    recipients: record.recipients ?? [],
    storageEndEpoch: null,
    storageExpiresAtMs: null,
    checks,
  };

  if (record.network !== profile.tier) {
    add({
      id: "file.tier",
      label: "Storage network",
      status: "metadata-mismatch",
      source: "app-index",
      detail: `This record is from Sui ${record.network}, but ARCIVE is running on Sui ${profile.tier}. Nothing else was checked.`,
      value: record.network,
    });
    return result;
  }

  let blobObjectId: string | null = null;
  try {
    const file = await adapter.getFile(record.morseFileId);
    blobObjectId = file.blobObjectId;
    result.recipients = file.members.filter((member) => member !== file.owner);
    add({
      id: "morse.entry",
      label: "Morse entry on Sui",
      status: "verified",
      source: "morse",
      detail: "The Morse RecipientFile object exists on Sui.",
      value: record.morseFileId,
    });
    const bound = file.blobId === record.walrusBlobId;
    add({
      id: "morse.blob-binding",
      label: "Walrus blob recorded by Morse",
      status: bound ? "verified" : "metadata-mismatch",
      source: "morse",
      detail: bound ? "The RecipientFile records this file's Walrus blob id." : `The RecipientFile records blob ${file.blobId}, not ${record.walrusBlobId}.`,
      value: file.blobId,
    });
  } catch (err) {
    add({
      id: "morse.entry",
      label: "Morse entry on Sui",
      status: (err as { code?: string }).code === "network" ? "network-error" : "failed",
      source: "morse",
      detail: err instanceof Error ? err.message : "Could not read the Morse entry.",
      value: record.morseFileId,
    });
  }

  if (blobObjectId) {
    try {
      const storage = await adapter.readBlobStorage(blobObjectId);
      if (storage) {
        result.storageEndEpoch = storage.endEpoch;
        result.storageExpiresAtMs = storage.expiresAtMs;
        const expired = storage.endEpoch <= storage.currentEpoch;
        add({
          id: "walrus.storage-window",
          label: "Walrus storage window",
          status: expired ? "storage-expired" : "verified",
          source: "sui-chain",
          detail: expired
            ? `Storage ended at epoch ${storage.endEpoch}; the current epoch is ${storage.currentEpoch}.`
            : `Paid through epoch ${storage.endEpoch} (current ${storage.currentEpoch})${storage.expiresAtMs ? `, about ${new Date(storage.expiresAtMs).toLocaleDateString()}` : ""}. Dates are estimates from the epoch length.`,
          value: `epoch ${storage.endEpoch}`,
        });
      } else {
        add({
          id: "walrus.storage-window",
          label: "Walrus storage window",
          status: "storage-expired",
          source: "sui-chain",
          detail: "The Walrus Blob object no longer exists on Sui (deleted or expired).",
          value: blobObjectId,
        });
      }
    } catch (err) {
      add({
        id: "walrus.storage-window",
        label: "Walrus storage window",
        status: "network-error",
        source: "sui-chain",
        detail: err instanceof Error ? err.message : "Could not read the Walrus Blob object.",
      });
    }
  }

  try {
    const bytes = await fetchBlob(record.walrusBlobId, deps.signal);
    result.storedBytes = bytes.byteLength;
    result.storedDigestObserved = await sha256Hex(bytes);
    add({
      id: "walrus.blob-fetched",
      label: "Walrus retrieval",
      status: "verified",
      source: "walrus",
      detail: `An aggregator served ${bytes.byteLength.toLocaleString()} bytes for this blob.`,
      value: `${bytes.byteLength} bytes`,
    });
    const label = record.encryption === "seal" ? "Stored digest (SHA-256 of the Seal ciphertext)" : "Stored digest (SHA-256 of the file)";
    if (!record.storedDigest) {
      add({
        id: "integrity.stored-digest",
        label,
        status: "not-checked",
        source: "app-index",
        detail: "This browser has no digest recorded at upload (the record was recovered from chain), so there is nothing to compare against.",
        value: result.storedDigestObserved,
      });
    } else {
      const match = record.storedDigest === result.storedDigestObserved;
      add({
        id: "integrity.stored-digest",
        label,
        status: match ? "verified" : "failed",
        source: "local-compute",
        detail: match ? "The retrieved bytes hash to the digest recorded at upload." : "The retrieved bytes do NOT hash to the digest recorded at upload.",
        value: result.storedDigestObserved,
      });
    }
  } catch (err) {
    const code = (err as { code?: string }).code;
    add({
      id: "walrus.blob-fetched",
      label: "Walrus retrieval",
      status: code === "blob-missing" ? "blob-unavailable" : "network-error",
      source: "walrus",
      detail: err instanceof Error ? err.message : "Walrus retrieval failed.",
    });
  }

  if (record.encryption === "seal") {
    add({
      id: "seal.decrypt-test",
      label: "Decryption tested",
      status: "not-checked",
      source: "app-index",
      detail: "Not run. Only an actual decryption with your Seal session proves the key servers release the key to you.",
    });
  }
  return result;
}

/**
 * Downloads, verifies and decrypts the file with the viewer's Seal session, then discards the
 * plaintext. Proves that Seal released a key to this wallet and that the plaintext matches the
 * digest sealed inside the envelope (and the recorded digest when this browser has one).
 */
export async function runDecryptTest(
  adapter: MorseStorageAdapter,
  record: Pick<ArciveFileRecord, "morseFileId" | "walrusBlobId" | "storedDigest" | "contentDigest">,
  sessionKey: SessionKey,
): Promise<VerificationCheck[]> {
  const now = Date.now();
  try {
    const file = await adapter.retrieve(record.morseFileId, {
      expected: { blobId: record.walrusBlobId, storedDigest: record.storedDigest, contentDigest: record.contentDigest },
      sessionKey,
    });
    const digest = await sha256Hex(file.bytes);
    return [
      {
        id: "seal.decrypt-test",
        label: "Decryption tested",
        status: "verified",
        source: "local-compute",
        detail: "Seal key servers released a key to your session and the file decrypted in this browser. The plaintext was discarded.",
        checkedAt: now,
      },
      {
        id: "integrity.content-digest",
        label: "Plaintext digest (SHA-256)",
        status: "verified",
        source: "local-compute",
        detail: record.contentDigest
          ? "The decrypted file hashes to the digest recorded at upload and sealed inside the encrypted envelope."
          : "The decrypted file hashes to the digest sealed inside the encrypted envelope.",
        value: digest,
        checkedAt: now,
      },
    ];
  } catch (err) {
    const code = (err as { code?: string }).code;
    return [
      {
        id: "seal.decrypt-test",
        label: "Decryption tested",
        status: code === "integrity" ? "failed" : code === "network" ? "network-error" : code === "storage-expired" ? "storage-expired" : code === "blob-missing" ? "blob-unavailable" : "failed",
        source: "local-compute",
        detail: err instanceof Error ? err.message : "Decryption failed.",
        checkedAt: now,
      },
    ];
  }
}
