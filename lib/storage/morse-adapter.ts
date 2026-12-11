import {
  DefaultWalrusWriteAdapter,
  RpcRecipientFilesReader,
  addRecipient,
  deleteRecipientFile,
  removeRecipient,
  toRecipientFileId,
  toSuiAddress,
  uploadEncryptedRecipientFileFromBytes,
  uploadRecipientFileFromBytes,
  type RecipientFile,
  type SealAdapter,
  type SealDecryptOptions,
  type SealDecryptUnderRecipientFileOptions,
  type SealEncryptOptions,
  type SealEncryptResult,
  type SealId,
  type WalletAdapter,
} from "@arcadiasystems/morse-sdk";
import { EncryptedObject, type SessionKey } from "@mysten/seal";
import type { Signer } from "@mysten/sui/cryptography";
import type { SuiGrpcClient } from "@mysten/sui/grpc";
import type { WalrusClient } from "@mysten/walrus";

import { parseWalrusBlobStorage } from "@/lib/sui/walrus-storage";

import { fromHex, sha256Hex, toHex } from "./digest";
import { openEnvelope, sealEnvelope } from "./envelope";
import { epochClockFromStaking, estimateEpochEndMs } from "./epochs";
import { StorageError, toStorageError } from "./errors";
import type { StorageProfile } from "./profile";
import type { ArciveFileRecord, EncryptionMode, UploadOutcome, UploadStageEvent } from "./types";
import { onChainContentType, opaqueOnChainName } from "./validation";
import { WALRUS_TIMEOUT_MS, createProfileWalrusClient } from "./walrus";

/**
 * The Morse storage service boundary. Every ARCIVE upload goes through the official Morse SDK
 * (`uploadRecipientFileFromBytes` / `uploadEncryptedRecipientFileFromBytes`), which registers the Walrus
 * blob, uploads it through the Walrus upload relay and creates the Morse `RecipientFile` that records it.
 * There is no direct-Walrus path here; if one is ever needed it must be a separate adapter with its own
 * provenance.
 *
 * Encrypted files use Seal under the Morse recipient-file policy: key servers release a decryption key
 * only to a session whose address is in the file's on-chain member set. No file key is ever generated,
 * stored or published by ARCIVE.
 */

const VERIFY_ATTEMPTS = 6;
const VERIFY_DELAY_MS = 2_500;

export type BlobFetcher = (blobId: string, signal?: AbortSignal) => Promise<Uint8Array>;

export type MorseStorageDeps = {
  profile: StorageProfile;
  suiClient: SuiGrpcClient;
  /** Morse PTB signer. `onSubmitted` fires when the fullnode accepted the signed transaction. */
  createWallet: (hooks: { onSubmitted?: (digest: string) => void }) => WalletAdapter;
  /** Signer for the Walrus `register_blob` transaction (wallet popup 1). Created only when uploading. */
  getWalrusSigner: () => Promise<Signer>;
  /** Required for encrypted uploads and decryption. */
  seal: SealAdapter | null;
  fetchBlob: BlobFetcher;
  /** Read-back attempts after upload; aggregators can take a few seconds to serve a new blob. */
  verifyAttempts?: number;
  verifyDelayMs?: number;
};

export type UploadInput = {
  file: { name: string; mimeType: string; bytes: Uint8Array };
  mode: EncryptionMode;
  epochs: number;
  ownerArcAddress: string | null;
  /** Additional recipients at creation time (the owner is always a member). Encrypted files only. */
  recipients?: string[];
  folderId?: string | null;
  onStage?: (event: UploadStageEvent) => void;
  signal?: AbortSignal;
};

export type RetrieveExpectations = {
  blobId?: string | null;
  storedDigest?: string | null;
  contentDigest?: string | null;
};

export type RetrievedFile = {
  bytes: Uint8Array;
  name: string;
  mimeType: string;
  encrypted: boolean;
  /** How the downloaded bytes were checked before being returned. */
  verifiedBy: "stored-digest" | "walrus-blob-id";
  file: RecipientFile;
};

/** Seal adapter decorator that keeps the last ciphertext, so the stored bytes can be digested. */
class RecordingSealAdapter implements SealAdapter {
  lastCiphertext: Uint8Array | null = null;
  constructor(private readonly inner: SealAdapter) {}
  async encrypt(plaintext: Uint8Array, options: SealEncryptOptions): Promise<SealEncryptResult> {
    const result = await this.inner.encrypt(plaintext, options);
    this.lastCiphertext = result.ciphertext;
    return result;
  }
  decrypt(ciphertext: Uint8Array, options: SealDecryptOptions) {
    return this.inner.decrypt(ciphertext, options);
  }
  decryptUnderRecipientFile(ciphertext: Uint8Array, options: SealDecryptUnderRecipientFileOptions) {
    return this.inner.decryptUnderRecipientFile(ciphertext, options);
  }
}

