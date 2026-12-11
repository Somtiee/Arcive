import { Transaction } from "@mysten/sui/transactions";
import { isValidSuiAddress } from "@mysten/sui/utils";
import type { WalrusClient } from "@mysten/walrus";

import { appendRegisterFileCall } from "./contract";
import { appendTreasuryFee, calculateDynamicFeeSui } from "./fees";
import { assertWalBalance, getWALBalance } from "./wallet";
import { createWalrusClient } from "./walrus-network";
import { walrusBlobUrl } from "./walrus-read";
import { WALRUS_INITIAL_EPOCHS, estimateWalMistForUpload } from "./walrus-storage";

/**
 * Walrus write path: encode, register (with the app fee and the DecenDrive `File` row), upload slivers
 * through the official upload relay, then certify.
 *
 * Storage is paid in WAL from the user's own wallet. ARCIVE does not swap SUI for WAL: when the wallet is
 * short, the flow stops with InsufficientWalError before anything is signed.
 *
 * Encryption lives in ./encryption, reads in ./walrus-read.
 */

const WALRUS_REQUEST_TIMEOUT_MS = 120_000;
const WALRUS_UPLOAD_RETRY_ATTEMPTS = 3;
const WALRUS_RETRY_BASE_DELAY_MS = 1200;

export type WalletExecutor = {
  address: string;
  executeTransaction: (transaction: Transaction) => Promise<{ digest: string }>;
};

type PreparedWalrusUpload = {
  blobId: string;
  proof: string;
  unencodedSize: number;
  _flow: ReturnType<WalrusClient["writeBlobFlow"]>;
};

type RegisterMetadata = {
  name: string;
  size: number;
  mimeType: string;
  owner: string;
  expiresAtEpoch?: number;
  encryptionKeyHash: string;
  upload: PreparedWalrusUpload;
};

export type UploadedFileRecord = {
  name: string;
  size: number;
  date: string;
  blobId: string;
  walrusUrl: string;
  digest: string;
};

export { calculateDynamicFeeSui, calculateShareFeeSui, toPremiumFeeLabel } from "./fees";

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableWalrusError(error: unknown) {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  return (
    message.includes("timeout") ||
    message.includes("timed out") ||
    message.includes("failed to fetch") ||
    message.includes("network") ||
    message.includes("429") ||
    message.includes("503") ||
    message.includes("blob object not found") ||
    message.includes("transaction effects")
  );
}

async function withWalrusRetry<T>(run: () => Promise<T>): Promise<{ value: T } | { error: unknown }> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt < WALRUS_UPLOAD_RETRY_ATTEMPTS; attempt += 1) {
    try {
      return { value: await run() };
    } catch (error) {
      lastError = error;
      if (attempt < WALRUS_UPLOAD_RETRY_ATTEMPTS - 1 && isRetryableWalrusError(error)) {
        await delay(WALRUS_RETRY_BASE_DELAY_MS * (attempt + 1));
        continue;
      }
      break;
    }
  }
  return { error: lastError };
}

