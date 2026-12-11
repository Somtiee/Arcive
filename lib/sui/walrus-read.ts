import { getNetworkConfig } from "@/lib/config/networks";

/**
 * Walrus reads. Lightweight on purpose (no @mysten/walrus import), so server routes and parsers can
 * build blob URLs without pulling in the Walrus WASM encoder.
 */

/** Public aggregator URL for a Walrus blob on the active network. The blob holds ciphertext only. */
export function walrusBlobUrl(blobId: string): string {
  return `${getNetworkConfig().walrus.aggregatorUrl}/v1/blobs/${blobId}`;
}

/**
 * Downloads an encrypted blob through the app's /api/blob proxy, which fails over across the
 * configured aggregators and avoids browser CORS limits.
 */
export async function fetchEncryptedBlob(blobId: string, options: { notFoundMessage: string }): Promise<Uint8Array> {
  const response = await fetch(`/api/blob?blobId=${encodeURIComponent(blobId)}`, { cache: "no-store" });
  if (!response.ok) {
    if (response.status === 404) {
      throw new Error(options.notFoundMessage);
    }
    throw new Error("Walrus storage is busy right now. Please try again in a moment.");
  }
  return new Uint8Array(await response.arrayBuffer());
}
