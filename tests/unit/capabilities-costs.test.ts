import { afterEach, describe, expect, it, vi } from "vitest";

import { resolveNetworkConfig } from "@/lib/config/networks";
import { initialCapabilities, probeSealKeyServers, probeUploadRelay } from "@/lib/storage/capabilities";
import { formatTokenAmount, insufficientFundsMessage, type UploadCostQuote } from "@/lib/storage/costs";
import { buildStorageProfile } from "@/lib/storage/profile";

function profile(tier: "testnet" | "mainnet") {
  process.env.NEXT_PUBLIC_ARCIVE_NETWORK = tier;
  return buildStorageProfile(resolveNetworkConfig());
}

afterEach(() => vi.unstubAllGlobals());

describe("capabilities", () => {
  it("never reports Mainnet private storage as available", async () => {
    const mainnet = profile("mainnet");
    expect(initialCapabilities(mainnet).privateUpload.state).toBe("unavailable");
    const probe = await probeSealKeyServers(mainnet, {} as never);
    expect(probe.state).toBe("unavailable");
  });

  it("starts Testnet private storage as 'checking', not available", () => {
    expect(initialCapabilities(profile("testnet")).privateUpload.state).toBe("checking");
  });

  it("reports Seal unavailable when the key-server check fails", async () => {
    const probe = await probeSealKeyServers(profile("testnet"), {
      core: { getObjects: vi.fn(async () => Promise.reject(new Error("offline"))) },
    } as never);
    expect(probe.state).toBe("unavailable");
  });

  it("reports the upload relay from a live response only", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    expect((await probeUploadRelay(profile("testnet"))).state).toBe("available");
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 503 })));
    expect((await probeUploadRelay(profile("testnet"))).state).toBe("unavailable");
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("dns"))));
    expect((await probeUploadRelay(profile("testnet"))).state).toBe("unavailable");
  });
});

describe("costs", () => {
  const quote = (patch: Partial<UploadCostQuote>): UploadCostQuote => ({
    storedSize: 100,
    epochs: 1,
    storageWalMist: 5_000_000n,
    relayTipSuiMist: 1_000n,
    gasReserveSuiMist: 50_000_000n,
    walBalanceMist: 10_000_000n,
    suiBalanceMist: 1_000_000_000n,
    hasEnoughWal: true,
    hasEnoughSui: true,
    expiresAtMs: 0,
    timing: { currentEpoch: 1, epochDurationMs: 1, currentEpochStartMs: null, maxEpochsAhead: 53 },
    ...patch,
  });

  it("formats base units exactly", () => {
    expect(formatTokenAmount(1_234_567_890n, "WAL")).toBe("1.2345 WAL");
    expect(formatTokenAmount(5n, "SUI", 9)).toBe("0.000000005 SUI");
  });

  it("explains a WAL shortfall without offering a swap", () => {
    const message = insufficientFundsMessage(quote({ hasEnoughWal: false, walBalanceMist: 0n }));
    expect(message).toMatch(/0\.0050 WAL/);
    expect(message).toMatch(/does not swap/);
  });

  it("explains a SUI shortfall and passes when funded", () => {
    expect(insufficientFundsMessage(quote({ hasEnoughSui: false }))).toMatch(/SUI/);
    expect(insufficientFundsMessage(quote({}))).toBeNull();
  });
});
