/**
 * Central, typed network configuration for ARCIVE.
 *
 * ARCIVE spans two independent chains:
 *   - Arc (EVM), used for payments.
 *   - Sui, which hosts Walrus storage, Seal key policies and the ARCIVE file contract.
 *
 * Each chain is selected independently, because Arc Mainnet and Walrus/Sui Testnet are
 * different networks with different assets and must never be presented as one.
 *
 *   NEXT_PUBLIC_ARCIVE_NETWORK   "mainnet" | "testnet"   Profile that sets both chains (default: mainnet).
 *   NEXT_PUBLIC_ARC_NETWORK      "mainnet" | "testnet"   Optional per-chain override.
 *   NEXT_PUBLIC_SUI_NETWORK      "mainnet" | "testnet"   Optional per-chain override (also selects Walrus).
 *   NEXT_PUBLIC_ALLOW_MIXED_NETWORKS="true"              Required to run Arc and Sui on different tiers.
 *   NEXT_PUBLIC_ARC_RPC_URL, NEXT_PUBLIC_SUI_GRPC_URL, ... Optional endpoint overrides (see .env.example).
 *
 * Endpoints are the official public ones from the Sui, Walrus and Arc documentation. The public
 * Sui endpoints are rate-limited; production deployments should point NEXT_PUBLIC_SUI_GRPC_URL and
 * NEXT_PUBLIC_SUI_GRAPHQL_URL at a dedicated provider (https://docs.sui.io/develop/accessing-data/rpc-providers).
 *
 * Values that change on-chain (Walrus package IDs, storage prices, the WAL coin type) are NOT stored
 * here. They are read at runtime from the Walrus system object through the @mysten/walrus SDK.
 *
 * Note for Next.js: NEXT_PUBLIC_* variables are inlined at build time only when referenced literally,
 * so every variable below is read with a literal `process.env.NAME` expression.
 *
 * Runtime switch: the build profile is only the default. A user can switch the whole app (both chains
 * together, never mixed) between Testnet and Mainnet; the choice is kept in the `arcive-network` cookie so
 * browser code and server routes agree, and the page reloads so every client starts on the new network.
 * Per-chain and endpoint overrides from the environment apply only to the build profile's own tier.
 */

export type NetworkTier = "mainnet" | "testnet";

const TIERS: readonly NetworkTier[] = ["mainnet", "testnet"];

export type ArcNetworkConfig = {
  tier: NetworkTier;
  name: string;
  chainId: number;
  rpcUrl: string;
  explorerUrl: string;
  /**
   * Native gas currency on Arc. The Arc docs state: "Arc denominates all transaction fees in USDC,
   * the native gas token." The native balance is 18-decimal USDC, and `msg.value` in Solidity is
   * therefore denominated in 18-decimal USDC — not in a separate gas coin. The 6-decimal ERC-20
   * view below shares the same balance; the two decimals must not be mixed.
   */
  nativeCurrency: { name: string; symbol: string; decimals: 18 };
  /**
   * Official USDC ERC-20 interface. Documented by Arc as:
   * "Optional ERC-20 interface for interacting with the native USDC balance. Uses 6 decimals."
   * The same address is deployed on Mainnet and Testnet. Never invent or substitute this address.
   */
  usdcErc20: { address: `0x${string}`; decimals: 6 };
  /** Minimum base fee Arc accepts; lower maxFeePerGas values are silently dropped by the mempool. */
  minBaseFeeGwei: number;
  /** Optional faucet URL (testnet USDC via Circle). */
  faucetUrl?: string;
};

/** Canonical USDC address on Arc, documented at docs.arc.io/arc/references. Identical on both tiers. */
export const ARC_USDC_ADDRESS = "0x3600000000000000000000000000000000000000" as const satisfies `0x${string}`;

export type SuiNetworkConfig = {
  tier: NetworkTier;
  /** Wallet Standard chain identifier, passed to wallets when signing. */
  walletChain: `sui:${NetworkTier}`;
  /** gRPC (gRPC-web) full node endpoint. Sui public full nodes no longer serve JSON-RPC. */
  grpcUrl: string;
  /** GraphQL RPC endpoint, used for event and transaction history queries. */
  graphqlUrl: string;
  explorerUrl: string;
};

export type WalrusNetworkConfig = {
  tier: NetworkTier;
  /** Official Mysten-operated aggregator. Always tried first. */
  aggregatorUrl: string;
  /** Extra read-only aggregators tried in order when the official one fails. */
  fallbackAggregatorUrls: readonly string[];
  /** Official upload relay. Browsers upload through it instead of fanning out to ~100 storage nodes. */
  uploadRelayUrl: string;
  /** Upper bound on the relay tip, in MIST, the app will approve per upload. */
  uploadRelayMaxTipMist: number;
};

