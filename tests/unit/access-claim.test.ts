import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { verifyMessage, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";

import {
  ACCESS_CLAIM_VERSION,
  buildAccessClaim,
  claimMessage,
  decodeSignedClaim,
  encodeSignedClaim,
  verifySignedClaim,
  type AccessClaim,
  type ArcSignatureVerifier,
  type ClaimVerificationContext,
  type SignedAccessClaim,
} from "@/lib/arc/access-claim";

// Real keys and real signatures. Nothing below mocks a verification result: the Sui check uses
// @mysten/sui's verifier and the Arc check uses viem's EIP-191 recovery.
const MARKETPLACE = "0x6e4db190dc257fef579c7a943224b3a6b8f85e39" as const;
const TX = "0x1a9c81701ca5764a9b6ca59434d77634b5200167f7f5639f98e17b5f45fee81a" as const;

const buyerArc = privateKeyToAccount(generatePrivateKey());
const attackerArc = privateKeyToAccount(generatePrivateKey());
const buyerSui = new Ed25519Keypair();
const attackerSui = new Ed25519Keypair();

const verifyArc: ArcSignatureVerifier = ({ address, message, signature }) => verifyMessage({ address, message, signature });

function makeClaim(overrides: Partial<AccessClaim> = {}, suiOwner = buyerSui, arcBuyer = buyerArc.address): AccessClaim {
  return {
    ...buildAccessClaim({
      tier: "testnet",
      chainId: 5042002,
      marketplace: MARKETPLACE,
      purchaseId: 7n,
      listingId: 3n,
      arcTxHash: TX,
      buyerArc: arcBuyer,
      buyerSui: suiOwner.toSuiAddress(),
    }),
    ...overrides,
  };
}

async function sign(claim: AccessClaim, suiKey = buyerSui, arcKey = buyerArc): Promise<SignedAccessClaim> {
  const { message, bytes } = claimMessage(claim);
  const { signature: suiSignature } = await suiKey.signPersonalMessage(bytes);
  const arcSignature = (await arcKey.signMessage({ message })) as Hex;
  return { claim, suiSignature, arcSignature };
}

function ctx(overrides: Partial<ClaimVerificationContext> = {}): ClaimVerificationContext {
  return {
    tier: "testnet",
    chainId: 5042002,
    marketplace: MARKETPLACE,
    purchase: { purchaseId: 7n, listingId: 3n, buyer: buyerArc.address },
    verifyArcSignature: verifyArc,
    ...overrides,
  };
}

async function rejectionCode(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    return (err as { code?: string }).code ?? "no-code";
  }
  return "accepted";
}

describe("access claim message and encoding", () => {
  it("builds a deterministic canonical message naming both parties", () => {
    const claim = makeClaim();
    const { message, bytes } = claimMessage(claim);
    expect(message).toContain(`Purchase id: 7`);
    expect(message).toContain(`Arc buyer: ${buyerArc.address.toLowerCase()}`);
    expect(message).toContain(`Sui recipient: ${buyerSui.toSuiAddress()}`);
    expect(new TextDecoder().decode(bytes)).toBe(message);
    expect(claimMessage(claim).message).toBe(message);
  });

  it("round-trips through URL-safe base64", async () => {
    const signed = await sign(makeClaim());
    const encoded = encodeSignedClaim(signed);
    expect(encoded).not.toMatch(/[+/=]/);
    expect(decodeSignedClaim(encoded)).toEqual(signed);
  });

  it("refuses v1 claims, which carried only a Sui signature", async () => {
    const signed = await sign(makeClaim());
    const v1 = encodeSignedClaim({ claim: { ...signed.claim, version: 1 }, suiSignature: signed.suiSignature } as SignedAccessClaim);
    expect(() => decodeSignedClaim(v1)).toThrow(/version 1/);
    expect(ACCESS_CLAIM_VERSION).toBe(2);
  });

  it("refuses a claim with no Arc signature", async () => {
    const signed = await sign(makeClaim());
    const stripped = encodeSignedClaim({ ...signed, arcSignature: "" as Hex });
    expect(() => decodeSignedClaim(stripped)).toThrow(/Arc buyer signature/);
  });

  it("rejects a malformed marketplace address", async () => {
    const signed = await sign(makeClaim({ marketplace: "bogus" as `0x${string}` }));
    expect(() => decodeSignedClaim(encodeSignedClaim(signed))).toThrow(/marketplace/);
  });
});

