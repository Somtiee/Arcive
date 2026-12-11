"use client";

/**
 * Nonce-based ownership proof for the Sui wallet that is being linked to an Arc identity.
 *
 * The user signs a human-readable message that includes:
 *   - the ARCIVE application name
 *   - the Arc CAIP-10 account the Sui wallet is being linked to
 *   - a fresh random nonce
 *   - an issued-at timestamp
 *
 * The signature is verified against the message bytes using @mysten/sui/verify, and the recovered
 * public key's Sui address is matched against the signing wallet's reported address. If the match
 * succeeds, the Sui identity is treated as verified. Knowing a Sui address is never enough on its
 * own.
 */

import { verifyPersonalMessageSignature } from "@mysten/sui/verify";

import { getNetworkConfig } from "@/lib/config/networks";

export type LinkChallenge = {
  message: string;
  bytes: Uint8Array;
  nonce: string;
  issuedAt: number;
};

function randomNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function buildLinkChallenge(arcCaip10: string, suiAddress: string): LinkChallenge {
  const nonce = randomNonce();
  const issuedAt = Date.now();
  const { sui } = getNetworkConfig();
  const message = [
    "ARCIVE — link Sui identity",
    "",
    `Arc account: ${arcCaip10}`,
    `Sui account: sui:${sui.tier}:${suiAddress}`,
    `Nonce: ${nonce}`,
    `Issued at: ${new Date(issuedAt).toISOString()}`,
    "",
    "Signing proves you control this Sui address. No transaction will be submitted.",
  ].join("\n");
  const bytes = new TextEncoder().encode(message);
  return { message, bytes, nonce, issuedAt };
}

export class SuiLinkVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SuiLinkVerificationError";
  }
}

/**
 * Verifies the signature came from `expectedAddress`. Returns true on success and throws
 * {@link SuiLinkVerificationError} on any mismatch, so callers can show an honest error.
 */
export async function verifyLinkChallenge(
  challenge: LinkChallenge,
  signature: string,
  expectedAddress: string,
): Promise<true> {
  let publicKey;
  try {
    publicKey = await verifyPersonalMessageSignature(challenge.bytes, signature, {
      address: expectedAddress,
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "signature did not verify";
    throw new SuiLinkVerificationError(`Sui signature could not be verified: ${reason}`);
  }
  const recovered = publicKey.toSuiAddress();
  if (recovered.toLowerCase() !== expectedAddress.toLowerCase()) {
    throw new SuiLinkVerificationError(
      "Sui signature did not come from the connected wallet address.",
    );
  }
  return true;
}
