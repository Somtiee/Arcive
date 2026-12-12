import { AsyncLocalStorage } from "node:async_hooks";
import type { NextRequest } from "next/server";

import {
  getNetworkConfigFor,
  NETWORK_COOKIE,
  registerServerNetworkChoice,
  tierFromCookieValue,
  type ArciveNetworkConfig,
  type NetworkTier,
} from "@/lib/config/networks";

// Each API request runs with the network its user chose (the `arcive-network` cookie). Everything the
// handler calls, including the Sui and Walrus clients, reads that choice through getNetworkConfig().
const requestChoice = new AsyncLocalStorage<NetworkTier | null>();
registerServerNetworkChoice(() => requestChoice.getStore() ?? null);

function choiceOf(request: NextRequest): NetworkTier | null {
  return tierFromCookieValue(request.cookies.get(NETWORK_COOKIE)?.value);
}

/** The network configuration for the user who made this request (their choice, else the build profile). */
export function networkConfigForRequest(request: NextRequest): ArciveNetworkConfig {
  return getNetworkConfigFor(choiceOf(request));
}

/** Runs a route handler's work on the requester's network. */
export function withRequestNetwork<T>(request: NextRequest, work: () => T): T {
  return requestChoice.run(choiceOf(request), work);
}