describe("verifySignedClaim", () => {
  it("accepts a claim signed by the paying Arc wallet and the named Sui wallet", async () => {
    const signed = await sign(makeClaim());
    await expect(verifySignedClaim(signed, ctx())).resolves.toMatchObject({ purchaseId: "7" });
  });

  it("ATTACK: names the real buyer's Arc address but routes access to the attacker's Sui key", async () => {
    // The attacker knows the buyer's public Arc address from the explorer and signs the Sui half
    // with their own key. Without the buyer's Arc key they cannot produce the Arc signature.
    const claim = makeClaim({}, attackerSui, buyerArc.address);
    const forged = await sign(claim, attackerSui, attackerArc);
    expect(await rejectionCode(verifySignedClaim(forged, ctx()))).toBe("arc_signature");
  });

  it("ATTACK: replays the buyer's Arc signature with a different Sui recipient", async () => {
    const genuine = await sign(makeClaim());
    const swapped = { ...genuine.claim, buyerSui: attackerSui.toSuiAddress() };
    const { bytes } = claimMessage(swapped);
    const { signature } = await attackerSui.signPersonalMessage(bytes);
    const replay = { claim: swapped, suiSignature: signature, arcSignature: genuine.arcSignature };
    expect(await rejectionCode(verifySignedClaim(replay, ctx()))).toBe("arc_signature");
  });

  it("ATTACK: claims an expensive listing with a cheap purchase", async () => {
    const signed = await sign(makeClaim({ listingId: "99" }));
    expect(await rejectionCode(verifySignedClaim(signed, ctx()))).toBe("listing_mismatch");
  });

  it("rejects when the on-chain buyer is someone else", async () => {
    const signed = await sign(makeClaim());
    const other = ctx({ purchase: { purchaseId: 7n, listingId: 3n, buyer: attackerArc.address } });
    expect(await rejectionCode(verifySignedClaim(signed, other))).toBe("buyer_mismatch");
  });

  it("rejects a Sui signature from a key other than the named recipient", async () => {
    const claim = makeClaim();
    const { bytes, message } = claimMessage(claim);
    const { signature } = await attackerSui.signPersonalMessage(bytes);
    const arcSignature = await buyerArc.signMessage({ message });
    const code = await rejectionCode(verifySignedClaim({ claim, suiSignature: signature, arcSignature }, ctx()));
    expect(["bad_signature", "address_mismatch"]).toContain(code);
  });

  it("rejects a tampered field after signing", async () => {
    const signed = await sign(makeClaim());
    const tampered = { ...signed, claim: { ...signed.claim, nonce: "00".repeat(16) } };
    const code = await rejectionCode(verifySignedClaim(tampered, ctx()));
    expect(["bad_signature", "address_mismatch"]).toContain(code);
  });

  it("rejects other networks, chains, marketplaces and purchases", async () => {
    const signed = await sign(makeClaim());
    expect(await rejectionCode(verifySignedClaim(signed, ctx({ tier: "mainnet" })))).toBe("tier_mismatch");
    expect(await rejectionCode(verifySignedClaim(signed, ctx({ chainId: 5042 })))).toBe("chain_mismatch");
    expect(await rejectionCode(verifySignedClaim(signed, ctx({ marketplace: `0x${"9".repeat(40)}` })))).toBe("marketplace_mismatch");
    const otherPurchase = ctx({ purchase: { purchaseId: 8n, listingId: 3n, buyer: buyerArc.address } });
    expect(await rejectionCode(verifySignedClaim(signed, otherPurchase))).toBe("purchase_mismatch");
  });

  it("rejects expired and future-dated claims", async () => {
    const signed = await sign(makeClaim());
    const issued = signed.claim.issuedAt;
    expect(await rejectionCode(verifySignedClaim(signed, ctx({ now: issued + 25 * 3_600_000 })))).toBe("expired");
    expect(await rejectionCode(verifySignedClaim(signed, ctx({ now: issued - 5 * 60_000 })))).toBe("future");
  });

  it("treats a verifier that throws as a failed Arc signature", async () => {
    const signed = await sign(makeClaim());
    const throwing: ArcSignatureVerifier = async () => {
      throw new Error("rpc down");
    };
    expect(await rejectionCode(verifySignedClaim(signed, ctx({ verifyArcSignature: throwing })))).toBe("arc_signature");
  });
});
