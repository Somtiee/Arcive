import { beforeEach, describe, expect, it, vi } from "vitest";

const morse = vi.hoisted(() => ({
  uploadRecipientFileFromBytes: vi.fn(),
  uploadEncryptedRecipientFileFromBytes: vi.fn(),
  addRecipient: vi.fn(),
  removeRecipient: vi.fn(),
  deleteRecipientFile: vi.fn(),
  reader: { getRecipientFile: vi.fn(), getRecipientFileSealPrefix: vi.fn() },
}));
const walrus = vi.hoisted(() => ({
  stakingState: vi.fn(),
  computeBlobMetadata: vi.fn(),
}));

vi.mock("@arcadiasystems/morse-sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@arcadiasystems/morse-sdk")>();
  return {
    ...actual,
    uploadRecipientFileFromBytes: morse.uploadRecipientFileFromBytes,
    uploadEncryptedRecipientFileFromBytes: morse.uploadEncryptedRecipientFileFromBytes,
    addRecipient: morse.addRecipient,
    removeRecipient: morse.removeRecipient,
    deleteRecipientFile: morse.deleteRecipientFile,
    DefaultWalrusWriteAdapter: { fromConfig: vi.fn(() => ({ kind: "walrus-writer" })) },
    RpcRecipientFilesReader: { fromConfig: vi.fn(() => morse.reader) },
  };
});
vi.mock("@/lib/storage/walrus", () => ({
  WALRUS_TIMEOUT_MS: 1000,
  createProfileWalrusClient: () => walrus,
}));

import type { SealAdapter } from "@arcadiasystems/morse-sdk";
import type { SessionKey } from "@mysten/seal";

import { resolveNetworkConfig } from "@/lib/config/networks";
import { sha256Hex } from "@/lib/storage/digest";
import { StorageError } from "@/lib/storage/errors";
import { MorseStorageAdapter, type MorseStorageDeps } from "@/lib/storage/morse-adapter";
import { buildStorageProfile } from "@/lib/storage/profile";
import type { UploadStage } from "@/lib/storage/types";

const OWNER = "0x" + "11".repeat(32);
const FILE_ID = "0x" + "aa".repeat(32);
const BLOB_OBJECT = "0x" + "bb".repeat(32);
const CIPHERTEXT = new TextEncoder().encode("opaque-ciphertext-bytes");

function profile(tier: "testnet" | "mainnet") {
  process.env.NEXT_PUBLIC_ARCIVE_NETWORK = tier;
  return buildStorageProfile(resolveNetworkConfig());
}

function fakeSeal(): SealAdapter {
  return {
    encrypt: vi.fn(async () => ({ ciphertext: CIPHERTEXT, sealId: new Uint8Array([1]) as never })),
    decrypt: vi.fn(),
    decryptUnderRecipientFile: vi.fn(),
  } as unknown as SealAdapter;
}

function adapter(overrides: Partial<MorseStorageDeps> = {}) {
  return new MorseStorageAdapter({
    profile: profile("testnet"),
    suiClient: {
      core: {
        getObjects: vi.fn(async () => ({ objects: [{ json: { storage: { start_epoch: 10, end_epoch: 15, storage_size: 1000 } } }] })),
      },
    } as never,
    createWallet: () => ({ address: OWNER }) as never,
    getWalrusSigner: async () => ({}) as never,
    seal: fakeSeal(),
    fetchBlob: vi.fn(),
    verifyAttempts: 2,
    verifyDelayMs: 1,
    ...overrides,
  });
}

const file = { name: "payroll.csv", mimeType: "text/csv", bytes: new TextEncoder().encode("alice,1\nbob,2\n") };

beforeEach(() => {
  vi.clearAllMocks();
  walrus.stakingState.mockResolvedValue({ epoch: 12, epoch_duration: "86400000", first_epoch_start: "1000" });
  morse.uploadRecipientFileFromBytes.mockImplementation(async (_wallet, _config, args) => {
    args.onProgress?.({ phase: "uploading" });
    args.onProgress?.({ phase: "submitting" });
    return { digest: "TX", fileId: FILE_ID, blobId: "BLOB", blobObjectId: BLOB_OBJECT, gasUsedMist: 1n };
  });
  morse.uploadEncryptedRecipientFileFromBytes.mockImplementation(async (_wallet, _config, args) => {
    args.onProgress?.({ phase: "encrypting" });
    await args.seal.encrypt(args.plaintext, {});
    args.onProgress?.({ phase: "uploading" });
    args.onProgress?.({ phase: "submitting" });
    return {
      digest: "TX",
      fileId: FILE_ID,
      blobId: "BLOB",
      blobObjectId: BLOB_OBJECT,
      gasUsedMist: 1n,
      sealIdPrefix: new Uint8Array([7, 7]),
      sealNonce: new Uint8Array([9]),
    };
  });
});

