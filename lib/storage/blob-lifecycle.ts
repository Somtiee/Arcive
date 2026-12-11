import type { SuiGrpcClient } from "@mysten/sui/grpc";
import { Transaction } from "@mysten/sui/transactions";

import type { StorageProfile } from "./profile";
import { createProfileWalrusClient } from "./walrus";

/**
 * Walrus blob lifecycle for files uploaded through Morse. Morse records the blob but leaves the Walrus
 * `Blob` object owned by the uploader, so renewal and deletion are ordinary Walrus transactions signed
 * by the owner. Costs are priced live; ARCIVE never swaps tokens to pay for them.
 */

export async function quoteExtension(profile: StorageProfile, suiClient: SuiGrpcClient, encodedSize: number, epochs: number) {
  const walrus = createProfileWalrusClient(profile, suiClient);
  const system = await walrus.systemState();
  const units = BigInt(Math.max(1, Math.ceil(encodedSize / (1024 * 1024))));
  return units * BigInt(system.storage_price_per_unit_size) * BigInt(epochs);
}

export function buildExtendTransaction(profile: StorageProfile, suiClient: SuiGrpcClient, blobObjectId: string, epochs: number) {
  if (!Number.isInteger(epochs) || epochs <= 0) throw new Error("Extension epochs must be a positive whole number.");
  const transaction = new Transaction();
  transaction.add(createProfileWalrusClient(profile, suiClient).extendBlob({ blobObjectId, epochs }));
  return transaction;
}

export function buildDeleteBlobTransaction(profile: StorageProfile, suiClient: SuiGrpcClient, blobObjectId: string, owner: string) {
  return createProfileWalrusClient(profile, suiClient).deleteBlobTransaction({ blobObjectId, owner });
}
