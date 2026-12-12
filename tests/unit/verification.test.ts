import { describe, expect, it } from "vitest";

import type { ProofReceipt } from "@/lib/verification/receipt";
import { buildReceipt } from "@/lib/verification/receipt";
import {
  DEFAULT_RECEIPT_PRIVACY,
  decodePublicReceipt,
  encodePublicReceipt,
  SHARE_RECEIPT_VERSION,
  toPublicReceipt,
  type PublicReceipt,
} from "@/lib/verification/share-receipt";
import { rollupStatus, type VerificationCheck } from "@/lib/verification/sources";

function check(status: VerificationCheck["status"], id = `t.${status}`): VerificationCheck {
  return { id, label: "t", status, source: "arc-chain", detail: "", checkedAt: 0 };
}

const encodeRaw = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

describe("rollupStatus", () => {
  it("returns 'not-checked' for an empty list", () => {
    expect(rollupStatus([])).toBe("not-checked");
  });
  it("returns 'failed' as soon as any failed/mismatch is present", () => {
    expect(rollupStatus([check("verified"), check("failed")])).toBe("failed");
    expect(rollupStatus([check("verified"), check("metadata-mismatch")])).toBe("failed");
  });
  it("prioritises blob-unavailable and storage-expired", () => {
    expect(rollupStatus([check("verified"), check("blob-unavailable")])).toBe("blob-unavailable");
    expect(rollupStatus([check("verified"), check("storage-expired")])).toBe("storage-expired");
  });
  it("prefers network errors over pending", () => {
    expect(rollupStatus([check("pending"), check("network-error")])).toBe("network-error");
  });
  it("returns verified ONLY when every check is verified", () => {
    expect(rollupStatus([check("verified"), check("verified")])).toBe("verified");
    expect(rollupStatus([check("verified"), check("pending")])).toBe("pending");
    expect(rollupStatus([check("verified"), check("not-checked")])).toBe("not-checked");
  });
});

describe("buildReceipt", () => {
  it("lets a decrypt-test result replace the 'not run' placeholder, and a failure still fails the receipt", () => {
    const file = {
      morseFileId: "0xabc123456789",
      checks: [check("verified", "morse.entry"), { ...check("not-checked", "seal.decrypt-test"), source: "app-index" as const }],
    } as unknown as NonNullable<Parameters<typeof buildReceipt>[0]["file"]>;
    const notRun = buildReceipt({ network: "testnet", file, payment: null, access: null });
    expect(notRun.overall).toBe("not-checked");

    const ran = buildReceipt({ network: "testnet", file, payment: null, access: null, extraChecks: [check("verified", "seal.decrypt-test")] });
    expect(ran.allChecks.filter((c) => c.id === "seal.decrypt-test")).toHaveLength(1);
    expect(ran.overall).toBe("verified");

    const failed = buildReceipt({ network: "testnet", file, payment: null, access: null, extraChecks: [check("failed", "seal.decrypt-test")] });
    expect(failed.overall).toBe("failed");
  });
});

describe("public receipt", () => {
  const BASE: PublicReceipt = {
    version: SHARE_RECEIPT_VERSION,
    receiptId: "r-1",
    generatedAt: 1,
    title: null,
    network: "testnet",
    arc: null,
    storage: null,
    access: null,
    overall: "not-checked",
    checks: [],
  };

  it("round-trips a receipt", () => {
    expect(decodePublicReceipt(encodePublicReceipt(BASE))).toEqual(BASE);
  });

  it("rejects an unsupported version", () => {
    expect(() => decodePublicReceipt(encodePublicReceipt({ ...BASE, version: 99 }))).toThrow(/version/);
  });

  it("drops unknown fields at every level instead of passing them through", () => {
    const smuggled = {
      ...BASE,
      plaintextDigest: "dead",
      storage: { morseFileId: "0xabc", walrusBlobId: "A".repeat(43), encrypted: true, storedBytes: 1, storedDigest: null, storageEndEpoch: 2, sessionKey: "secret" },
      checks: [{ ...check("verified"), sealKey: "secret" }],
    };
    const text = JSON.stringify(decodePublicReceipt(encodeRaw(smuggled)));
    expect(text).not.toContain("secret");
    expect(text).not.toContain("plaintextDigest");
  });

  it("rejects malformed identifiers and statuses", () => {
    expect(() => decodePublicReceipt(encodeRaw({ ...BASE, arc: { chainId: 1, txHash: "javascript:alert(1)" } }))).toThrow();
    expect(() => decodePublicReceipt(encodeRaw({ ...BASE, overall: "totally-verified" }))).toThrow();
    expect(() => decodePublicReceipt(encodeRaw({ ...BASE, checks: [{ ...check("verified"), source: "trust-me" }] }))).toThrow();
    expect(() => decodePublicReceipt("A".repeat(30_000))).toThrow(/too large/);
  });

  it("withholds wallet addresses, the title and the plaintext digest by default", () => {
    const receipt = {
      receiptId: "r-2",
      generatedAt: 1,
      network: "testnet",
      file: null,
      payment: {
        arcTxHash: `0x${"1".repeat(64)}`,
        arcChainId: 5042002,
        marketplace: `0x${"2".repeat(40)}`,
        purchaseId: 1n,
        listingId: 2n,
        priceWei: 3n,
        blockTimeMs: null,
        buyer: `0x${"b".repeat(40)}`,
        seller: `0x${"c".repeat(40)}`,
      },
      access: { morseFileId: "0xabc", recipient: `0x${"d".repeat(64)}`, suiAuthorizationDigest: null },
      overall: "verified",
      allChecks: [
        { ...check("verified", "arc.buyer"), value: `0x${"b".repeat(40)}` },
        { ...check("verified", "integrity.content-digest"), value: "f".repeat(64) },
      ],
    } as unknown as ProofReceipt;

    const pub = toPublicReceipt(receipt, DEFAULT_RECEIPT_PRIVACY, "My listing");
    const text = JSON.stringify(pub);
    expect(text).not.toContain("b".repeat(40));
    expect(text).not.toContain("c".repeat(40));
    expect(text).not.toContain("d".repeat(64));
    expect(text).not.toContain("f".repeat(64));
    expect(pub.title).toBeNull();

    const opted = toPublicReceipt(receipt, { publishAddresses: true, publishTitle: true }, "My listing");
    expect(opted.arc?.buyer).toBe(`0x${"b".repeat(40)}`);
    expect(opted.title).toBe("My listing");
    expect(opted.checks.some((c) => c.id === "integrity.content-digest")).toBe(false);
  });
});
