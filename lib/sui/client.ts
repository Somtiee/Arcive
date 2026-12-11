import { SuiGraphQLClient } from "@mysten/sui/graphql";
import { SuiGrpcClient } from "@mysten/sui/grpc";

import { getNetworkConfig } from "@/lib/config/networks";

/**
 * Sui network clients.
 *
 * Sui Foundation full nodes stopped serving JSON-RPC in 2026 (see
 * https://docs.sui.io/develop/accessing-data/json-rpc-migration). ARCIVE therefore uses:
 *   - gRPC (SuiGrpcClient) for objects, balances, dynamic fields and transaction execution;
 *   - GraphQL (SuiGraphQLClient) for event and transaction history, which gRPC full nodes do not index.
 *
 * Both clients talk to the endpoints in lib/config/networks.ts directly, from the browser and the
 * server alike. No API key or proxy is needed.
 */

let grpcClient: SuiGrpcClient | null = null;
let graphqlClient: SuiGraphQLClient | null = null;

/** The gRPC client. Also satisfies the core-API client the Walrus and Seal SDKs expect. */
export function getSuiClient(): SuiGrpcClient {
  if (!grpcClient) {
    const { sui } = getNetworkConfig();
    grpcClient = new SuiGrpcClient({ network: sui.tier, baseUrl: sui.grpcUrl });
  }
  return grpcClient;
}

export function getSuiGraphQLClient(): SuiGraphQLClient {
  if (!graphqlClient) {
    const { sui } = getNetworkConfig();
    graphqlClient = new SuiGraphQLClient({ network: sui.tier, url: sui.graphqlUrl });
  }
  return graphqlClient;
}

/** Reads the chain identifier and latest checkpoint, to prove the configured endpoints are reachable. */
export async function checkSuiConnection() {
  const client = getSuiClient();
  const [{ chainIdentifier }, gql] = await Promise.all([
    client.core.getChainIdentifier(),
    getSuiGraphQLClient().query({ query: "{ checkpoint { sequenceNumber } }", variables: {} }),
  ]);
  const checkpoint = (gql.data as { checkpoint?: { sequenceNumber?: number | string } } | undefined)?.checkpoint
    ?.sequenceNumber;
  return { chainIdentifier, checkpoint: checkpoint === undefined ? null : String(checkpoint) };
}
