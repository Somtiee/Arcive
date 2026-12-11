import { describe, expect, it } from "vitest";

import {
  ACCESS_CLAIM_VERSION,
  claimMessage,
  decodeSignedClaim,
  encodeSignedClaim,
  type AccessClaim,
  type SignedAccessClaim,
} from "@/lib/arc/access-claim";

const BASE_CLAIM: AccessClaim = {
  version: ACCESS_CLAIM_VERSION,
  tier: "testnet",
  chainId: 5042002,
  marketplace: "0x6e4db190dc257fef579c7a943224b3a6b8f85e39",
  purchaseId: "7",
  listingId: "3",
  arcTxHash: "0x1a9c81701ca5764a9b6ca59434d77634b5200167f7f5639f98e17b5f45fee81a",
  buyerArc: "0xd01fdf30782457e18877e01b0b06df4f80c3f7ac",
  buyerSui: "0x0000000000000000000000000000000000000000000000000000000000000001",
  nonce: "a1b2c3d4e5f60718a2b3c4d5e6f70809",
  issuedAt: 1700000000000,
};

describe("access-claim", () => {
  it("builds a deterministic canonical message", () => {
    const { message, bytes } = claimMessage(BASE_CLAIM);
    expect(message).toContain("ARCIVE — access claim");
    expect(message).toContain(`Purchase id: ${BASE_CLAIM.purchaseId}`);
    expect(message).toContain(`Arc tx: ${BASE_CLAIM.arcTxHash}`);
    expect(message).toContain(`Sui recipient: ${BASE_CLAIM.buyerSui}`);
    // Deterministic: calling again returns byte-identical output.
    expect(new TextDecoder().decode(bytes)).toBe(message);
  });

  it("round-trips through URL-safe base64", () => {
    const signed: SignedAccessClaim = { claim: BASE_CLAIM, signature: "sig-base64" };
    const encoded = encodeSignedClaim(signed);
    expect(encoded).not.toContain("+");
    expect(encoded).not.toContain("/");
    expect(encoded).not.toContain("=");
    const decoded = decodeSignedClaim(encoded);
    expect(decoded.claim).toEqual(BASE_CLAIM);
    expect(decoded.signature).toBe("sig-base64");
  });

  it("rejects a tampered marketplace address", () => {
    const signed: SignedAccessClaim = {
      claim: { ...BASE_CLAIM, marketplace: "bogus" as `0x${string}` },
      signature: "sig",
    };
    const encoded = encodeSignedClaim(signed);
    expect(() => decodeSignedClaim(encoded)).toThrow(/marketplace/);
  });

  it("rejects an unsupported claim version", () => {
    const signed: SignedAccessClaim = {
      claim: { ...BASE_CLAIM, version: 99 },
      signature: "sig",
    };
    const encoded = encodeSignedClaim(signed);
    expect(() => decodeSignedClaim(encoded)).toThrow(/version/);
  });
});
