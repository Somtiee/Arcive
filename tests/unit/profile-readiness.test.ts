import { afterEach, describe, expect, it } from "vitest";

import { resolveNetworkConfig } from "@/lib/config/networks";
import { arcTierForChainId, assertStorageTier, buildStorageProfile, NetworkMismatchError } from "@/lib/storage/profile";
import { checkReadiness, type ReadinessInput } from "@/lib/storage/readiness";

const ENV_KEYS = ["NEXT_PUBLIC_ARCIVE_NETWORK", "NEXT_PUBLIC_ARC_NETWORK", "NEXT_PUBLIC_SUI_NETWORK", "NEXT_PUBLIC_ALLOW_MIXED_NETWORKS"];
const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

function profileFor(tier: "testnet" | "mainnet") {
  process.env.NEXT_PUBLIC_ARCIVE_NETWORK = tier;
  delete process.env.NEXT_PUBLIC_ARC_NETWORK;
  delete process.env.NEXT_PUBLIC_SUI_NETWORK;
  return buildStorageProfile(resolveNetworkConfig());
}

describe("network profiles", () => {
  it("Testnet profile uses Testnet everywhere and offers private storage", () => {
    const profile = profileFor("testnet");
    expect(profile.label).toBe("Testnet");
    expect(profile.walletChain).toBe("sui:testnet");
    expect(profile.aggregatorUrl).toContain("testnet");
    expect(profile.uploadRelayUrl).toContain("testnet");
    expect(profile.morse.network).toBe("testnet");
    expect(profile.morse.sealKeyServers.length).toBeGreaterThanOrEqual(2);
    expect(profile.privateStorageSupported).toBe(true);
  });

  it("Mainnet keeps private storage off and carries no Seal credentials", () => {
    const profile = profileFor("mainnet");
    expect(profile.walletChain).toBe("sui:mainnet");
    expect(profile.aggregatorUrl).toContain("mainnet");
    expect(profile.privateStorageSupported).toBe(false);
    expect(profile.privateStorageUnsupportedReason).toMatch(/coming soon/i);
    expect(profile.privateStorageUnsupportedReason).toMatch(/Seal/);
    expect(profile.morse.sealKeyServers).toEqual([]);
    expect(JSON.stringify(profile)).not.toMatch(/apiKey/i);
  });

  it("refuses mixed Arc and Sui tiers unless explicitly allowed", () => {
    process.env.NEXT_PUBLIC_ARC_NETWORK = "testnet";
    process.env.NEXT_PUBLIC_SUI_NETWORK = "mainnet";
    delete process.env.NEXT_PUBLIC_ALLOW_MIXED_NETWORKS;
    expect(() => resolveNetworkConfig()).toThrow(/separate networks/);
  });

  it("maps Arc chain IDs to tiers", () => {
    expect(arcTierForChainId(5042)).toBe("mainnet");
    expect(arcTierForChainId(5042002)).toBe("testnet");
    expect(arcTierForChainId(1)).toBeNull();
  });

  it("refuses records from the other network", () => {
    const profile = profileFor("testnet");
    expect(() => assertStorageTier("mainnet", "This file", profile)).toThrow(NetworkMismatchError);
    expect(() => assertStorageTier("testnet", "This file", profile)).not.toThrow();
  });
});

const SUI = "0x" + "ab".repeat(32);
const ready: ReadinessInput = {
  tier: "testnet",
  walletChain: "sui:testnet",
  arcAddress: "0x1111111111111111111111111111111111111111",
  arcChainId: 5042002,
  linkedSui: { address: SUI, tier: "testnet", linkedAt: 1, verified: true },
  suiAddress: SUI,
  suiAccountChains: ["sui:testnet"],
};

describe("readiness (mixed-network guard)", () => {
  it("is ready when every wallet is on the profile's network", () => {
    expect(checkReadiness(ready)).toEqual({ ready: true, issues: [] });
  });
  const cases: [string, Partial<ReadinessInput>, string][] = [
    ["Arc disconnected", { arcAddress: null }, "arc-disconnected"],
    ["Arc on Mainnet during Testnet", { arcChainId: 5042 }, "arc-wrong-network"],
    ["no Sui link", { linkedSui: null }, "sui-not-linked"],
    ["unverified Sui link", { linkedSui: { ...ready.linkedSui!, verified: false } }, "sui-link-unverified"],
    ["Sui link verified on Mainnet", { linkedSui: { ...ready.linkedSui!, tier: "mainnet" } }, "sui-link-wrong-network"],
    ["different Sui account connected", { suiAddress: "0x" + "cd".repeat(32) }, "sui-account-mismatch"],
    ["Sui wallet on Mainnet", { suiAccountChains: ["sui:mainnet"] }, "sui-wrong-network"],
    ["Sui disconnected", { suiAddress: null }, "sui-disconnected"],
  ];
  it.each(cases)("blocks when %s", (_label, patch, code) => {
    const result = checkReadiness({ ...ready, ...patch });
    expect(result.ready).toBe(false);
    expect(result.issues.map((issue) => issue.code)).toContain(code);
  });
});