describe("upload", () => {
  it("never falls back to a public upload when private storage is unavailable on Mainnet", async () => {
    const mainnet = adapter({ profile: profile("mainnet") });
    const error = await mainnet.upload({ file, mode: "seal", epochs: 1, ownerArcAddress: null }).catch((e) => e);
    expect(error).toBeInstanceOf(StorageError);
    expect((error as StorageError).code).toBe("unavailable");
    expect(morse.uploadRecipientFileFromBytes).not.toHaveBeenCalled();
    expect(morse.uploadEncryptedRecipientFileFromBytes).not.toHaveBeenCalled();
  });

  it("never falls back to a public upload when Seal is not configured", async () => {
    const error = await adapter({ seal: null }).upload({ file, mode: "seal", epochs: 1, ownerArcAddress: null }).catch((e) => e);
    expect((error as StorageError).code).toBe("unavailable");
    expect(morse.uploadRecipientFileFromBytes).not.toHaveBeenCalled();
  });

  it("propagates a Seal encryption failure instead of uploading plaintext", async () => {
    const seal = fakeSeal();
    vi.mocked(seal.encrypt).mockRejectedValue(new Error("key server unreachable: timeout"));
    const error = await adapter({ seal }).upload({ file, mode: "seal", epochs: 1, ownerArcAddress: null }).catch((e) => e);
    expect(error).toBeInstanceOf(StorageError);
    expect(morse.uploadRecipientFileFromBytes).not.toHaveBeenCalled();
  });

  it("publishes only an opaque label and type for encrypted files and records the stored digest", async () => {
    const fetchBlob = vi.fn(async () => CIPHERTEXT);
    const stages: UploadStage[] = [];
    const outcome = await adapter({ fetchBlob }).upload({
      file,
      mode: "seal",
      epochs: 3,
      ownerArcAddress: "0xABCDEF0000000000000000000000000000000001",
      onStage: ({ stage }) => stages.push(stage),
    });
    const args = morse.uploadEncryptedRecipientFileFromBytes.mock.calls[0]![2];
    expect(args.name).toMatch(/^arcive-[0-9a-f]{20}$/);
    expect(args.contentType).toBe("application/octet-stream");
    expect(args.upload).toMatchObject({ epochs: 3, deletable: true });
    expect(new TextDecoder().decode(args.plaintext)).toContain("payroll.csv"); // inside the envelope, encrypted by Seal
    expect(outcome.verified).toBe(true);
    expect(outcome.record).toMatchObject({
      encryption: "seal",
      name: "payroll.csv",
      morseFileId: FILE_ID,
      walrusBlobId: "BLOB",
      txDigest: "TX",
      storedDigest: await sha256Hex(CIPHERTEXT),
      contentDigest: await sha256Hex(file.bytes),
      ownerArcAddress: "0xabcdef0000000000000000000000000000000001",
      storageEndEpoch: 15,
      seal: { prefixHex: "0707", nonceHex: "09" },
    });
    expect(stages).toEqual(["preparing", "encrypting", "uploading", "registering", "confirming", "verifying", "complete"]);
  });

  it("uploads public files with their real type but an opaque label", async () => {
    const outcome = await adapter({ fetchBlob: vi.fn(async () => file.bytes) }).upload({ file, mode: "none", epochs: 1, ownerArcAddress: null });
    const args = morse.uploadRecipientFileFromBytes.mock.calls[0]![2];
    expect(args.contentType).toBe("text/csv");
    expect(args.name).not.toContain("payroll");
    expect(outcome.record.encryption).toBe("none");
    expect(outcome.record.seal).toBeNull();
  });

  it("refuses recipients on a public file", async () => {
    const error = await adapter()
      .upload({ file, mode: "none", epochs: 1, ownerArcAddress: null, recipients: ["0x" + "22".repeat(32)] })
      .catch((e) => e);
    expect((error as StorageError).code).toBe("validation");
  });

  it("fails when Walrus serves different bytes than were uploaded", async () => {
    const error = await adapter({ fetchBlob: vi.fn(async () => new Uint8Array([1, 2, 3])) })
      .upload({ file, mode: "none", epochs: 1, ownerArcAddress: null })
      .catch((e) => e);
    expect((error as StorageError).code).toBe("integrity");
  });

  it("reports verification pending, not failure or success, when read-back times out", async () => {
    const outcome = await adapter({ fetchBlob: vi.fn(async () => Promise.reject(new Error("503"))) }).upload({
      file,
      mode: "none",
      epochs: 1,
      ownerArcAddress: null,
    });
    expect(outcome.verified).toBe(false);
    expect(outcome.record.availability).toBe("unverified");
    expect(outcome.record.verifiedAt).toBeNull();
  });

  it("maps cancellation", async () => {
    const controller = new AbortController();
    controller.abort();
    morse.uploadRecipientFileFromBytes.mockImplementation(async (_w, _c, args) => {
      args.signal.throwIfAborted();
    });
    const error = await adapter().upload({ file, mode: "none", epochs: 1, ownerArcAddress: null, signal: controller.signal }).catch((e) => e);
    expect((error as StorageError).code).toBe("cancelled");
  });
});

