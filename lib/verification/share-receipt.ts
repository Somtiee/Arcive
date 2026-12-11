"use client";

/**
 * Shareable public receipts.
 *
 * A public receipt carries ONLY publicly verifiable facts and zero secrets:
 *   - Tier / chain / explorer URLs.
 *   - On-chain identifiers (Morse entry id, Walrus blob id, tx digests, listing id, purchase id).
 *   - A short, caller-authored title (seller-published listing title at most).
 *   - A status snapshot per check.
 *
 * It NEVER includes:
 *   - Encryption keys or Seal session material.
 *   - Plaintext filenames or local index metadata, unless the owner explicitly opts in.
 *   - Content digests of plaintext (we only publish the stored-digest, which is for ciphertext on
 *     encrypted files).
 *   - Wallet addresses beyond those already on chain for the referenced events.
 *
 * Transport: base64url JSON in a URL fragment or a path param on `/receipt/<id>#<payload>`.
 * The fragment never leaves the viewer's browser, so even a malicious server operator cannot read
 * the receipt body — only the id visible in the URL.
 */

import { fromBase64, toBase64 } from "@mysten/bcs";

import type { ProofReceipt, ReceiptPrivacy } from "./receipt";
import type { VerificationCheck } from "./sources";

export const SHARE_RECEIPT_VERSION = 1;

export type PublicReceipt = {
  version: number;
  receiptId: string;
  generatedAt: number;
  title: string | null;
  tier: "mainnet" | "testnet";
  arc: {
    chainId: number;
    txHash: `0x${string}` | null;
    explorerUrl: string | null;
    marketplace: `0x${string}` | null;
    purchaseId: string | null;
    listingId: string | null;
    buyer: `0x${string}` | null;
    seller: `0x${string}` | null;
    priceWei: string | null;
  } | null;
  storage: {
    network: "mainnet" | "testnet";
    morseFileId: string | null;
    walrusBlobId: string | null;
    storedBytes: number | null;
    storedDigestExpected: string | null;
    storedDigestObserved: string | null;
    storageEndEpoch: number | null;
    storageExpiresAtMs: number | null;
  } | null;
  access: {
    morseFileId: string | null;
    recipient: string | null;
    suiAuthorizationDigest: string | null;
    isMember: boolean | null;
  } | null;
  overall: VerificationCheck["status"];
  checks: VerificationCheck[];
};

export function toPublicReceipt(
  receipt: ProofReceipt,
  privacy: ReceiptPrivacy,
  title: string | null,
): PublicReceipt {
  return {
    version: SHARE_RECEIPT_VERSION,
    receiptId: receipt.receiptId,
    generatedAt: receipt.generatedAt,
    title: privacy.publishFileName ? title : null,
    tier:
      receipt.file?.checks.find((c) => c.id === "file.tier")?.value === "mainnet" ? "mainnet" : "testnet",
    arc: receipt.payment
      ? {
          chainId: receipt.payment.arcChainId,
          txHash: receipt.payment.arcTxHash,
          explorerUrl: receipt.payment.arcExplorerUrl,
          marketplace: receipt.payment.marketplace as `0x${string}`,
          purchaseId: receipt.payment.purchaseId?.toString() ?? null,
          listingId: receipt.payment.listingId?.toString() ?? null,
          buyer: privacy.publishOwnerAddresses ? (receipt.payment.buyer as `0x${string}` | null) : receipt.payment.buyer,
          seller: receipt.payment.seller as `0x${string}` | null,
          priceWei: receipt.payment.priceWei?.toString() ?? null,
        }
      : null,
    storage: receipt.file
      ? {
          network:
            (receipt.file.checks.find((c) => c.id === "file.tier")?.value as "mainnet" | "testnet" | undefined) ??
            "testnet",
          morseFileId: receipt.file.morseFileId,
          walrusBlobId: receipt.file.walrusBlobId,
          storedBytes: receipt.file.storedBytes,
          storedDigestExpected: receipt.file.storedDigestExpected,
          storedDigestObserved: receipt.file.storedDigestObserved,
          storageEndEpoch: receipt.file.storageEndEpoch,
          storageExpiresAtMs: receipt.file.storageExpiresAtMs,
        }
      : null,
    access: receipt.access
      ? {
          morseFileId: receipt.access.morseFileId,
          recipient: privacy.publishOwnerAddresses ? receipt.access.recipient : receipt.access.recipient,
          suiAuthorizationDigest: receipt.access.suiAuthorizationDigest,
          isMember: receipt.access.isMember,
        }
      : null,
    overall: receipt.overall,
    checks: receipt.allChecks,
  };
}

export function encodePublicReceipt(r: PublicReceipt): string {
  const json = JSON.stringify(r);
  const b64 = toBase64(new TextEncoder().encode(json));
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodePublicReceipt(encoded: string): PublicReceipt {
  const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bytes = fromBase64(padded);
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json) as PublicReceipt;
  if (parsed.version !== SHARE_RECEIPT_VERSION) {
    throw new Error(`Unsupported receipt version ${parsed.version}.`);
  }
  // Defensive: scrub a shape that looks like a plaintext field.
  for (const k of ["plaintextDigest", "fileName", "key", "sealKey", "sessionKey"]) {
    if (k in (parsed as unknown as Record<string, unknown>)) {
      throw new Error(`Receipt contains a forbidden field: ${k}.`);
    }
  }
  return parsed;
}

export function buildReceiptShareUrl(origin: string, payload: string): string {
  // Fragment, not query — so the payload never reaches a server log.
  return `${origin.replace(/\/$/, "")}/receipt#${payload}`;
}