function errorDetail(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

/**
 * Live WAL cost (FROST) of storing each payload as its own blob for the initial period. Summed per blob
 * because every blob carries fixed encoding overhead, so cost is not linear in total size.
 */
export async function estimateWalMistForUploads(payloadSizesBytes: number[]): Promise<bigint> {
  const costs = await Promise.all(
    payloadSizesBytes.map((size) => estimateWalMistForUpload(size, WALRUS_INITIAL_EPOCHS)),
  );
  return costs.reduce((total, cost) => total + cost, 0n);
}

/** WAL needed for the given payloads next to the wallet's WAL balance. */
export async function checkWalBalanceForUploads(address: string, payloadSizesBytes: number[]) {
  const [requiredWalMist, balance] = await Promise.all([
    estimateWalMistForUploads(payloadSizesBytes),
    getWALBalance(address),
  ]);
  return {
    requiredWalMist,
    balanceWalMist: balance.totalMist,
    hasEnoughWal: balance.totalMist >= requiredWalMist,
  };
}

/** Throws InsufficientWalError when the wallet cannot pay for storing the payloads. Never swaps. */
export async function assertWalBalanceForUploads(address: string, payloadSizesBytes: number[]) {
  const requiredWalMist = await estimateWalMistForUploads(payloadSizesBytes);
  await assertWalBalance(address, requiredWalMist, "store these files on Walrus");
}

export async function uploadToWalrus(encryptedBlob: Uint8Array): Promise<PreparedWalrusUpload> {
  const flow = createWalrusClient({ withUploadRelay: true }).writeBlobFlow({ blob: encryptedBlob });
  const result = await withWalrusRetry(() => flow.encode());
  if ("error" in result) {
    throw result.error instanceof Error
      ? result.error
      : new Error("Could not prepare upload payload for decentralized storage.");
  }

  return {
    blobId: result.value.blobId,
    proof: result.value.rootHash,
    unencodedSize: result.value.unencodedSize,
    _flow: flow,
  };
}

/** Upload the registered slivers and certify the blob. Certification is required for the blob to be readable. */
async function uploadAndCertify(
  wallet: WalletExecutor,
  upload: PreparedWalrusUpload,
  registerDigest: string,
  labels: { upload: string; certify: string },
) {
  const uploaded = await withWalrusRetry(() =>
    upload._flow.upload({
      digest: registerDigest,
      signal: AbortSignal.timeout(WALRUS_REQUEST_TIMEOUT_MS),
    }),
  );
  if ("error" in uploaded) {
    throw new Error(`${labels.upload} ${errorDetail(uploaded.error, "Unknown upload error.")}`);
  }

  // Without certification the blob is only registered and partially stored, which produced
  // unreadable "ghost" files before. Certify succeeds only once enough storage nodes confirmed.
  const certified = await withWalrusRetry(() => wallet.executeTransaction(upload._flow.certify()));
  if ("error" in certified) {
    throw new Error(`${labels.certify} ${errorDetail(certified.error, "Unknown certification error.")}`);
  }

  return uploaded.value;
}

export async function registerFileOnSui(wallet: WalletExecutor, blobId: string, metadata: RegisterMetadata) {
  if (!isValidSuiAddress(wallet.address)) {
    throw new Error("Wallet address is required for on-chain registration.");
  }

  const treasuryFeeSui = calculateDynamicFeeSui(metadata.size);
  const owner = metadata.owner || wallet.address;
  const registerTx = metadata.upload._flow.register({
    owner,
    // Deletable blobs can be permanently removed on-chain later (owner-signed delete).
    deletable: true,
    epochs: WALRUS_INITIAL_EPOCHS,
    attributes: {
      filename: metadata.name,
      mimeType: metadata.mimeType,
      size: String(metadata.size),
      owner,
      blobId,
      expirationEpoch: metadata.expiresAtEpoch ? String(metadata.expiresAtEpoch) : "none",
      uploadedAt: String(Date.now()),
      encryptionKeyHash: metadata.encryptionKeyHash,
      walrusProof: metadata.upload.proof,
    },
  });

  await appendTreasuryFee(registerTx, treasuryFeeSui);
  appendRegisterFileCall(registerTx, {
    blobId,
    size: metadata.size,
    uploadedAt: Date.now(),
    encryptionKeyHash: metadata.encryptionKeyHash,
  });

  const registerResult = await wallet.executeTransaction(registerTx);
  const uploaded = await uploadAndCertify(wallet, metadata.upload, registerResult.digest, {
    upload: "Decentralized upload timed out after retries.",
    certify: "Upload could not be certified on Walrus, so the file would not be retrievable.",
  });

  const walrusUrl = walrusBlobUrl(uploaded.blobId);
  return {
    digest: registerResult.digest,
    blobId: uploaded.blobId,
    proof: uploaded.certificate,
    walrusLink: walrusUrl,
    uploadedFile: {
      name: metadata.name,
      size: metadata.size,
      date: new Date().toISOString(),
      blobId: uploaded.blobId,
      walrusUrl,
      digest: registerResult.digest,
    } satisfies UploadedFileRecord,
  };
}

/** Store small encrypted payloads (e.g. the drive layout manifest) on Walrus without a DecenDrive File row. */
export async function persistEncryptedBytesToWalrus(
  wallet: WalletExecutor,
  encryptedBlob: Uint8Array,
  meta: { label: string; size: number },
) {
  await assertWalBalanceForUploads(wallet.address, [encryptedBlob.byteLength]);
  const walrusUpload = await uploadToWalrus(encryptedBlob);

  const registerTx = walrusUpload._flow.register({
    owner: wallet.address,
    deletable: true,
    epochs: WALRUS_INITIAL_EPOCHS,
    attributes: {
      filename: `decendrive-${meta.label}.json`,
      mimeType: "application/octet-stream",
      size: String(meta.size),
      owner: wallet.address,
      blobId: walrusUpload.blobId,
      uploadedAt: String(Date.now()),
      purpose: meta.label,
      walrusProof: walrusUpload.proof,
    },
  });

  const registerResult = await wallet.executeTransaction(registerTx);
  const uploaded = await uploadAndCertify(wallet, walrusUpload, registerResult.digest, {
    upload: `Blob object not found in transaction effects for transaction (${registerResult.digest}).`,
    certify: "Drive layout blob could not be certified on Walrus.",
  });

  return {
    digest: registerResult.digest,
    blobId: uploaded.blobId,
    walrusLink: walrusBlobUrl(uploaded.blobId),
  };
}

/**
 * Owner-signed transaction that permanently deletes a deletable blob from Walrus, reclaiming its storage.
 * Only blobs registered as deletable (every upload since deletable registration was added) qualify.
 */
export function buildDeleteBlobTransaction(blobObjectId: string, owner: string): Transaction {
  return createWalrusClient().deleteBlobTransaction({ blobObjectId, owner });
}