describe("retrieve", () => {
  const chainFile = { id: FILE_ID, owner: OWNER, blobId: "BLOB", blobObjectId: BLOB_OBJECT, name: "arcive-x", contentType: "text/csv", size: 14n, members: [OWNER] };

  beforeEach(() => {
    morse.reader.getRecipientFile.mockResolvedValue(chainFile);
    morse.reader.getRecipientFileSealPrefix.mockResolvedValue(null);
  });

  it("returns public content only after the digest check passes", async () => {
    const result = await adapter({ fetchBlob: vi.fn(async () => file.bytes) }).retrieve(FILE_ID, {
      expected: { storedDigest: await sha256Hex(file.bytes) },
    });
    expect(result.encrypted).toBe(false);
    expect(result.verifiedBy).toBe("stored-digest");
  });

  it("verifies against the Walrus blob ID when no digest is known", async () => {
    walrus.computeBlobMetadata.mockResolvedValue({ blobId: "BLOB" });
    const result = await adapter({ fetchBlob: vi.fn(async () => file.bytes) }).retrieve(FILE_ID);
    expect(result.verifiedBy).toBe("walrus-blob-id");
    walrus.computeBlobMetadata.mockResolvedValue({ blobId: "OTHER" });
    const error = await adapter({ fetchBlob: vi.fn(async () => file.bytes) }).retrieve(FILE_ID).catch((e) => e);
    expect((error as StorageError).code).toBe("integrity");
  });

  it("refuses corrupted content", async () => {
    const error = await adapter({ fetchBlob: vi.fn(async () => new Uint8Array([0])) })
      .retrieve(FILE_ID, { expected: { storedDigest: await sha256Hex(file.bytes) } })
      .catch((e) => e);
    expect((error as StorageError).code).toBe("integrity");
  });

  it("refuses when the chain points at a different blob than the index", async () => {
    const error = await adapter().retrieve(FILE_ID, { expected: { blobId: "SOMETHING-ELSE" } }).catch((e) => e);
    expect((error as StorageError).code).toBe("integrity");
  });

  it("reports expired storage without downloading", async () => {
    walrus.stakingState.mockResolvedValue({ epoch: 15, epoch_duration: "1", first_epoch_start: "1" });
    const fetchBlob = vi.fn();
    const error = await adapter({ fetchBlob }).retrieve(FILE_ID).catch((e) => e);
    expect((error as StorageError).code).toBe("storage-expired");
    expect(fetchBlob).not.toHaveBeenCalled();
  });

  it("reports a missing blob", async () => {
    const error = await adapter({ fetchBlob: vi.fn(async () => Promise.reject(new Error("gone"))) }).retrieve(FILE_ID).catch((e) => e);
    expect((error as StorageError).code).toBe("blob-missing");
  });

  it("requires a Seal session for encrypted files and never returns ciphertext as content", async () => {
    morse.reader.getRecipientFileSealPrefix.mockResolvedValue(new Uint8Array([7, 7]));
    walrus.computeBlobMetadata.mockResolvedValue({ blobId: "BLOB" });
    const noSession = await adapter({ fetchBlob: vi.fn(async () => CIPHERTEXT) }).retrieve(FILE_ID).catch((e) => e);
    expect((noSession as StorageError).code).toBe("session-expired");

    const session = { isExpired: () => false } as unknown as SessionKey;
    const garbage = await adapter({ fetchBlob: vi.fn(async () => CIPHERTEXT) }).retrieve(FILE_ID, { sessionKey: session }).catch((e) => e);
    expect((garbage as StorageError).code).toBe("integrity");
  });
});
