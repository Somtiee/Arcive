import {
  BlobExpiredError,
  ContractAbortError,
  NotFoundError,
  SealError,
  TransportError,
  UncertifiedBlobError,
} from "@arcadiasystems/morse-sdk";
import { describe, expect, it, vi } from "vitest";

import { EnvelopeError } from "@/lib/storage/envelope";
import { StorageError, redactSecrets, toStorageError, withRetry } from "@/lib/storage/errors";
import { NetworkMismatchError } from "@/lib/storage/profile";
import { InsufficientWalError } from "@/lib/sui/wallet";

describe("error mapping", () => {
  it("maps Seal no-access to access-denied", () => {
    expect(toStorageError(new SealError("no-access", "denied")).code).toBe("access-denied");
  });
  it("maps Seal session expiry and rate limiting", () => {
    expect(toStorageError(new SealError("session-expired", "x")).code).toBe("session-expired");
    const limited = toStorageError(new SealError("rate-limited", "x"));
    expect(limited.code).toBe("network");
    expect(limited.retryable).toBe(true);
  });
  it("maps a failed decryption to an integrity error, not success", () => {
    expect(toStorageError(new SealError("decrypt-failed", "x")).code).toBe("integrity");
  });
  it("maps expired and missing blobs", () => {
    expect(toStorageError(new BlobExpiredError("blob", { blobObjectId: "0x1", endEpoch: 5, currentEpoch: 9 })).code).toBe("storage-expired");
    expect(toStorageError(new NotFoundError("blob", "abc")).code).toBe("blob-missing");
  });
  it("keeps uncertified blob details for the user", () => {
    const error = toStorageError(new UncertifiedBlobError("0xobj", "blobid"));
    expect(error.code).toBe("uncertified");
    expect(error.detail?.blobId).toBe("blobid");
  });
  it("maps contract aborts, envelope failures, balance and network-mismatch errors", () => {
    expect(toStorageError(new ContractAbortError("recipient_file", 3, "ENotOwner", "abort")).code).toBe("contract-abort");
    expect(toStorageError(new EnvelopeError("bad")).code).toBe("integrity");
    expect(toStorageError(new InsufficientWalError(1, 0, "store")).code).toBe("insufficient-wal");
    expect(toStorageError(new NetworkMismatchError("testnet", "mainnet", "This file")).code).toBe("network-mismatch");
  });
  it("recognises wallet rejection and cancellation", () => {
    expect(toStorageError(new Error("User rejected the request.")).code).toBe("wallet-rejected");
    expect(toStorageError(new DOMException("aborted", "AbortError")).code).toBe("cancelled");
  });
  it("treats transport failures as retryable", () => {
    const error = toStorageError(new TransportError("fetch failed", { operation: "read" }));
    expect(error.code).toBe("network");
    expect(error.retryable).toBe(true);
  });
});

describe("secret redaction", () => {
  it("removes API keys, bearer tokens and Sui private keys from messages", () => {
    const text = redactSecrets(
      "x-api-key: sk_live_123 Authorization: Bearer abc.def api_key=zzz suiprivkey1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqq",
    );
    expect(text).not.toContain("sk_live_123");
    expect(text).not.toContain("abc.def");
    expect(text).not.toContain("zzz");
    expect(text).not.toMatch(/suiprivkey1q{20}/);
  });
  it("is applied to unknown error messages", () => {
    expect(toStorageError(new Error("upstream said x-api-key: secret-value")).message).not.toContain("secret-value");
  });
});

describe("retry", () => {
  it("retries retryable failures then succeeds", async () => {
    const run = vi.fn().mockRejectedValueOnce(new TransportError("timeout", {})).mockResolvedValue("ok");
    await expect(withRetry(run, { baseDelayMs: 1 })).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(2);
  });
  it("never retries a wallet rejection", async () => {
    const run = vi.fn().mockRejectedValue(new Error("User rejected"));
    await expect(withRetry(run, { baseDelayMs: 1 })).rejects.toBeInstanceOf(StorageError);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
