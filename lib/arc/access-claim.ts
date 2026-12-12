"use client";

/**
 * Access claim: proof that the Arc wallet which paid for a purchase wants a specific Sui address
 * to receive access, and that the Sui address's owner agrees.
 *
 * Both wallets sign the same canonical message:
 *   - the Arc buyer signs it (EIP-191 personal_sign). Purchase events are public, so without this
 *     anyone could name a real buyer's Arc address in a claim and have their own Sui key authorised.
 *   - the Sui recipient signs it (Sui personal message), so a buyer cannot point access at an
 *     address they do not control.
 *
 * The seller then verifies the purchase on Arc (receipt, emitter, contract storage; see
 * `verifyPurchaseOnChain`) and checks every claimed id against it before calling Morse
 * `addRecipient`. The claim's TTL is a UX boundary; Arc and Sui are the authoritative sources.
 */

import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { fromBase64, toBase64 } from "@mysten/bcs";
import { isValidSuiAddress, normalizeSuiAddress } from "@mysten/sui/utils";
import type { Address, Hex } from "viem";

import type { NetworkTier } from "@/lib/config/networks";

/** v1 claims carried only a Sui signature and are refused. */
export const ACCESS_CLAIM_VERSION = 2;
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
  /** Sui wallet signature over the canonical message bytes (serialized Sui personal-message signature). */
  suiSignature: string;
  /** Arc buyer's EIP-191 signature over the same message. */
  arcSignature: Hex;
};

/** Verifies an EIP-191 signature. Injected so the browser can use the Arc RPC (ERC-1271 aware). */
export type ArcSignatureVerifier = (args: { address: Address; message: string; signature: Hex }) => Promise<boolean>;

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
    "The Arc buyer and the Sui recipient both sign this message: the buyer asks for access to go to",
    "the Sui address above, and its owner agrees. No transaction will be submitted.",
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
  if (c.version !== ACCESS_CLAIM_VERSION) {
    throw new Error(`Unsupported claim version ${c.version}. Ask the buyer to sign a new claim with both wallets.`);
  }
  if (typeof signed.suiSignature !== "string" || !signed.suiSignature) throw new Error("Malformed access claim: missing Sui signature.");
  if (typeof signed.arcSignature !== "string" || !/^0x[0-9a-fA-F]+$/.test(signed.arcSignature)) {
    throw new Error("Malformed access claim: missing Arc buyer signature.");
  }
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
  /** The verified on-chain purchase. Every id in the claim must match it. */
  purchase: { purchaseId: bigint; listingId: bigint; buyer: `0x${string}` };
  verifyArcSignature: ArcSignatureVerifier;
  now?: number;
};

/**
 * Verify both signatures and cross-check every claimed field against the purchase that
 * `verifyPurchaseOnChain` read from Arc.
 */
export async function verifySignedClaim(
  signed: SignedAccessClaim,
  ctx: ClaimVerificationContext,
): Promise<AccessClaim> {
  const now = ctx.now ?? Date.now();
  const { claim, suiSignature, arcSignature } = signed;

  if (claim.tier !== ctx.tier) throw new AccessClaimError("tier_mismatch", `Claim is for ${claim.tier} but this app runs on ${ctx.tier}.`);
  if (claim.chainId !== ctx.chainId) throw new AccessClaimError("chain_mismatch", `Claim chain id ${claim.chainId} does not match ${ctx.chainId}.`);
  if (claim.marketplace !== (ctx.marketplace.toLowerCase() as `0x${string}`)) {
    throw new AccessClaimError("marketplace_mismatch", "Claim points at a different marketplace contract.");
  }
  if (claim.purchaseId !== ctx.purchase.purchaseId.toString()) {
    throw new AccessClaimError("purchase_mismatch", "Claim's purchase id does not match the on-chain record.");
  }
  if (claim.listingId !== ctx.purchase.listingId.toString()) {
    throw new AccessClaimError("listing_mismatch", "Claim names a different listing than the one that was paid for.");
  }
  if (claim.buyerArc !== (ctx.purchase.buyer.toLowerCase() as `0x${string}`)) {
    throw new AccessClaimError("buyer_mismatch", "Claim's Arc buyer does not match the on-chain record.");
  }
  if (now - claim.issuedAt > ACCESS_CLAIM_TTL_MS) {
    throw new AccessClaimError("expired", "Access claim has expired. Ask the buyer to generate a fresh one.");
  }
  if (claim.issuedAt > now + 60_000) {
    throw new AccessClaimError("future", "Access claim is dated in the future; refusing.");
  }

  const { message, bytes } = claimMessage(claim);
  let pubkey;
  try {
    pubkey = await verifyPersonalMessageSignature(bytes, suiSignature, { address: claim.buyerSui });
  } catch (err) {
    const reason = err instanceof Error ? err.message : "signature did not verify";
    throw new AccessClaimError("bad_signature", `Sui signature did not verify: ${reason}`);
  }
  if (normalizeSuiAddress(pubkey.toSuiAddress()) !== normalizeSuiAddress(claim.buyerSui)) {
    throw new AccessClaimError("address_mismatch", "Sui signature does not match the claimed address.");
  }

  let arcValid = false;
  try {
    arcValid = await ctx.verifyArcSignature({ address: claim.buyerArc, message, signature: arcSignature });
  } catch {
    arcValid = false;
  }
  if (!arcValid) {
    throw new AccessClaimError("arc_signature", "The Arc buyer did not sign this claim. Only the wallet that paid can request access.");
  }
  return claim;
}

/**
 * Build a share URL the buyer can hand to the seller. The claim goes in the fragment, which
 * browsers do not send to servers, so the Arc-to-Sui wallet link never reaches a server log.
 */
export function buildClaimShareUrl(origin: string, encoded: string): string {
  return `${origin.replace(/\/$/, "")}/dashboard?view=sales#claim=${encoded}`;
}

/** Pulls an encoded claim out of a pasted URL (fragment or legacy query) or returns the input. */
export function extractClaimFromText(input: string): string {
  const t = input.trim();
  const m = t.match(/[#?&]claim=([^&#\s]+)/);
  return m ? decodeURIComponent(m[1]) : t;
}
