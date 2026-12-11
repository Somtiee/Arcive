/**
 * Wagmi configuration for the Arc EVM wallet, the primary ARCIVE identity.
 *
 * Arc chain definitions are built from the central network config (see lib/config/networks.ts).
 * Both Arc Mainnet and Arc Testnet are always registered so the wallet can report which network
 * it is on and ARCIVE can detect wrong-network states, even when the app is configured for only
 * one of them.
 *
 * The injected connector covers every EIP-1193 provider the user has installed, including
 * MetaMask, Rabby, and any other browser extension that conforms to the standard.
 */

import { http } from "wagmi";
import { createConfig } from "wagmi";
import { injected } from "wagmi/connectors/injected";
import { metaMask } from "wagmi/connectors/metaMask";
import { defineChain } from "viem";

import { getNetworkConfig, type ArcNetworkConfig } from "@/lib/config/networks";

// Arc's native gas token is USDC itself (see docs.arc.io: "Arc denominates all transaction fees in
// USDC, the native gas token"). The native balance uses 18 decimals; the 6-decimal ERC-20 interface
// at ARC_USDC_ADDRESS is a view of the SAME balance and must not be mixed with it.
function toViemChain(c: ArcNetworkConfig) {
  return defineChain({
    id: c.chainId,
    name: c.name,
    nativeCurrency: { name: "USD Coin", symbol: "USDC", decimals: 18 },
    rpcUrls: {
      default: { http: [c.rpcUrl] },
    },
    blockExplorers: {
      default: { name: "Arc Explorer", url: c.explorerUrl },
    },
    testnet: c.tier === "testnet",
  });
}

export const ARC_MAINNET = defineChain({
  id: 5042,
  name: "Arc Mainnet",
  nativeCurrency: { name: "USD Coin", symbol: "USDC", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.mainnet.arc.io"] } },
  blockExplorers: { default: { name: "Arc Explorer", url: "https://explorer.arc.io" } },
});

export const ARC_TESTNET = defineChain({
  id: 5042002,
  name: "Arc Testnet",
  nativeCurrency: { name: "USD Coin", symbol: "USDC", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.testnet.arc.io"] } },
  blockExplorers: { default: { name: "Arc Explorer", url: "https://explorer.testnet.arc.io" } },
  testnet: true,
});

export const ARC_CHAINS = [ARC_MAINNET, ARC_TESTNET] as const;

export const ARC_SUPPORTED_CHAIN_IDS = new Set<number>([ARC_MAINNET.id, ARC_TESTNET.id]);

/** True for chain IDs ARCIVE recognises (either Arc tier). */
export function isSupportedArcChainId(chainId: number | undefined): chainId is 5042 | 5042002 {
  return chainId !== undefined && ARC_SUPPORTED_CHAIN_IDS.has(chainId);
}

/** The Arc chain the app is currently configured for. */
export function getConfiguredArcChain() {
  const active = getNetworkConfig().arc;
  return toViemChain(active);
}

let cachedConfig: ReturnType<typeof createConfig> | null = null;

export function getWagmiConfig() {
  if (cachedConfig) return cachedConfig;
  const active = getNetworkConfig().arc;
  cachedConfig = createConfig({
    chains: [ARC_MAINNET, ARC_TESTNET],
    connectors: [
      injected({ shimDisconnect: true }),
      metaMask({ dappMetadata: { name: "ARCIVE", url: typeof window === "undefined" ? "https://arcive.app" : window.location.origin } }),
    ],
    transports: {
      [ARC_MAINNET.id]: http(
        active.tier === "mainnet" ? active.rpcUrl : ARC_MAINNET.rpcUrls.default.http[0],
      ),
      [ARC_TESTNET.id]: http(
        active.tier === "testnet" ? active.rpcUrl : ARC_TESTNET.rpcUrls.default.http[0],
      ),
    },
    ssr: true,
  });
  return cachedConfig;
}
