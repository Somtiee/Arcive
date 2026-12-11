import { describe, expect, it } from "vitest";

import { MAX_UPLOAD_BYTES, onChainContentType, opaqueOnChainName, validateUpload } from "@/lib/storage/validation";

const base = { name: "report.pdf", size: 1024, mimeType: "application/pdf", mode: "seal" as const, epochs: 5 };
const testnet = { tier: "testnet" as const, privateStorageAvailable: true, maxEpochs: 53, mainnetConfirmed: false };
const mainnet = { tier: "mainnet" as const, privateStorageAvailable: false, maxEpochs: 53, mainnetConfirmed: true };

describe("upload validation", () => {
  it("accepts a valid Testnet private upload", () => {
    expect(validateUpload(base, testnet)).toEqual([]);
  });
  it("rejects empty and oversized files", () => {
    expect(validateUpload({ ...base, size: 0 }, testnet)[0]?.field).toBe("file");
    expect(validateUpload({ ...base, size: MAX_UPLOAD_BYTES + 1 }, testnet)[0]?.field).toBe("file");
  });
  it("rejects blank and overlong names", () => {
    expect(validateUpload({ ...base, name: "  " }, testnet)[0]?.field).toBe("file");
    expect(validateUpload({ ...base, name: "a".repeat(256) }, testnet)[0]?.field).toBe("file");
  });
  it("refuses private uploads on Mainnet instead of downgrading them", () => {
    const issues = validateUpload(base, mainnet);
    expect(issues.some((issue) => issue.field === "mode")).toBe(true);
  });
  it("refuses private uploads when the live Seal check has not passed", () => {
    const issues = validateUpload(base, { ...testnet, privateStorageAvailable: false });
    expect(issues.some((issue) => issue.field === "mode")).toBe(true);
  });
  it("requires explicit confirmation for any Mainnet upload", () => {
    const issues = validateUpload({ ...base, mode: "none" }, { ...mainnet, mainnetConfirmed: false });
    expect(issues.some((issue) => issue.field === "confirmation")).toBe(true);
    expect(validateUpload({ ...base, mode: "none" }, mainnet)).toEqual([]);
  });
  it("bounds the storage duration", () => {
    expect(validateUpload({ ...base, epochs: 0 }, testnet)[0]?.field).toBe("epochs");
    expect(validateUpload({ ...base, epochs: 54 }, testnet)[0]?.field).toBe("epochs");
    expect(validateUpload({ ...base, epochs: 2.5 }, testnet)[0]?.field).toBe("epochs");
  });
});

describe("on-chain metadata", () => {
  it("publishes an opaque label instead of the filename", () => {
    const label = opaqueOnChainName("3f2a9c1e-7b44-4d2a-9f0e-1c2d3e4f5a6b");
    expect(label).toMatch(/^arcive-[0-9a-f]{20}$/);
    expect(label).not.toContain("report");
  });
  it("hides the real content type of encrypted files", () => {
    expect(onChainContentType("seal", "application/pdf")).toBe("application/octet-stream");
    expect(onChainContentType("none", "application/pdf")).toBe("application/pdf");
    expect(onChainContentType("none", "not a mime; <script>")).toBe("application/octet-stream");
  });
});
