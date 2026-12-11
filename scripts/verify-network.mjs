// Read-only check of the configured ARCIVE networks. Sends no transactions and needs no keys.
//
//   npm run verify:network
//   NEXT_PUBLIC_ARCIVE_NETWORK=testnet npm run verify:network
//
// Imports lib/config/networks.ts directly, so it checks exactly what the app uses
// (Node 22.18+ runs TypeScript files without a build step).

import { fromBase58, toHex } from "@mysten/bcs";
import { SuiGraphQLClient } from "@mysten/sui/graphql";
import { SuiGrpcClient } from "@mysten/sui/grpc";
import { MAINNET_WALRUS_PACKAGE_CONFIG, TESTNET_WALRUS_PACKAGE_CONFIG, WalrusClient } from "@mysten/walrus";

import { resolveNetworkConfig } from "../lib/config/networks.ts";

// Sui chain identifiers (first 4 bytes of the genesis checkpoint digest).
const SUI_CHAIN_IDENTIFIERS = { mainnet: "35834a8a", testnet: "4c78adac" };
const TIMEOUT_MS = 20_000;

/** gRPC and GraphQL return the base58 genesis checkpoint digest; the short form is its first 4 bytes. */
function shortChainId(chainIdentifier) {
  if (/^[0-9a-f]{8}$/.test(chainIdentifier)) {
    return chainIdentifier;
  }
  return toHex(fromBase58(chainIdentifier).slice(0, 4));
}

const results = [];

async function check(name, run) {
  try {
    const detail = await run();
    results.push({ name, ok: true, detail });
  } catch (error) {
    results.push({ name, ok: false, detail: error instanceof Error ? error.message : String(error) });
  }
}

function assert(condition, message) {
  if (!condition) {
    throw new Error(message);
  }
}

async function httpStatus(url, init) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  return response;
}

async function main() {
  const config = resolveNetworkConfig();
  console.log(`Profile: ${config.label}${config.isMixed ? "  (MIXED: explicitly allowed)" : ""}\n`);

  const grpc = new SuiGrpcClient({ network: config.sui.tier, baseUrl: config.sui.grpcUrl });

  await check(`Sui gRPC ${config.sui.grpcUrl}`, async () => {
    const { chainIdentifier } = await grpc.core.getChainIdentifier();
    const expected = SUI_CHAIN_IDENTIFIERS[config.sui.tier];
    const actual = shortChainId(chainIdentifier);
    assert(actual === expected, `chain ${actual}, expected ${config.sui.tier} (${expected})`);
    return `chain ${actual} (${config.sui.tier})`;
  });

  await check(`Sui GraphQL ${config.sui.graphqlUrl}`, async () => {
    const gql = new SuiGraphQLClient({ network: config.sui.tier, url: config.sui.graphqlUrl });
    const { data, errors } = await gql.query({
      query: "{ chainIdentifier checkpoint { sequenceNumber } }",
      variables: {},
    });
    assert(!errors?.length, errors?.map((error) => error.message).join("; "));
    const expected = SUI_CHAIN_IDENTIFIERS[config.sui.tier];
    const actual = shortChainId(data.chainIdentifier);
    assert(actual === expected, `chain ${actual}, expected ${expected}`);
    return `chain ${actual}, checkpoint ${data.checkpoint.sequenceNumber}`;
  });

  await check("Walrus system object (via Sui gRPC)", async () => {
    const walrus = new WalrusClient({
      network: config.walrus.tier,
      packageConfig: config.walrus.tier === "mainnet" ? MAINNET_WALRUS_PACKAGE_CONFIG : TESTNET_WALRUS_PACKAGE_CONFIG,
      suiClient: grpc,
    });
    const system = await walrus.systemState();
    const oneMiB = await walrus.storageCost(1024 * 1024, 1);
    return (
      `epoch ${system.committee.epoch}, ${system.committee.n_shards} shards, ` +
      `storage price ${system.storage_price_per_unit_size} FROST/MiB/epoch, ` +
      `1 MiB for 1 epoch ≈ ${(Number(oneMiB.totalCost) / 1e9).toFixed(6)} WAL`
    );
  });

  for (const url of [config.walrus.aggregatorUrl, ...config.walrus.fallbackAggregatorUrls]) {
    await check(`Walrus aggregator ${url}`, async () => {
      // A blob ID that cannot exist: a reachable aggregator answers 404 (or 400), never a network error.
      const response = await httpStatus(`${url}/v1/blobs/arcive-network-probe`);
      assert(response.status < 500, `HTTP ${response.status}`);
      return `reachable (HTTP ${response.status} for a missing blob)`;
    });
  }

  await check(`Walrus upload relay ${config.walrus.uploadRelayUrl}`, async () => {
    const response = await httpStatus(`${config.walrus.uploadRelayUrl}/v1/tip-config`);
    assert(response.ok, `HTTP ${response.status}`);
    return `tip config: ${JSON.stringify(await response.json())}`;
  });

  await check(`${config.arc.name} RPC ${config.arc.rpcUrl}`, async () => {
    const response = await httpStatus(config.arc.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }),
    });
    assert(response.ok, `HTTP ${response.status}`);
    const body = await response.json();
    assert(!body.error, body.error?.message);
    const chainId = Number.parseInt(body.result, 16);
    assert(chainId === config.arc.chainId, `chain ${chainId}, expected ${config.arc.chainId}`);
    return `chain ${chainId}`;
  });

  await check("ARCIVE contract package", async () => {
    assert(config.contract.packageId, "NEXT_PUBLIC_DECENDRIVE_PACKAGE_ID is not set for this network");
    const { object } = await grpc.core.getObject({ objectId: config.contract.packageId });
    assert(object.type === "package", `object type is ${object.type}, expected a package`);
    return `${config.contract.packageId} exists`;
  });

  let failed = 0;
  for (const result of results) {
    if (!result.ok) {
      failed += 1;
    }
    console.log(`${result.ok ? "PASS" : "FAIL"}  ${result.name}\n      ${result.detail}`);
  }
  console.log(`\n${results.length - failed}/${results.length} checks passed.`);
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
