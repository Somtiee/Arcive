"use client";

/**
 * Shareable public receipts.
 *
 * A receipt is a snapshot written by whoever generated it, so the receipt page never trusts its
 * statuses: it re-runs the checks live from the public identifiers (see app/receipt). The payload
 * travels in the URL fragment, which browsers do not send to servers.
 *
 * It contains only public, on-chain identifiers and check results. Never keys, Seal session
 * material, plaintext digests, real file names or local metadata. Wallet addresses are included
 * only if the owner opts in (they remain discoverable from the transaction itself, and the page
 * says so).
 *
 * Decoding is a whitelist: unknown fields are dropped, every field is type-checked, and links are
 * rebuilt locally rather than taken from the payload.
 */

import { fromBase64, toBase64 } from "@mysten/bcs";

import type { NetworkTier } from "@/lib/config/networks";

import type { ProofReceipt } from "./receipt";
import type { VerificationCheck, VerificationSource, VerificationStatus } from "./sources";

export const SHARE_RECEIPT_VERSION = 2;
/** Fragments longer than this are refused before parsing. */
export const MAX_RECEIPT_PAYLOAD_CHARS = 24_000;

export type ReceiptPrivacy = {
  /** Publish the seller-chosen listing title. Real file names are never published. */
  publishTitle: boolean;
  /** Publish buyer, seller and recipient wallet addresses. */
  publishAddresses: boolean;
};

export const DEFAULT_RECEIPT_PRIVACY: ReceiptPrivacy = { publishTitle: false, publishAddresses: false };

type Hex = `0x${string}`;

export type PublicReceipt = {
  version: number;
  receiptId: string;
  generatedAt: number;
  title: string | null;
  network: NetworkTier;
  arc: {
    chainId: number;
    txHash: Hex;
    marketplace: Hex | null;
    purchaseId: string | null;
    listingId: string | null;
    priceWei: string | null;
    blockTimeMs: number | null;
    buyer: Hex | null;
    seller: Hex | null;
  } | null;
  storage: {
    morseFileId: string;
    walrusBlobId: string;
    encrypted: boolean;
    storedBytes: number | null;
    storedDigest: string | null;
    storageEndEpoch: number | null;
  } | null;
  access: {
    morseFileId: string;
    recipient: string | null;
    suiAuthorizationDigest: string | null;
  } | null;
  overall: VerificationStatus;
  checks: VerificationCheck[];
};

const ADDRESS_CHECKS = new Set(["arc.buyer", "arc.seller", "sui.membership"]);

function scrubCheck(check: VerificationCheck, publishAddresses: boolean): VerificationCheck {
  const base: VerificationCheck = {
    id: check.id,
    label: check.label,
    status: check.status,
    source: check.source,
    detail: check.detail,
    value: check.value,
    checkedAt: check.checkedAt,
  };
  if (!publishAddresses && ADDRESS_CHECKS.has(check.id)) {
    return { ...base, value: undefined, detail: "Compared against the recorded wallet address (withheld by the person who shared this receipt)." };
  }
  return base;
}

export function toPublicReceipt(receipt: ProofReceipt, privacy: ReceiptPrivacy, title: string | null): PublicReceipt {
  const { file, payment, access } = receipt;
  const addresses = privacy.publishAddresses;
  return {
    version: SHARE_RECEIPT_VERSION,
    receiptId: receipt.receiptId,
    generatedAt: receipt.generatedAt,
    title: privacy.publishTitle && title ? title.slice(0, 120) : null,
    network: receipt.network,
    arc: payment
      ? {
          chainId: payment.arcChainId,
          txHash: payment.arcTxHash,
          marketplace: payment.marketplace as Hex,
          purchaseId: payment.purchaseId?.toString() ?? null,
          listingId: payment.listingId?.toString() ?? null,
          priceWei: payment.priceWei?.toString() ?? null,
          blockTimeMs: payment.blockTimeMs,
          buyer: addresses ? (payment.buyer as Hex | null) : null,
          seller: addresses ? (payment.seller as Hex | null) : null,
        }
      : null,
    storage: file
      ? {
          morseFileId: file.morseFileId,
          walrusBlobId: file.walrusBlobId,
          encrypted: file.encrypted,
          storedBytes: file.storedBytes,
          storedDigest: file.storedDigestExpected ?? file.storedDigestObserved,
          storageEndEpoch: file.storageEndEpoch,
        }
      : null,
    access: access
      ? {
          morseFileId: access.morseFileId,
          recipient: addresses ? access.recipient : null,
          suiAuthorizationDigest: access.suiAuthorizationDigest,
        }
      : null,
    overall: receipt.overall,
    // The plaintext digest is never published, even though the owner's own panel may show it.
    checks: receipt.allChecks.filter((c) => c.id !== "integrity.content-digest").map((c) => scrubCheck(c, addresses)),
  };
}