export type ArciveContractConfig = {
  /** Latest published ARCIVE (DecenDrive) package used for new calls. Empty if not deployed on this tier. */
  packageId: string;
  /**
   * Earlier package versions. On-chain objects keep the type of the package that defined them, so these
   * are still needed to find existing File and ShareInvitation objects.
   */
  legacyPackageIds: readonly string[];
};

export type ArciveNetworkConfig = {
  arc: ArcNetworkConfig;
  sui: SuiNetworkConfig;
  walrus: WalrusNetworkConfig;
  contract: ArciveContractConfig;
  /** True when Arc and Sui run on different tiers. Only allowed with NEXT_PUBLIC_ALLOW_MIXED_NETWORKS. */
  isMixed: boolean;
  /** Human-readable summary, e.g. "Arc Mainnet + Sui/Walrus Mainnet". */
  label: string;
};

const ARC_NETWORKS: Record<NetworkTier, ArcNetworkConfig> = {
  mainnet: {
    tier: "mainnet",
    name: "Arc Mainnet",
    chainId: 5042,
    rpcUrl: "https://rpc.mainnet.arc.io",
    explorerUrl: "https://explorer.arc.io",
    nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
    usdcErc20: { address: ARC_USDC_ADDRESS, decimals: 6 },
    minBaseFeeGwei: 20,
  },
  testnet: {
    tier: "testnet",
    name: "Arc Testnet",
    chainId: 5042002,
    rpcUrl: "https://rpc.testnet.arc.io",
    explorerUrl: "https://explorer.testnet.arc.io",
    nativeCurrency: { name: "USDC", symbol: "USDC", decimals: 18 },
    usdcErc20: { address: ARC_USDC_ADDRESS, decimals: 6 },
    minBaseFeeGwei: 20,
    faucetUrl: "https://faucet.circle.com",
  },
};

/**
 * Deployed ArciveMarketplace contract addresses.
 * Testnet address is populated after `forge script DeployArciveMarketplace` is run (see
 * docs/ARC-PAYMENTS.md). Mainnet is intentionally empty until an explicit, user-authorised deploy.
 * Never mix tiers: a mainnet contract address must never be used from a testnet session.
 */
const MARKETPLACE_ADDRESSES: Record<NetworkTier, `0x${string}` | ""> = {
  // Deployed 2026-12-12 from /deploy by 0xD4d3E342902766344075D06c94391e61A9bB7e60 (owner and fee recipient,
  // 0 bps); tx 0xbdd5fbe554566ff449447e814a92e40488d4210fbd12948af734c2ffc2690ac7, block 35977417. Runtime code
  // verified identical to lib/arc/marketplace-bytecode.ts.
  mainnet: "0xd62AC61231B0237F46A942fB6d16F56eA66394C9",
  // Deployed 2026-12-11 by 0xAdF0e91930C6dd4B3CB1B67701FC0e1961D24614; 0 bps fee; same owner / fee recipient.
  testnet: "0x6E4dB190Dc257FeF579C7a943224B3a6B8f85e39",
};

/** Blocks the default marketplace contracts were deployed in: no marketplace event can be older. */
const MARKETPLACE_DEPLOY_BLOCKS: Record<NetworkTier, bigint | null> = {
  mainnet: BigInt(35_977_417),
  testnet: BigInt(76_803_897),
};

/** The deployment block of `address` when it is the built-in contract for `tier`; null when unknown. */
export function getMarketplaceDeployBlock(tier: NetworkTier, address: string): bigint | null {
  return address.toLowerCase() === MARKETPLACE_ADDRESSES[tier].toLowerCase() ? MARKETPLACE_DEPLOY_BLOCKS[tier] : null;
}

export function getMarketplaceAddress(tier: NetworkTier): `0x${string}` | null {
  const fromEnv = (
    tier === "mainnet"
      ? process.env.NEXT_PUBLIC_ARCIVE_MARKETPLACE_MAINNET
      : process.env.NEXT_PUBLIC_ARCIVE_MARKETPLACE_TESTNET
  )?.trim();
  const fallback = MARKETPLACE_ADDRESSES[tier];
  const address = fromEnv || fallback;
  if (!address) return null;
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    throw new Error(`Invalid marketplace address for Arc ${tier}: ${address}`);
  }
  return address as `0x${string}`;
}

