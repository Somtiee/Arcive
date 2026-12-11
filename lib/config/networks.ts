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
 */

export type NetworkTier = "mainnet" | "testnet";

const TIERS: readonly NetworkTier[] = ["mainnet", "testnet"];

export type ArcNetworkConfig = {
  tier: NetworkTier;
  name: string;
  chainId: number;
  rpcUrl: string;
  explorerUrl: string;
};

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

export type SealNetworkConfig = {
  /** Key-server object IDs. Mainnet servers are commercial and require credentials. */
  keyServerObjectIds: readonly string[];
  /** Aggregator URL for committee-mode key servers (required by Seal for committee mode). */
  aggregatorUrl?: string;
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
  seal: SealNetworkConfig;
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
  },
  testnet: {
    tier: "testnet",
    name: "Arc Testnet",
    chainId: 5042002,
    rpcUrl: "https://rpc.testnet.arc.io",
    explorerUrl: "https://explorer.testnet.arc.io",
  },
};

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

export function resolveNetworkConfig(): ArciveNetworkConfig {
  const profile = parseTier(process.env.NEXT_PUBLIC_ARCIVE_NETWORK, "NEXT_PUBLIC_ARCIVE_NETWORK") ?? "mainnet";
  const arcTier = parseTier(process.env.NEXT_PUBLIC_ARC_NETWORK, "NEXT_PUBLIC_ARC_NETWORK") ?? profile;
  const suiTier = parseTier(process.env.NEXT_PUBLIC_SUI_NETWORK, "NEXT_PUBLIC_SUI_NETWORK") ?? profile;
  const isMixed = arcTier !== suiTier;

  if (isMixed && process.env.NEXT_PUBLIC_ALLOW_MIXED_NETWORKS !== "true") {
    throw new Error(
      `Arc is set to ${arcTier} but Sui/Walrus is set to ${suiTier}. These are separate networks with separate ` +
        `assets. Use one tier for both, or set NEXT_PUBLIC_ALLOW_MIXED_NETWORKS=true to run them mixed on purpose.`,
    );
  }

  const suiDefaults = SUI_NETWORKS[suiTier];
  const sui: SuiNetworkConfig = {
    ...suiDefaults,
    grpcUrl: stripTrailingSlash(process.env.NEXT_PUBLIC_SUI_GRPC_URL?.trim() || suiDefaults.grpcUrl),
    graphqlUrl: process.env.NEXT_PUBLIC_SUI_GRAPHQL_URL?.trim() || suiDefaults.graphqlUrl,
  };

  const walrusDefaults = WALRUS_NETWORKS[suiTier];
  const fallbackOverride = parseList(process.env.NEXT_PUBLIC_WALRUS_FALLBACK_AGGREGATORS);
  const walrus: WalrusNetworkConfig = {
    ...walrusDefaults,
    aggregatorUrl: stripTrailingSlash(
      process.env.NEXT_PUBLIC_WALRUS_AGGREGATOR_URL?.trim() || walrusDefaults.aggregatorUrl,
    ),
    fallbackAggregatorUrls: (fallbackOverride.length > 0 ? fallbackOverride : walrusDefaults.fallbackAggregatorUrls).map(
      stripTrailingSlash,
    ),
    uploadRelayUrl: stripTrailingSlash(
      process.env.NEXT_PUBLIC_WALRUS_UPLOAD_RELAY_URL?.trim() || walrusDefaults.uploadRelayUrl,
    ),
  };

  const seal: SealNetworkConfig = {
    keyServerObjectIds: parseList(process.env.NEXT_PUBLIC_SEAL_KEY_SERVER_IDS),
    aggregatorUrl: process.env.NEXT_PUBLIC_SEAL_AGGREGATOR_URL?.trim() || undefined,
  };

  const contract: ArciveContractConfig = {
    packageId: process.env.NEXT_PUBLIC_DECENDRIVE_PACKAGE_ID?.trim() ?? "",
    legacyPackageIds: CONTRACT_LEGACY_PACKAGES[suiTier],
  };

  const arcDefaults = ARC_NETWORKS[arcTier];
  const arc: ArcNetworkConfig = {
    ...arcDefaults,
    rpcUrl: process.env.NEXT_PUBLIC_ARC_RPC_URL?.trim() || arcDefaults.rpcUrl,
  };
  const label = isMixed
    ? `${arc.name} + Sui/Walrus ${capitalize(suiTier)} (mixed)`
    : `${arc.name} + Sui/Walrus ${capitalize(suiTier)}`;

  return { arc, sui, walrus, seal, contract, isMixed, label };
}

let cached: ArciveNetworkConfig | null = null;

/** The active network configuration. Resolved once per process (or browser session). */
export function getNetworkConfig(): ArciveNetworkConfig {
  if (!cached) {
    cached = resolveNetworkConfig();
  }
  return cached;
}
