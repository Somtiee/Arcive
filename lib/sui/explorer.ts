import { getNetworkConfig } from "@/lib/config/networks";

/** Sui explorer links for on-chain proof, on the configured Sui network. */

function explorerBase() {
  return getNetworkConfig().sui.explorerUrl;
}

export function suiTxExplorerUrl(digest: string) {
  return `${explorerBase()}/tx/${digest}`;
}

export function suiObjectExplorerUrl(objectId: string) {
  return `${explorerBase()}/object/${objectId}`;
}

export function suiAccountExplorerUrl(address: string) {
  return `${explorerBase()}/account/${address}`;
}

export function shortenTxDigest(digest: string, head = 8, tail = 6) {
  if (digest.length <= head + tail + 1) {
    return digest;
  }
  return `${digest.slice(0, head)}…${digest.slice(-tail)}`;
}
