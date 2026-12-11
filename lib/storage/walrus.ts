import type { SuiGrpcClient } from "@mysten/sui/grpc";
import { MAINNET_WALRUS_PACKAGE_CONFIG, TESTNET_WALRUS_PACKAGE_CONFIG, WalrusClient } from "@mysten/walrus";

import type { StorageProfile } from "./profile";

export const WALRUS_TIMEOUT_MS = 120_000;

/** A Walrus client for the storage profile's network, optionally configured with the upload relay. */
export function createProfileWalrusClient(
  profile: StorageProfile,
  suiClient: SuiGrpcClient,
  options: { withUploadRelay?: boolean } = {},
) {
  return new WalrusClient({
    network: profile.tier,
    packageConfig: profile.tier === "mainnet" ? MAINNET_WALRUS_PACKAGE_CONFIG : TESTNET_WALRUS_PACKAGE_CONFIG,
    suiClient,
    storageNodeClientOptions: { timeout: WALRUS_TIMEOUT_MS },
    ...(options.withUploadRelay
      ? {
          uploadRelay: {
            host: profile.uploadRelayUrl,
            timeout: WALRUS_TIMEOUT_MS,
            sendTip: { max: profile.uploadRelayMaxTipMist },
          },
        }
      : {}),
  });
}

/** Browser blob reads go through the app's /api/blob proxy (aggregator failover, no CORS issues). */
export async function fetchBlobViaProxy(blobId: string, signal?: AbortSignal): Promise<Uint8Array> {
  const response = await fetch(`/api/blob?blobId=${encodeURIComponent(blobId)}`, { cache: "no-store", signal });
  if (response.status === 404) {
    throw Object.assign(new Error("Walrus has no data for this blob. It may have expired or been deleted."), {
      code: "blob-missing",
    });
  }
  if (!response.ok) {
    throw Object.assign(new Error("Walrus aggregators are not responding right now."), { code: "network" });
  }
  return new Uint8Array(await response.arrayBuffer());
}
