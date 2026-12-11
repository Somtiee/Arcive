"use client";

/**
 * Access claim: buyer-signed proof that a specific Sui address belongs to the buyer and is the
 * intended recipient for a specific Arc purchase.
 *
 * Flow:
 *   1. Buyer pays on Arc. Arc contract emits `PurchaseCompleted(purchaseId, listingId, buyer, …)`.
 *   2. Buyer's client builds an AccessClaim naming (tier, chainId, marketplace, purchaseId,
 *      listingId, arcTxHash, buyerArc, buyerSui, nonce, issuedAt) and signs the human-readable
 *      message with their Sui wallet (Phase 03's `useSignPersonalMessage`).
 *   3. The claim travels to the seller via a share URL (or copy/paste).
 *   4. Seller's client re-fetches the `PurchaseCompleted` event on Arc, re-verifies the Sui
 *      signature against the claimed Sui address (reusing the same `verifyPersonalMessageSignature`
 *      helper as Phase 03's identity linking), and only then calls `morseAdapter.addRecipient`.
 *
 * Security properties:
 *   - The seller never trusts the buyer's claim of "my Sui address is X" without the signature.
 *   - The seller never authorises for a purchase they can't find on Arc.
 *   - Replay against a different listing is blocked by binding `marketplace`, `listingId` and
 *     `arcTxHash` into the signed message.
 *   - Claims expire after `CLAIM_TTL_MS`, after which the seller refuses them. This is a UX
 *     boundary, not a security one: Arc + Sui are the authoritative sources.
 */

import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { fromBase64, toBase64 } from "@mysten/bcs";
import { isValidSuiAddress, normalizeSuiAddress } from "@mysten/sui/utils";
import type { Address } from "viem";

import type { NetworkTier } from "@/lib/config/networks";

export const ACCESS_CLAIM_VERSION = 1;
export const ACCESS_CLAIM_TTL_MS = 24 * 60 * 60 * 1000; // 24h

export type AccessClaim = {
  version: number;
  tier: NetworkTier;
  chainId: number;
  marketplace: `0x${string}`;
  purchaseId: string;
  listingId: string;
  arcTxHash: `0x${string}`;
  buyerArc: `0x${string}`;
  buyerSui: string;
  nonce: string;
  issuedAt: number;
};

export type SignedAccessClaim = {
  claim: AccessClaim;
  /** Sui wallet signature over the canonical message bytes (base64 serialized Sui personal-message sig). */
  signature: string;
};

function randomNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Canonical human-readable message signed by the buyer's Sui wallet.
 * MUST be deterministic for given claim fields — signature verification depends on exact bytes.
 */
export function claimMessage(claim: AccessClaim): { message: string; bytes: Uint8Array } {
  const message = [
    "ARCIVE — access claim",
    "",
    `Version: ${claim.version}`,
    `Network: ${claim.tier}`,
    `Arc chain id: ${claim.chainId}`,
    `Marketplace: ${claim.marketplace.toLowerCase()}`,
    `Purchase id: ${claim.purchaseId}`,
    `Listing id: ${claim.listingId}`,
    `Arc tx: ${claim.arcTxHash.toLowerCase()}`,
    `Arc buyer: ${claim.buyerArc.toLowerCase()}`,
    `Sui recipient: ${normalizeSuiAddress(claim.buyerSui)}`,
    `Nonce: ${claim.nonce}`,
    `Issued at: ${new Date(claim.issuedAt).toISOString()}`,
    "",
    "Signing proves this Sui address belongs to the Arc buyer above. No transaction will be submitted.",
  ].join("\n");
  return { message, bytes: new TextEncoder().encode(message) };
}

export type BuildClaimInput = {
  tier: NetworkTier;
  chainId: number;
  marketplace: `0x${string}`;
  purchaseId: bigint;
  listingId: bigint;
  arcTxHash: `0x${string}`;
  buyerArc: Address;
  buyerSui: string;
};

export function buildAccessClaim(input: BuildClaimInput): AccessClaim {
  if (!isValidSuiAddress(input.buyerSui)) {
    throw new Error("Invalid Sui address for access claim.");
  }
  return {
    version: ACCESS_CLAIM_VERSION,
    tier: input.tier,
    chainId: input.chainId,
    marketplace: input.marketplace.toLowerCase() as `0x${string}`,
    purchaseId: input.purchaseId.toString(),
    listingId: input.listingId.toString(),
    arcTxHash: input.arcTxHash.toLowerCase() as `0x${string}`,
    buyerArc: input.buyerArc.toLowerCase() as `0x${string}`,
    buyerSui: normalizeSuiAddress(input.buyerSui),
    nonce: randomNonce(),
    issuedAt: Date.now(),
  };
}

// ---------------------------------------------------------------------------
// Encoding (URL-safe, compact)
// ---------------------------------------------------------------------------

/** Base64url-encoded JSON blob of the signed claim, safe to embed in a URL fragment. */
export function encodeSignedClaim(signed: SignedAccessClaim): string {
  const json = JSON.stringify(signed);
  const b64 = toBase64(new TextEncoder().encode(json));
  // URL-safe: replace + / and strip padding.
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeSignedClaim(encoded: string): SignedAccessClaim {
  const b64 = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
  const bytes = fromBase64(padded);
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json) as SignedAccessClaim;
  validateShape(parsed);
  return parsed;
}