export function encodePublicReceipt(r: PublicReceipt): string {
  const b64 = toBase64(new TextEncoder().encode(JSON.stringify(r)));
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// ---- strict decoding ---------------------------------------------------------------------------

const STATUSES: readonly VerificationStatus[] = [
  "verified",
  "pending",
  "not-checked",
  "failed",
  "blob-unavailable",
  "storage-expired",
  "metadata-mismatch",
  "rate-limited",
  "network-error",
];
const SOURCES: readonly VerificationSource[] = ["arc-chain", "sui-chain", "walrus", "morse", "local-compute", "app-index"];

class ReceiptFormatError extends Error {}

function obj(v: unknown, what: string): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new ReceiptFormatError(`Receipt ${what} is malformed.`);
  return v as Record<string, unknown>;
}
function str(v: unknown, max = 200, pattern?: RegExp): string {
  if (typeof v !== "string" || v.length > max || (pattern && !pattern.test(v))) throw new ReceiptFormatError("Receipt field is malformed.");
  return v;
}
function optStr(v: unknown, max = 200, pattern?: RegExp): string | null {
  return v === null || v === undefined ? null : str(v, max, pattern);
}
function num(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v)) throw new ReceiptFormatError("Receipt number is malformed.");
  return v;
}
function optNum(v: unknown): number | null {
  return v === null || v === undefined ? null : num(v);
}

const HEX32 = /^0x[0-9a-fA-F]{64}$/;
const HEX20 = /^0x[0-9a-fA-F]{40}$/;
const SUI_ID = /^0x[0-9a-fA-F]{1,64}$/;
const BLOB_ID = /^[A-Za-z0-9_-]{20,100}$/;
const DIGITS = /^\d{1,78}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const SUI_DIGEST = /^[1-9A-HJ-NP-Za-km-z]{32,64}$/;

function parseCheck(v: unknown): VerificationCheck {
  const c = obj(v, "check");
  const status = str(c.status, 40) as VerificationStatus;
  const source = str(c.source, 40) as VerificationSource;
  if (!STATUSES.includes(status) || !SOURCES.includes(source)) throw new ReceiptFormatError("Receipt check is malformed.");
  return {
    id: str(c.id, 60, /^[a-z0-9.-]+$/),
    label: str(c.label, 120),
    status,
    source,
    detail: str(c.detail, 400),
    value: optStr(c.value, 200) ?? undefined,
    checkedAt: num(c.checkedAt),
  };
}

export function decodePublicReceipt(encoded: string): PublicReceipt {
  if (encoded.length > MAX_RECEIPT_PAYLOAD_CHARS) throw new ReceiptFormatError("Receipt is too large.");
  let raw: unknown;
  try {
    const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
    raw = JSON.parse(new TextDecoder().decode(fromBase64(b64 + "=".repeat((4 - (b64.length % 4)) % 4))));
  } catch {
    throw new ReceiptFormatError("Receipt could not be decoded.");
  }
  const r = obj(raw, "body");
  if (r.version !== SHARE_RECEIPT_VERSION) throw new ReceiptFormatError(`Unsupported receipt version ${String(r.version)}.`);
  const network = str(r.network, 10);
  if (network !== "mainnet" && network !== "testnet") throw new ReceiptFormatError("Receipt network is malformed.");
  const overall = str(r.overall, 40) as VerificationStatus;
  if (!STATUSES.includes(overall)) throw new ReceiptFormatError("Receipt status is malformed.");
  if (!Array.isArray(r.checks) || r.checks.length > 40) throw new ReceiptFormatError("Receipt checks are malformed.");

  const arc = r.arc === null || r.arc === undefined ? null : obj(r.arc, "payment");
  const storage = r.storage === null || r.storage === undefined ? null : obj(r.storage, "storage");
  const access = r.access === null || r.access === undefined ? null : obj(r.access, "access");

  return {
    version: SHARE_RECEIPT_VERSION,
    receiptId: str(r.receiptId, 100, /^[A-Za-z0-9-]+$/),
    generatedAt: num(r.generatedAt),
    title: optStr(r.title, 120),
    network,
    arc: arc
      ? {
          chainId: num(arc.chainId),
          txHash: str(arc.txHash, 66, HEX32) as Hex,
          marketplace: optStr(arc.marketplace, 42, HEX20) as Hex | null,
          purchaseId: optStr(arc.purchaseId, 78, DIGITS),
          listingId: optStr(arc.listingId, 78, DIGITS),
          priceWei: optStr(arc.priceWei, 78, DIGITS),
          blockTimeMs: optNum(arc.blockTimeMs),
          buyer: optStr(arc.buyer, 42, HEX20) as Hex | null,
          seller: optStr(arc.seller, 42, HEX20) as Hex | null,
        }
      : null,
    storage: storage
      ? {
          morseFileId: str(storage.morseFileId, 66, SUI_ID),
          walrusBlobId: str(storage.walrusBlobId, 100, BLOB_ID),
          encrypted: storage.encrypted === true,
          storedBytes: optNum(storage.storedBytes),
          storedDigest: optStr(storage.storedDigest, 64, SHA256),
          storageEndEpoch: optNum(storage.storageEndEpoch),
        }
      : null,
    access: access
      ? {
          morseFileId: str(access.morseFileId, 66, SUI_ID),
          recipient: optStr(access.recipient, 66, SUI_ID),
          suiAuthorizationDigest: optStr(access.suiAuthorizationDigest, 64, SUI_DIGEST),
        }
      : null,
    overall,
    checks: r.checks.map(parseCheck),
  };
}

export function buildReceiptShareUrl(origin: string, payload: string): string {
  // Fragment, not query: the payload never reaches a server log.
  return `${origin.replace(/\/$/, "")}/receipt#${payload}`;
}
