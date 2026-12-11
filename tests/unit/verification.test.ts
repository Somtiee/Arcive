import { describe, expect, it } from "vitest";

import {
  decodePublicReceipt,
  encodePublicReceipt,
  SHARE_RECEIPT_VERSION,
  type PublicReceipt,
} from "@/lib/verification/share-receipt";
import { rollupStatus, type VerificationCheck } from "@/lib/verification/sources";

function check(status: VerificationCheck["status"]): VerificationCheck {
  return {
    id: `t.${status}`,
    label: "t",
    status,
    source: "arc-chain",
    detail: "",
    checkedAt: 0,
  };
}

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
    expect(rollupStatus([check("verified"), check("not-checked")])).toBe("pending");
  });
});

describe("public receipt", () => {
  const BASE: PublicReceipt = {
    version: SHARE_RECEIPT_VERSION,
    receiptId: "r-1",
    generatedAt: 1,
    title: null,
    tier: "testnet",
    arc: null,
    storage: null,
    access: null,
    overall: "not-checked",
    checks: [],
  };

  it("round-trips a receipt", () => {
    const encoded = encodePublicReceipt(BASE);
    const decoded = decodePublicReceipt(encoded);
    expect(decoded.receiptId).toBe("r-1");
  });

  it("rejects an unsupported version", () => {
    const bad = { ...BASE, version: 99 } as PublicReceipt;
    const encoded = encodePublicReceipt(bad);
    expect(() => decodePublicReceipt(encoded)).toThrow(/version/);
  });

  it("rejects a receipt that smuggles a forbidden plaintext field", () => {
    const smuggled = { ...BASE, plaintextDigest: "0xdead" } as unknown as PublicReceipt;
    const encoded = encodePublicReceipt(smuggled);
    expect(() => decodePublicReceipt(encoded)).toThrow(/forbidden/);
  });
});