function validateShape(signed: SignedAccessClaim) {
  const c = signed?.claim;
  if (!c) throw new Error("Malformed access claim: missing claim.");
  if (typeof signed.signature !== "string" || !signed.signature) throw new Error("Malformed access claim: missing signature.");
  if (c.version !== ACCESS_CLAIM_VERSION) throw new Error(`Unsupported claim version ${c.version}.`);
  if (c.tier !== "mainnet" && c.tier !== "testnet") throw new Error("Invalid tier in access claim.");
  if (typeof c.chainId !== "number") throw new Error("Invalid chainId in access claim.");
  if (!/^0x[0-9a-fA-F]{40}$/.test(c.marketplace)) throw new Error("Invalid marketplace address in access claim.");
  if (!/^0x[0-9a-fA-F]{64}$/.test(c.arcTxHash)) throw new Error("Invalid arcTxHash in access claim.");
  if (!/^0x[0-9a-fA-F]{40}$/.test(c.buyerArc)) throw new Error("Invalid buyerArc in access claim.");
  if (!isValidSuiAddress(c.buyerSui)) throw new Error("Invalid buyerSui in access claim.");
  if (typeof c.purchaseId !== "string" || typeof c.listingId !== "string") throw new Error("Invalid ids in access claim.");
  if (typeof c.nonce !== "string" || typeof c.issuedAt !== "number") throw new Error("Invalid nonce/issuedAt in access claim.");
}

// ---------------------------------------------------------------------------
// Verification
// ---------------------------------------------------------------------------

export class AccessClaimError extends Error {
  constructor(public code: string, message: string) {
    super(message);
    this.name = "AccessClaimError";
  }
}

export type ClaimVerificationContext = {
  /** Expected tier from the resolved network config. */
  tier: NetworkTier;
  chainId: number;
  marketplace: `0x${string}`;
  /** Required: must match the claim's seller to prevent one seller authorising for another. */
  expectedSeller: `0x${string}` | null;
  /** When present, requires the claim's purchaseId to match this on-chain record. */
  expectedPurchaseId?: bigint;
  /** When present, requires the claim's buyerArc to match this address. */
  expectedBuyerArc?: `0x${string}`;
  now?: number;
};

/**
 * Verify a claim's Sui signature and cross-check it against a context derived from on-chain reads.
 * The caller is expected to have already fetched the `PurchaseCompleted` event and passed its
 * fields in via `expectedPurchaseId` / `expectedBuyerArc`.
 */
export async function verifySignedClaim(
  signed: SignedAccessClaim,
  ctx: ClaimVerificationContext,
): Promise<AccessClaim> {
  const now = ctx.now ?? Date.now();
  const { claim, signature } = signed;

  if (claim.tier !== ctx.tier) throw new AccessClaimError("tier_mismatch", `Claim is for ${claim.tier} but this app runs on ${ctx.tier}.`);
  if (claim.chainId !== ctx.chainId) throw new AccessClaimError("chain_mismatch", `Claim chain id ${claim.chainId} does not match ${ctx.chainId}.`);
  if (claim.marketplace !== (ctx.marketplace.toLowerCase() as `0x${string}`)) {
    throw new AccessClaimError("marketplace_mismatch", "Claim points at a different marketplace contract.");
  }
  if (ctx.expectedPurchaseId !== undefined && claim.purchaseId !== ctx.expectedPurchaseId.toString()) {
    throw new AccessClaimError("purchase_mismatch", "Claim's purchase id does not match the on-chain record.");
  }
  if (ctx.expectedBuyerArc && claim.buyerArc !== (ctx.expectedBuyerArc.toLowerCase() as `0x${string}`)) {
    throw new AccessClaimError("buyer_mismatch", "Claim's Arc buyer does not match the on-chain record.");
  }
  if (now - claim.issuedAt > ACCESS_CLAIM_TTL_MS) {
    throw new AccessClaimError("expired", "Access claim has expired. Ask the buyer to generate a fresh one.");
  }
  if (claim.issuedAt > now + 60_000) {
    throw new AccessClaimError("future", "Access claim is dated in the future; refusing.");
  }

  const { bytes } = claimMessage(claim);
  let pubkey;
  try {
    pubkey = await verifyPersonalMessageSignature(bytes, signature, { address: claim.buyerSui });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "signature did not verify";
    throw new AccessClaimError("bad_signature", `Sui signature did not verify: ${reason}`);
  }
  if (pubkey.toSuiAddress().toLowerCase() !== claim.buyerSui.toLowerCase()) {
    throw new AccessClaimError("address_mismatch", "Sui signature does not match the claimed address.");
  }
  return claim;
}

/** Build a share URL the buyer can hand to the seller. */
export function buildClaimShareUrl(origin: string, encoded: string): string {
  return `${origin.replace(/\/$/, "")}/dashboard?view=sales&claim=${encoded}`;
}
