import { normalizeStructTag, parseStructTag } from "@mysten/sui/utils";
import {
  MAINNET_WALRUS_PACKAGE_CONFIG,
  TESTNET_WALRUS_PACKAGE_CONFIG,
  WalrusClient,
} from "@mysten/walrus";

import { getNetworkConfig } from "@/lib/config/networks";
import { getSuiClient } from "@/lib/sui/client";

/**
 * Walrus network access shared by upload, download and storage-renewal code.
 *
 * Package and object IDs come from the @mysten/walrus SDK constants (which match
 * https://docs.wal.app/docs/network-reference) and from the on-chain system object, never from
 * hand-copied values, so a Walrus upgrade does not require an ARCIVE code change.
 */

const WALRUS_REQUEST_TIMEOUT_MS = 120_000;

export function getWalrusPackageConfig() {
  return getNetworkConfig().walrus.tier === "mainnet" ? MAINNET_WALRUS_PACKAGE_CONFIG : TESTNET_WALRUS_PACKAGE_CONFIG;
}

/**
 * A Walrus client for the active network.
 * `withUploadRelay` routes writes through the official upload relay, which browsers need because a
 * direct write opens connections to every storage node in the committee.
 */
export function createWalrusClient(options: { withUploadRelay?: boolean } = {}) {
  const { walrus } = getNetworkConfig();
  return new WalrusClient({
    network: walrus.tier,
    packageConfig: getWalrusPackageConfig(),
    suiClient: getSuiClient(),
    storageNodeClientOptions: { timeout: WALRUS_REQUEST_TIMEOUT_MS },
    ...(options.withUploadRelay
      ? {
          uploadRelay: {
            host: walrus.uploadRelayUrl,
            timeout: WALRUS_REQUEST_TIMEOUT_MS,
            // The relay requires a tip; this caps what the app will approve, in MIST.
            sendTip: { max: walrus.uploadRelayMaxTipMist },
          },
        }
      : {}),
  });
}

const walCoinTypePromises = new Map<string, Promise<string>>();

/**
 * The WAL coin type on the active network, read from chain: the Walrus package's
 * `staking::stake_with_pool` takes a `Coin<WAL>`. This is how the Walrus SDK resolves it, and it stays
 * correct across Testnet redeploys, where the WAL package ID changes.
 */
export function getWalCoinType(): Promise<string> {
  const tier = getNetworkConfig().walrus.tier;
  let promise = walCoinTypePromises.get(tier);
  if (!promise) {
    promise = resolveWalCoinType().catch((error) => {
      walCoinTypePromises.delete(tier);
      throw error;
    });
    walCoinTypePromises.set(tier, promise);
  }
  return promise;
}

async function resolveWalCoinType(): Promise<string> {
  const client = getSuiClient();
  const { object: system } = await client.core.getObject({ objectId: getWalrusPackageConfig().systemObjectId });
  const walrusPackageId = parseStructTag(system.type).address;
  const { function: stakeFn } = await client.core.getMoveFunction({
    packageId: walrusPackageId,
    moduleName: "staking",
    name: "stake_with_pool",
  });
  const coinParam = stakeFn.parameters[1];
  const coin = coinParam?.body.$kind === "datatype" ? coinParam.body.datatype : null;
  const wal = coin?.typeParameters[0];
  if (wal?.$kind !== "datatype") {
    throw new Error("Could not resolve the WAL coin type from the Walrus system package.");
  }
  return normalizeStructTag(wal.datatype.typeName);
}