function newId(): string {
  return crypto.randomUUID();
}

export class MorseStorageAdapter {
  readonly #deps: MorseStorageDeps;
  #walrusClient: WalrusClient | null = null;

  constructor(deps: MorseStorageDeps) {
    this.#deps = deps;
  }

  get profile() {
    return this.#deps.profile;
  }

  walrusClient(): WalrusClient {
    this.#walrusClient ??= createProfileWalrusClient(this.#deps.profile, this.#deps.suiClient);
    return this.#walrusClient;
  }

  async #walrusWriter() {
    const { profile, suiClient } = this.#deps;
    const walrusSigner = await this.#deps.getWalrusSigner();
    return DefaultWalrusWriteAdapter.fromConfig(
      {
        network: profile.tier,
        suiClient,
        storageNodeClientOptions: { timeout: WALRUS_TIMEOUT_MS },
        // Browsers cannot open a connection to every storage node; the relay does the fan-out.
        uploadRelay: {
          host: profile.uploadRelayUrl,
          timeout: WALRUS_TIMEOUT_MS,
          sendTip: { max: profile.uploadRelayMaxTipMist },
        },
      },
      walrusSigner,
    );
  }

  #reader() {
    return RpcRecipientFilesReader.fromConfig(this.#deps.suiClient, { packageId: this.#deps.profile.morse.packageId });
  }

  async upload(input: UploadInput): Promise<UploadOutcome> {
    const { profile } = this.#deps;
    const emit = (event: UploadStageEvent) => input.onStage?.(event);
    try {
      emit({ stage: "preparing" });
      if (input.mode === "seal") {
        if (!profile.privateStorageSupported) {
          throw new StorageError("unavailable", profile.privateStorageUnsupportedReason ?? "Private storage is unavailable.");
        }
        if (!this.#deps.seal) {
          throw new StorageError("unavailable", "Seal is not configured, so the file cannot be encrypted.");
        }
      } else if (input.recipients?.length) {
        throw new StorageError(
          "validation",
          "Public files cannot be shared with access control: anyone with the blob ID can read them.",
        );
      }

      const id = newId();
      const contentDigest = await sha256Hex(input.file.bytes);
      const onChainName = opaqueOnChainName(id);
      const contentType = onChainContentType(input.mode, input.file.mimeType);
      const recipients = (input.recipients ?? []).map((address) => toSuiAddress(address));
      const wallet = this.#deps.createWallet({ onSubmitted: () => emit({ stage: "confirming" }) });
      const walrus = await this.#walrusWriter();
      const upload = { epochs: input.epochs, deletable: true, signal: input.signal };
      const onProgress = (event: { phase: string }) => {
        if (event.phase === "encrypting") emit({ stage: "encrypting" });
        else if (event.phase === "uploading") emit({ stage: "uploading" });
        else if (event.phase === "submitting") emit({ stage: "registering" });
      };

      let storedBytes: Uint8Array;
      let result: { digest: string; fileId: string; blobId: string; blobObjectId: string };
      let seal: ArciveFileRecord["seal"] = null;

      if (input.mode === "seal") {
        const { envelope } = await sealEnvelope(input.file);
        const recording = new RecordingSealAdapter(this.#deps.seal!);
        const encrypted = await uploadEncryptedRecipientFileFromBytes(wallet, profile.morse, {
          walrus,
          seal: recording,
          plaintext: envelope,
          recipients,
          name: onChainName,
          contentType,
          upload,
          signal: input.signal,
          onProgress,
        });
        if (!recording.lastCiphertext) {
          throw new StorageError("unknown", "Encryption finished without producing ciphertext.");
        }
        storedBytes = recording.lastCiphertext;
        result = encrypted;
        seal = {
          prefixHex: toHex(encrypted.sealIdPrefix),
          nonceHex: toHex(encrypted.sealNonce),
          packageId: profile.morse.originalPackageId ?? profile.morse.packageId,
        };
      } else {
        storedBytes = input.file.bytes;
        result = await uploadRecipientFileFromBytes(wallet, profile.morse, {
          walrus,
          bytes: input.file.bytes,
          recipients: [],
          name: onChainName,
          contentType,
          upload,
          signal: input.signal,
          onProgress,
        });
      }
      emit({ stage: "confirming" });

      const storedDigest = await sha256Hex(storedBytes);
      const storage = await this.readBlobStorage(result.blobObjectId).catch(() => null);

      emit({ stage: "verifying" });
      const verified = await this.#verifyReadBack(result.blobId, storedDigest, input.signal);

      const record: ArciveFileRecord = {
        id,
        network: profile.tier,
        provider: "morse",
        ownerSuiAddress: wallet.address,
        ownerArcAddress: input.ownerArcAddress?.toLowerCase() ?? null,
        name: input.file.name,
        mimeType: input.file.mimeType || "application/octet-stream",
        size: input.file.bytes.byteLength,
        morseFileId: result.fileId,
        walrusBlobId: result.blobId,
        walrusBlobObjectId: result.blobObjectId,
        contentDigest,
        storedDigest,
        txDigest: result.digest,
        uploadedAt: Date.now(),
        epochs: input.epochs,
        storageEndEpoch: storage?.endEpoch ?? null,
        storageExpiresAtMs: storage?.expiresAtMs ?? null,
        encryption: input.mode,
        seal,
        onChainName,
        folderId: input.folderId ?? null,
        recipients: recipients.filter((address) => address !== wallet.address),
        trashedAt: null,
        availability: verified ? "available" : "unverified",
        verifiedAt: verified ? Date.now() : null,
      };
      emit({ stage: "complete" });
      return { record, verified };
    } catch (error) {
      throw toStorageError(error);
    }
  }

  /** Reads the uploaded blob back from the aggregator and checks it against the stored digest. */
  async #verifyReadBack(blobId: string, storedDigest: string, signal?: AbortSignal): Promise<boolean> {
    const attempts = this.#deps.verifyAttempts ?? VERIFY_ATTEMPTS;
    const delay = this.#deps.verifyDelayMs ?? VERIFY_DELAY_MS;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      signal?.throwIfAborted();
      try {
        const bytes = await this.#deps.fetchBlob(blobId, signal);
        if ((await sha256Hex(bytes)) === storedDigest) return true;
        // A mismatch is not a propagation delay. Report it rather than retrying into a false success.
        throw new StorageError("integrity", "Walrus returned different bytes than were uploaded.");
      } catch (error) {
        if (error instanceof StorageError && error.code === "integrity") throw error;
        if (attempt < attempts - 1) await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
    return false;
  }

  /** Blob storage window from the Walrus `Blob` object, with an expiry time from the staking state. */
  async readBlobStorage(blobObjectId: string) {
    const { objects } = await this.#deps.suiClient.core.getObjects({ objectIds: [blobObjectId], include: { json: true } });
    const object = objects[0];
    if (!object || object instanceof Error) return null;
    const storage = parseWalrusBlobStorage((object as { json?: Record<string, unknown> | null }).json ?? {});
    if (!storage) return null;
    const staking = await this.walrusClient().stakingState();
    // Approximate: anchored to now / the current epoch start, never to first_epoch_start (see epochs.ts).
    const expiresAtMs = estimateEpochEndMs(epochClockFromStaking(staking), storage.endEpoch);
    return { ...storage, currentEpoch: staking.epoch, expiresAtMs };
  }

  async getFile(morseFileId: string): Promise<RecipientFile> {
    try {
      return await this.#reader().getRecipientFile(toRecipientFileId(morseFileId));
    } catch (error) {
      throw toStorageError(error);
    }
  }

  async getSealPrefix(morseFileId: string): Promise<Uint8Array | null> {
    try {
      return await this.#reader().getRecipientFileSealPrefix(toRecipientFileId(morseFileId));
    } catch (error) {
      throw toStorageError(error);
    }
  }

  /**
   * Downloads, verifies and (for encrypted files) decrypts a file. Never returns bytes that failed a
   * check: expired storage, missing blobs, digest or blob-ID mismatches, truncated content and denied
   * Seal access all throw a StorageError.
   */
  async retrieve(
    morseFileId: string,
    options: { expected?: RetrieveExpectations; sessionKey?: SessionKey | null; signal?: AbortSignal } = {},
  ): Promise<RetrievedFile> {
    try {
      const file = await this.getFile(morseFileId);
      const expected = options.expected ?? {};
      if (expected.blobId && expected.blobId !== file.blobId) {
        throw new StorageError("integrity", "The on-chain record points at a different blob than this file's index entry.");
      }

      if (file.blobObjectId) {
        const storage = await this.readBlobStorage(file.blobObjectId).catch(() => null);
        if (storage && storage.endEpoch <= storage.currentEpoch) {
          throw new StorageError(
            "storage-expired",
            `This file's Walrus storage ended at epoch ${storage.endEpoch} (current epoch ${storage.currentEpoch}).`,
          );
        }
      }

      let bytes: Uint8Array;
      try {
        bytes = await this.#deps.fetchBlob(file.blobId, options.signal);
      } catch (error) {
        const mapped = toStorageError(error);
        throw mapped.code === "unknown" ? new StorageError("blob-missing", mapped.message, undefined, { cause: error }) : mapped;
      }

      let verifiedBy: RetrievedFile["verifiedBy"];
      if (expected.storedDigest) {
        if ((await sha256Hex(bytes)) !== expected.storedDigest) {
          throw new StorageError("integrity", "The downloaded content does not match its recorded digest. It was not opened.");
        }
        verifiedBy = "stored-digest";
      } else {
        const { blobId } = await this.walrusClient().computeBlobMetadata({ bytes });
        if (blobId !== file.blobId) {
          throw new StorageError("integrity", "The downloaded content does not match its Walrus blob ID. It was not opened.");
        }
        verifiedBy = "walrus-blob-id";
      }

      const prefix = await this.getSealPrefix(morseFileId);
      if (!prefix) {
        if (expected.contentDigest && (await sha256Hex(bytes)) !== expected.contentDigest) {
          throw new StorageError("integrity", "The file content digest does not match.");
        }
        return { bytes, name: file.name, mimeType: file.contentType, encrypted: false, verifiedBy, file };
      }

      if (!this.#deps.seal) throw new StorageError("unavailable", "Seal is not configured, so this file cannot be decrypted.");
      if (!options.sessionKey) throw new StorageError("session-expired", "Sign in to Seal to decrypt this file.");
      if (options.sessionKey.isExpired()) throw new StorageError("session-expired", "Your Seal session expired.");

      const sealId = sealIdFromCiphertext(bytes, prefix, this.#deps.profile.morse.originalPackageId ?? this.#deps.profile.morse.packageId);
      const plaintext = await this.#deps.seal.decryptUnderRecipientFile(bytes, {
        fileId: file.id,
        sealId,
        sessionKey: options.sessionKey,
      });
      const { header, bytes: content } = await openEnvelope(plaintext);
      if (expected.contentDigest && header.sha256 !== expected.contentDigest) {
        throw new StorageError("integrity", "The decrypted file does not match the uploaded file's digest.");
      }
      return { bytes: content, name: header.name, mimeType: header.mimeType, encrypted: true, verifiedBy, file };
    } catch (error) {
      throw toStorageError(error);
    }
  }

  async addRecipient(morseFileId: string, recipient: string, signal?: AbortSignal) {
    try {
      return await addRecipient(this.#deps.createWallet({}), this.#deps.profile.morse, {
        fileId: toRecipientFileId(morseFileId),
        recipient: toSuiAddress(recipient),
        signal,
      });
    } catch (error) {
      throw toStorageError(error);
    }
  }

  async removeRecipient(morseFileId: string, recipient: string, signal?: AbortSignal) {
    try {
      return await removeRecipient(this.#deps.createWallet({}), this.#deps.profile.morse, {
        fileId: toRecipientFileId(morseFileId),
        recipient: toSuiAddress(recipient),
        signal,
      });
    } catch (error) {
      throw toStorageError(error);
    }
  }

  /** Deletes the Morse record. The Walrus blob follows its own lease (see buildDeleteBlobTransaction). */
  async deleteFile(morseFileId: string, signal?: AbortSignal) {
    try {
      return await deleteRecipientFile(this.#deps.createWallet({}), this.#deps.profile.morse, {
        fileId: toRecipientFileId(morseFileId),
        signal,
      });
    } catch (error) {
      throw toStorageError(error);
    }
  }
}

/**
 * Reads the Seal identity out of the ciphertext header and checks it is bound to the expected Morse
 * package and to the file's on-chain prefix. Key servers re-check all of this; failing early gives a
 * clear error instead of an opaque Seal rejection.
 */
export function sealIdFromCiphertext(ciphertext: Uint8Array, prefix: Uint8Array, packageId: string): SealId {
  let parsed: { id: string; packageId: string };
  try {
    parsed = EncryptedObject.parse(ciphertext);
  } catch (cause) {
    throw new StorageError("integrity", "The stored file is not a valid Seal ciphertext.", undefined, { cause });
  }
  if (normaliseId(parsed.packageId) !== normaliseId(packageId)) {
    throw new StorageError("integrity", "The ciphertext was encrypted for a different Seal policy package.");
  }
  const id = fromHex(parsed.id);
  if (id.length <= prefix.length || prefix.some((byte, i) => id[i] !== byte)) {
    throw new StorageError("integrity", "The ciphertext's Seal identity does not belong to this file.");
  }
  return id as SealId;
}

function normaliseId(id: string) {
  return id.toLowerCase().replace(/^0x0*/, "");
}
