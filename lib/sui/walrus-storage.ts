import { Transaction } from "@mysten/sui/transactions";

import { assertWalBalance } from "@/lib/sui/wallet";
import { createWalrusClient } from "@/lib/sui/walrus-network";

/** Initial prepaid storage period on upload. */
export const WALRUS_INITIAL_EPOCHS = 5;

/** Epochs added on each auto-renewal. */
export const WALRUS_EXTEND_EPOCHS = 5;

/** Renew when this many epochs or fewer remain. */
export const WALRUS_RENEWAL_BUFFER_EPOCHS = 2;

export type WalrusEpochInfo = {
  currentEpoch: number;
  /** Approximate epoch length in milliseconds (from on-chain staking state). */
  epochDurationMs: number;
  /** Walrus epoch 0 start (ms since epoch), used for exact expiry timestamps. */
  firstEpochStartMs: number;
};

export type WalrusBlobStorage = {
  startEpoch: number;
  endEpoch: number;
  storageSize: number;
};

function getWalrusClient() {
  return createWalrusClient();
}

/** Parse nested Walrus `Storage` fields from a Sui object content payload. */
export function parseWalrusBlobStorage(fields: Record<string, unknown>): WalrusBlobStorage | null {
  const storage = fields["storage"] as Record<string, unknown> | undefined;
  const storageFields = (storage?.fields ?? storage) as Record<string, unknown> | undefined;
  if (!storageFields) {
    return null;
  }

  const endEpoch = Number(storageFields["end_epoch"] ?? storageFields["endEpoch"]);
  const startEpoch = Number(storageFields["start_epoch"] ?? storageFields["startEpoch"]);
  const storageSize = Number(storageFields["storage_size"] ?? storageFields["storageSize"]);

  if (!Number.isFinite(endEpoch) || endEpoch <= 0) {
    return null;
  }

  return {
    startEpoch: Number.isFinite(startEpoch) ? startEpoch : 0,
    endEpoch,
    storageSize: Number.isFinite(storageSize) && storageSize > 0 ? storageSize : 0,
  };
}

export async function fetchWalrusEpochInfo(): Promise<WalrusEpochInfo> {
  const walrusClient = getWalrusClient();
  const staking = await walrusClient.stakingState();
  const epochDurationMs = Number(staking.epoch_duration);
  const firstEpochStartMs = Number(staking.first_epoch_start);
  const fallbackEpochMs = 14 * 24 * 60 * 60 * 1000;
  return {
    currentEpoch: staking.epoch,
    epochDurationMs: Number.isFinite(epochDurationMs) && epochDurationMs > 0 ? epochDurationMs : fallbackEpochMs,
    firstEpochStartMs:
      Number.isFinite(firstEpochStartMs) && firstEpochStartMs > 0 ? firstEpochStartMs : Date.now(),
  };
}

export function epochsUntilExpiry(endEpoch: number, currentEpoch: number) {
  return Math.max(0, endEpoch - currentEpoch);
}

export function shouldRenewWalrusStorage(
  endEpoch: number,
  currentEpoch: number,
  bufferEpochs = WALRUS_RENEWAL_BUFFER_EPOCHS,
) {
  return epochsUntilExpiry(endEpoch, currentEpoch) <= bufferEpochs;
}

/** Walrus prices storage per 1 MiB of encoded size (`BYTES_PER_UNIT_SIZE` in the Walrus contracts and SDK). */
const WALRUS_BYTES_PER_STORAGE_UNIT = 1024 * 1024;

export type BlobSizeForPricing = {
  /** On-chain `storage.storage_size`: the encoded size Walrus already reserved. Preferred. */
  encodedSize?: number;
  /** Original file size, used only when the encoded size is unknown. */
  unencodedSize?: number;
};

/**
 * Live WAL cost (in FROST) to extend the given blobs by `epochs`, priced from the Walrus system object.
 *
 * An extension pays storage only (no write fee) for the size already reserved on-chain. That size is
 * already encoded, so it is priced directly; passing it to `WalrusClient.storageCost`, which encodes its
 * input again, would overstate the cost.
 */
export async function estimateWalMistForBlobExtensions(
  blobs: BlobSizeForPricing[],
  epochs: number,
): Promise<bigint> {
  if (blobs.length === 0 || epochs <= 0) {
    return 0n;
  }

  const walrusClient = getWalrusClient();
  const system = await walrusClient.systemState();
  const pricePerUnitPerEpoch = BigInt(system.storage_price_per_unit_size);

  let totalMist = 0n;
  for (const blob of blobs) {
    if (blob.encodedSize && blob.encodedSize > 0) {
      const units = BigInt(Math.ceil(blob.encodedSize / WALRUS_BYTES_PER_STORAGE_UNIT));
      totalMist += units * pricePerUnitPerEpoch * BigInt(epochs);
    } else {
      // Unknown reservation: let the SDK encode the original size (storage part only).
      const { storageCost } = await walrusClient.storageCost(Math.max(1, blob.unencodedSize ?? 1), epochs);
      totalMist += storageCost;
    }
  }
  return totalMist;
}

/** Live WAL cost (in FROST) to store a new blob of `unencodedSize` bytes for `epochs`: storage plus write fee. */
export async function estimateWalMistForUpload(unencodedSize: number, epochs = WALRUS_INITIAL_EPOCHS): Promise<bigint> {
  const { totalCost } = await getWalrusClient().storageCost(Math.max(1, unencodedSize), epochs);
  return totalCost;
}

/** Throws InsufficientWalError when the wallet cannot pay for the extension. No swap is attempted. */
export async function assertWalBalanceForExtensions(address: string, requiredWalMist: bigint) {
  await assertWalBalance(address, requiredWalMist, "renew Walrus storage");
}

/** Batch-extend multiple Walrus blobs in a single wallet transaction. */
export async function buildExtendBlobsTransaction(
  blobObjectIds: string[],
  epochs: number,
): Promise<Transaction> {
  const unique = [...new Set(blobObjectIds)].filter(Boolean);
  if (unique.length === 0) {
    throw new Error("No Walrus blobs to extend.");
  }
  if (epochs <= 0) {
    throw new Error("Extension epochs must be positive.");
  }

  const walrusClient = getWalrusClient();
  const tx = new Transaction();
  for (const blobObjectId of unique) {
    await walrusClient.extendBlobTransaction({
      blobObjectId,
      epochs,
      transaction: tx,
    });
  }
  return tx;
}
