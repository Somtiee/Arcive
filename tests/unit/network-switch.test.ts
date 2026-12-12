import { afterEach, describe, expect, it } from "vitest";

import { getNetworkConfigFor, resolveNetworkConfig, tierFromCookieValue } from "@/lib/config/networks";

const ENV_KEYS = [
  "NEXT_PUBLIC_ARCIVE_NETWORK",
  "NEXT_PUBLIC_ARC_NETWORK",
  "NEXT_PUBLIC_SUI_NETWORK",
  "NEXT_PUBLIC_SUI_GRPC_URL",
  "NEXT_PUBLIC_ARC_RPC_URL",
  "NEXT_PUBLIC_WALRUS_UPLOAD_RELAY_URL",
] as const;
const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

describe("runtime network switch", () => {
  it("reads only mainnet or testnet from the cookie", () => {
    expect(tierFromCookieValue("mainnet")).toBe("mainnet");
    expect(tierFromCookieValue(" Testnet ")).toBe("testnet");
    expect(tierFromCookieValue("devnet")).toBeNull();
    expect(tierFromCookieValue(undefined)).toBeNull();
  });

  it("moves both chains together onto the chosen tier", () => {
    process.env.NEXT_PUBLIC_ARCIVE_NETWORK = "testnet";
    const config = resolveNetworkConfig("mainnet");
    expect(config.arc.chainId).toBe(5042);
    expect(config.sui.tier).toBe("mainnet");
    expect(config.walrus.tier).toBe("mainnet");
    expect(config.isMixed).toBe(false);
  });

  it("never applies the build profile's endpoint overrides to the other tier", () => {
    process.env.NEXT_PUBLIC_ARCIVE_NETWORK = "testnet";
    process.env.NEXT_PUBLIC_SUI_GRPC_URL = "https://testnet-provider.example";
    process.env.NEXT_PUBLIC_ARC_RPC_URL = "https://arc-testnet-provider.example";
    process.env.NEXT_PUBLIC_WALRUS_UPLOAD_RELAY_URL = "https://relay-testnet.example";

    const testnet = resolveNetworkConfig("testnet");
    expect(testnet.sui.grpcUrl).toBe("https://testnet-provider.example");
    expect(testnet.arc.rpcUrl).toBe("https://arc-testnet-provider.example");

    const mainnet = resolveNetworkConfig("mainnet");
    expect(mainnet.sui.grpcUrl).toBe("https://fullnode.mainnet.sui.io:443");
    expect(mainnet.arc.rpcUrl).toBe("https://rpc.mainnet.arc.io");
    expect(mainnet.walrus.uploadRelayUrl).toBe("https://upload-relay.mainnet.walrus.space");
  });

  it("ignores per-chain overrides once the user has chosen, so a choice is never mixed", () => {
    process.env.NEXT_PUBLIC_ARCIVE_NETWORK = "testnet";
    process.env.NEXT_PUBLIC_SUI_NETWORK = "mainnet";
    process.env.NEXT_PUBLIC_ARC_NETWORK = "testnet";
    const chosen = resolveNetworkConfig("testnet");
    expect(chosen.sui.tier).toBe("testnet");
    expect(chosen.isMixed).toBe(false);
  });

  it("returns the build profile when nothing was chosen", () => {
    process.env.NEXT_PUBLIC_ARCIVE_NETWORK = "mainnet";
    expect(getNetworkConfigFor(null).sui.tier).toBe("mainnet");
  });
});
