import { getNetworkConfig, type ArcNetworkConfig } from "@/lib/config/networks";

/**
 * Arc (EVM) access. ARCIVE will use Arc for payments; the marketplace is not built yet, so this is
 * deliberately read-only and dependency-free: it proves the configured Arc endpoint is the chain the
 * config says it is. Add an EVM library (e.g. viem) here when payment flows are implemented, and keep
 * all Arc access behind this module.
 */

export function getArcConfig(): ArcNetworkConfig {
  return getNetworkConfig().arc;
}

export class ArcRpcError extends Error {
  constructor(
    readonly method: string,
    detail: string,
  ) {
    super(`Arc RPC ${method} failed: ${detail}`);
    this.name = "ArcRpcError";
  }
}

let requestId = 0;

async function arcRpc<T>(method: string, params: unknown[] = [], signal?: AbortSignal): Promise<T> {
  const response = await fetch(getArcConfig().rpcUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++requestId, method, params }),
    signal,
  });
  if (!response.ok) {
    throw new ArcRpcError(method, `HTTP ${response.status}`);
  }
  const body = (await response.json()) as { result?: T; error?: { message?: string } };
  if (body.error) {
    throw new ArcRpcError(method, body.error.message ?? "unknown error");
  }
  return body.result as T;
}

/** Chain ID reported by the Arc RPC endpoint. */
export async function getArcChainId(signal?: AbortSignal): Promise<number> {
  return Number.parseInt(await arcRpc<string>("eth_chainId", [], signal), 16);
}

export async function getArcBlockNumber(signal?: AbortSignal): Promise<bigint> {
  return BigInt(await arcRpc<string>("eth_blockNumber", [], signal));
}

/**
 * Confirms the RPC endpoint serves the configured chain. A mismatch means the RPC URL override points at
 * a different network than NEXT_PUBLIC_ARC_NETWORK, which must never be ignored for payments.
 */
export async function checkArcConnection(signal?: AbortSignal) {
  const config = getArcConfig();
  const [chainId, blockNumber] = await Promise.all([getArcChainId(signal), getArcBlockNumber(signal)]);
  return { network: config.name, expectedChainId: config.chainId, chainId, matches: chainId === config.chainId, blockNumber };
}

export function arcTxExplorerUrl(hash: string) {
  return `${getArcConfig().explorerUrl}/tx/${hash}`;
}

export function arcAddressExplorerUrl(address: string) {
  return `${getArcConfig().explorerUrl}/address/${address}`;
}
