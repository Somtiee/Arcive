// Read-only verification of Morse dCMS (@arcadiasystems/morse-sdk) against Sui/Walrus Mainnet and Testnet.
//
// It sends no transactions, uploads nothing and spends nothing. It reads public chain state and probes
// public HTTP endpoints. If SEAL_API_KEY is set it is sent only to the Mysten Seal committee aggregator
// and is never printed.
//
//   cd tools/morse-verify && npm install && npm run verify
//   SEAL_API_KEY=... npm run verify          # also checks commercial Mainnet Seal credentials

import {
  ConfigurationError,
  DefaultSealAdapter,
  MAINNET_SEAL_COMMITTEE,
  TESTED_SUBSTRATE,
  morseConfig,
} from "@arcadiasystems/morse-sdk";
import { SuiGrpcClient } from "@mysten/sui/grpc";

const TIMEOUT_MS = 20_000;
const results = [];

async function check(name, run) {
  try {
    const detail = await run();
    results.push({ status: "PASS", name, detail });
  } catch (error) {
    const status = error?.expected ? "INFO" : "FAIL";
    results.push({ status, name, detail: error instanceof Error ? error.message : String(error) });
  }
}

/** A finding that is not a failure of this script, e.g. a documented limitation. */
function finding(message) {
  const error = new Error(message);
  error.expected = true;
  return error;
}

function grpcFor(network) {
  return new SuiGrpcClient({ network, baseUrl: `https://fullnode.${network}.sui.io:443` });
}

async function objectType(client, objectId) {
  const { object } = await client.core.getObject({ objectId });
  return object.type;
}

async function sealServiceStatus(url, objectId, headers = {}) {
  const response = await fetch(`${url.replace(/\/+$/, "")}/v1/service?service_id=${objectId}`, {
    headers,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  return response.status;
}

async function verifyNetwork(network) {
  const config = morseConfig({ network });
  const client = grpcFor(network);

  await check(`[${network}] Morse package on-chain`, async () => {
    const type = await objectType(client, config.packageId);
    if (type !== "package") {
      throw new Error(`${config.packageId} is a ${type}, not a package`);
    }
    return `${config.packageId}`;
  });

  await check(`[${network}] Morse PublicationRegistry on-chain`, async () => {
    const type = await objectType(client, config.registryId);
    if (!type.endsWith("::PublicationRegistry")) {
      throw new Error(`${config.registryId} has type ${type}`);
    }
    return `${config.registryId} (${type.split("::").slice(1).join("::")})`;
  });

  await check(`[${network}] Walrus aggregator for reads`, async () => {
    const url = config.walrusEndpoints.aggregator;
    if (!url) {
      throw new Error("no aggregator configured");
    }
    const response = await fetch(`${url}/v1/blobs/arcive-morse-probe`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (response.status >= 500) {
      throw new Error(`${url} answered HTTP ${response.status}`);
    }
    return `${url} reachable`;
  });

  await check(`[${network}] Walrus publisher for writes`, async () => {
    if (!config.walrusEndpoints.publisher) {
      throw finding(
        "No canonical publisher. Writes need the upload relay with a wallet that pays WAL, or your own publisher.",
      );
    }
    return config.walrusEndpoints.publisher;
  });

  await check(`[${network}] Seal adapter (encrypted entries and recipient sharing)`, async () => {
    try {
      DefaultSealAdapter.fromMorseConfig(config, {}, client);
    } catch (error) {
      if (error instanceof ConfigurationError) {
        throw finding(`SDK refuses to build a Seal adapter: ${error.message}`);
      }
      throw error;
    }
    return `${config.sealKeyServers.length} default key server(s): ${config.sealKeyServers.map((s) => s.objectId).join(", ")}`;
  });

  for (const server of config.sealKeyServers) {
    await check(`[${network}] Seal key server ${server.objectId.slice(0, 10)}… on-chain`, async () => {
      const type = await objectType(client, server.objectId);
      return type.split("::").slice(1).join("::");
    });
  }
}

async function verifyMainnetSealCommittee() {
  const [committee] = MAINNET_SEAL_COMMITTEE;
  const client = grpcFor("mainnet");

  await check("[mainnet] Seal committee key-server object", async () => {
    const type = await objectType(client, committee.objectId);
    return `${committee.objectId} (${type.split("::").slice(1).join("::")})`;
  });

  await check("[mainnet] Seal committee aggregator without credentials", async () => {
    const status = await sealServiceStatus(committee.aggregatorUrl, committee.objectId);
    if (status === 401 || status === 403) {
      throw finding(`${committee.aggregatorUrl} answered HTTP ${status}: commercial credentials are required.`);
    }
    return `HTTP ${status}`;
  });

  const apiKey = process.env.SEAL_API_KEY?.trim();
  await check("[mainnet] Seal committee aggregator with SEAL_API_KEY", async () => {
    if (!apiKey) {
      throw finding("SEAL_API_KEY not set; skipped.");
    }
    const status = await sealServiceStatus(committee.aggregatorUrl, committee.objectId, { "x-api-key": apiKey });
    if (status !== 200) {
      throw new Error(`HTTP ${status} with the provided key`);
    }
    return "HTTP 200: credentials accepted";
  });
}

async function main() {
  console.log(
    `morse-sdk tested substrate: sui ${TESTED_SUBSTRATE["@mysten/sui"]}, walrus ${TESTED_SUBSTRATE["@mysten/walrus"]}, ` +
      `seal ${TESTED_SUBSTRATE["@mysten/seal"]}, full suite on ${TESTED_SUBSTRATE.suiNetwork}\n`,
  );

  await verifyNetwork("mainnet");
  await verifyMainnetSealCommittee();
  await verifyNetwork("testnet");

  for (const result of results) {
    console.log(`${result.status.padEnd(4)}  ${result.name}\n      ${result.detail}`);
  }
  const failed = results.filter((result) => result.status === "FAIL").length;
  console.log(`\n${failed === 0 ? "No unexpected failures." : `${failed} unexpected failure(s).`} INFO lines are findings.`);
  process.exitCode = failed === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