const SUI_NETWORKS: Record<NetworkTier, SuiNetworkConfig> = {
  mainnet: {
    tier: "mainnet",
    walletChain: "sui:mainnet",
    grpcUrl: "https://fullnode.mainnet.sui.io:443",
    graphqlUrl: "https://graphql.mainnet.sui.io/graphql",
    explorerUrl: "https://suiscan.xyz/mainnet",
  },
  testnet: {
    tier: "testnet",
    walletChain: "sui:testnet",
    grpcUrl: "https://fullnode.testnet.sui.io:443",
    graphqlUrl: "https://graphql.testnet.sui.io/graphql",
    explorerUrl: "https://suiscan.xyz/testnet",
  },
};

const WALRUS_NETWORKS: Record<NetworkTier, WalrusNetworkConfig> = {
  mainnet: {
    tier: "mainnet",
    aggregatorUrl: "https://aggregator.walrus-mainnet.walrus.space",
    // Community-operated aggregators, read-only, carried over from DecenDrive where they improved
    // retrieval of large blobs. Override with NEXT_PUBLIC_WALRUS_FALLBACK_AGGREGATORS (comma-separated).
    fallbackAggregatorUrls: [
      "https://aggregator.mainnet.walrus.mirai.cloud",
      "https://sui-walrus-mainnet-aggregator.bwarelabs.com",
      "https://walrus-aggregator.starduststaking.com",
      "https://walrus-mainnet-aggregator.nodeinfra.com",
    ],
    uploadRelayUrl: "https://upload-relay.mainnet.walrus.space",
    uploadRelayMaxTipMist: 150_000_000,
  },
  testnet: {
    tier: "testnet",
    aggregatorUrl: "https://aggregator.walrus-testnet.walrus.space",
    fallbackAggregatorUrls: [],
    uploadRelayUrl: "https://upload-relay.testnet.walrus.space",
    uploadRelayMaxTipMist: 150_000_000,
  },
};

/**
 * DecenDrive contract publishes. Mainnet IDs come from contracts/Published.toml and the existing
 * deployment; nothing has been published to Testnet yet.
 */
const CONTRACT_LEGACY_PACKAGES: Record<NetworkTier, readonly string[]> = {
  mainnet: [
    // v1 publish (original-id). Existing File objects carry this type.
    "0x96458b85b6b653a17ccf01f2c5691824e7177be2069d299737451ab657ead362",
    // Defines the ShareInvitation type and the share event types seen on Mainnet.
    "0xa7dda3a1ce40b323f45d7d349db78e661ac7918f200bebb70da82619e54a6a7f",
  ],
  testnet: [],
};

function parseTier(raw: string | undefined, variable: string): NetworkTier | undefined {
  const value = raw?.trim().toLowerCase();
  if (!value) {
    return undefined;
  }
  if ((TIERS as readonly string[]).includes(value)) {
    return value as NetworkTier;
  }
  throw new Error(`${variable} must be "mainnet" or "testnet" (got "${raw}").`);
}

