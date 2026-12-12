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

// Keyed by endpoint: a server process answers requests for both networks (see lib/config/request-network.ts).
const grpcClients = new Map<string, SuiGrpcClient>();
const graphqlClients = new Map<string, SuiGraphQLClient>();

/** The gRPC client for the active network. Also satisfies the core-API client the Walrus and Seal SDKs expect. */
export function getSuiClient(): SuiGrpcClient {
  const { sui } = getNetworkConfig();
  let client = grpcClients.get(sui.grpcUrl);
  if (!client) {
    client = new SuiGrpcClient({ network: sui.tier, baseUrl: sui.grpcUrl });
    grpcClients.set(sui.grpcUrl, client);
  }
  return client;
}

export function getSuiGraphQLClient(): SuiGraphQLClient {
  const { sui } = getNetworkConfig();
  let client = graphqlClients.get(sui.graphqlUrl);
  if (!client) {
    client = new SuiGraphQLClient({ network: sui.tier, url: sui.graphqlUrl });
    graphqlClients.set(sui.graphqlUrl, client);
  }
  return client;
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