function parseList(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

function stripTrailingSlash(url: string) {
  return url.replace(/\/+$/, "");
}

function capitalize(tier: NetworkTier) {
  return tier === "mainnet" ? "Mainnet" : "Testnet";
}

/** Cookie that carries the user's network choice to browser code and to server routes. */
export const NETWORK_COOKIE = "arcive-network";

/** The tier this deployment was built for (NEXT_PUBLIC_ARCIVE_NETWORK), used when the user has not chosen. */
export function getDefaultTier(): NetworkTier {
  return parseTier(process.env.NEXT_PUBLIC_ARCIVE_NETWORK, "NEXT_PUBLIC_ARCIVE_NETWORK") ?? "mainnet";
}

/** Parses a cookie value; anything other than "mainnet" / "testnet" means "no choice". */
export function tierFromCookieValue(raw: string | undefined | null): NetworkTier | null {
  const value = raw?.trim().toLowerCase();
  return value === "mainnet" || value === "testnet" ? value : null;
}

/**
 * Builds the configuration for a profile. With no argument this is the build profile, honouring the per-chain
 * and endpoint overrides in the environment. A runtime choice selects both chains on one tier; environment
 * overrides are applied only when that tier is the build profile, so a Testnet RPC override can never leak
 * into a Mainnet session (or the reverse).
 */
export function resolveNetworkConfig(choice?: NetworkTier): ArciveNetworkConfig {
  const buildProfile = getDefaultTier();
  const profile = choice ?? buildProfile;
  const envApplies = profile === buildProfile;
  const arcTier = (!choice && parseTier(process.env.NEXT_PUBLIC_ARC_NETWORK, "NEXT_PUBLIC_ARC_NETWORK")) || profile;
  const suiTier = (!choice && parseTier(process.env.NEXT_PUBLIC_SUI_NETWORK, "NEXT_PUBLIC_SUI_NETWORK")) || profile;
  const isMixed = arcTier !== suiTier;

  if (isMixed && process.env.NEXT_PUBLIC_ALLOW_MIXED_NETWORKS !== "true") {
    throw new Error(
      `Arc is set to ${arcTier} but Sui/Walrus is set to ${suiTier}. These are separate networks with separate ` +
        `assets. Use one tier for both, or set NEXT_PUBLIC_ALLOW_MIXED_NETWORKS=true to run them mixed on purpose.`,
    );
  }
  const env = (value: string | undefined) => (envApplies ? value?.trim() || undefined : undefined);

  const suiDefaults = SUI_NETWORKS[suiTier];
  const sui: SuiNetworkConfig = {
    ...suiDefaults,
    grpcUrl: stripTrailingSlash(env(process.env.NEXT_PUBLIC_SUI_GRPC_URL) || suiDefaults.grpcUrl),
    graphqlUrl: env(process.env.NEXT_PUBLIC_SUI_GRAPHQL_URL) || suiDefaults.graphqlUrl,
  };

  const walrusDefaults = WALRUS_NETWORKS[suiTier];
  const fallbackOverride = parseList(env(process.env.NEXT_PUBLIC_WALRUS_FALLBACK_AGGREGATORS));
  const walrus: WalrusNetworkConfig = {
    ...walrusDefaults,
    aggregatorUrl: stripTrailingSlash(env(process.env.NEXT_PUBLIC_WALRUS_AGGREGATOR_URL) || walrusDefaults.aggregatorUrl),
    fallbackAggregatorUrls: (fallbackOverride.length > 0 ? fallbackOverride : walrusDefaults.fallbackAggregatorUrls).map(
      stripTrailingSlash,
    ),
    uploadRelayUrl: stripTrailingSlash(env(process.env.NEXT_PUBLIC_WALRUS_UPLOAD_RELAY_URL) || walrusDefaults.uploadRelayUrl),
  };

  const contract: ArciveContractConfig = {
    packageId: env(process.env.NEXT_PUBLIC_DECENDRIVE_PACKAGE_ID) ?? "",
    legacyPackageIds: CONTRACT_LEGACY_PACKAGES[suiTier],
  };

  const arcDefaults = ARC_NETWORKS[arcTier];
  const arc: ArcNetworkConfig = {
    ...arcDefaults,
    rpcUrl: env(process.env.NEXT_PUBLIC_ARC_RPC_URL) || arcDefaults.rpcUrl,
  };
  const label = isMixed
    ? `${arc.name} + Sui/Walrus ${capitalize(suiTier)} (mixed)`
    : `${arc.name} + Sui/Walrus ${capitalize(suiTier)}`;

  return { arc, sui, walrus, contract, isMixed, label };
}

const byChoice = new Map<NetworkTier | "build", ArciveNetworkConfig>();

/** Configuration for an explicit runtime choice (or the build profile when the choice is null). */
export function getNetworkConfigFor(choice: NetworkTier | null): ArciveNetworkConfig {
  const key = choice && choice !== getDefaultTier() ? choice : "build";
  let config = byChoice.get(key);
  if (!config) {
    config = resolveNetworkConfig(key === "build" ? undefined : key);
    byChoice.set(key, config);
  }
  return config;
}

/** The user's network choice as seen by browser code (null on the server, or when nothing was chosen). */
export function readClientNetworkChoice(): NetworkTier | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|;\\s*)${NETWORK_COOKIE}=([^;]*)`));
  return tierFromCookieValue(match ? decodeURIComponent(match[1]) : null);
}

/**
 * The active network configuration. In the browser it follows the user's choice; during server rendering it is
 * the build profile (the root layout skips server rendering of the app when the two differ). API routes wrap their
 * work in `withRequestNetwork` (lib/config/request-network.ts), so everything they call sees the user's choice.
 */
export function getNetworkConfig(): ArciveNetworkConfig {
  if (typeof document === "undefined" && serverChoice) return getNetworkConfigFor(serverChoice());
  return getNetworkConfigFor(readClientNetworkChoice());
}

let serverChoice: (() => NetworkTier | null) | null = null;

/** Server only: lets lib/config/request-network.ts supply the current request's choice (request-scoped). */
export function registerServerNetworkChoice(resolve: () => NetworkTier | null) {
  serverChoice = resolve;
}
