import { encodeAbiParameters, encodeEventTopics, type Address, type Hex, type PublicClient } from "viem";
import { describe, expect, it } from "vitest";

import { aggregateActivity, fillBlockTimes, sortEvents } from "@/lib/activity/aggregate";
import type { ActivityEvent } from "@/lib/activity/types";
import { computeAnalytics } from "@/lib/analytics/compute";
import { ARCIVE_MARKETPLACE_ABI } from "@/lib/arc/abi";

const MARKETPLACE = "0x6e4db190dc257fef579c7a943224b3a6b8f85e39" as Address;
const ME = "0x00000000000000000000000000000000000000aa" as Address;
const OTHER = "0x00000000000000000000000000000000000000bb" as Address;
const THIRD = "0x00000000000000000000000000000000000000cc" as Address;

function purchaseLog(n: number, block: bigint, buyer: Address, seller: Address, emitter: Address = MARKETPLACE) {
  return {
    address: emitter,
    topics: encodeEventTopics({ abi: ARCIVE_MARKETPLACE_ABI, eventName: "PurchaseCompleted", args: { purchaseId: BigInt(n), listingId: 1n, buyer } }),
    data: encodeAbiParameters(
      [{ type: "address" }, { type: "bytes32" }, { type: "bytes32" }, { type: "uint128" }, { type: "uint128" }],
      [seller, `0x${"11".repeat(32)}`, `0x${"22".repeat(32)}`, 1000n, 10n],
    ),
    blockNumber: block,
    transactionHash: `0x${n.toString(16).padStart(64, "0")}` as Hex,
    logIndex: 0,
    blockHash: `0x${"cd".repeat(32)}` as Hex,
    transactionIndex: 0,
    removed: false,
  };
}

function fakeClient(logs: ReturnType<typeof purchaseLog>[], opts: { failBlocks?: bigint[] } = {}) {
  const getBlockCalls: bigint[] = [];
  const client = {
    getBlockNumber: async () => 1_000n,
    getLogs: async () => logs,
    getBlock: async ({ blockNumber }: { blockNumber: bigint }) => {
      getBlockCalls.push(blockNumber);
      if (opts.failBlocks?.includes(blockNumber)) throw new Error("rate limited");
      return { timestamp: 1_700_000_000n + blockNumber };
    },
  } as unknown as PublicClient;
  return { client, getBlockCalls };
}

describe("aggregateActivity (Arc)", () => {
  it("keeps only the connected user's marketplace events and stamps them with block times", async () => {
    const { client } = fakeClient([
      purchaseLog(1, 900n, ME, OTHER),
      purchaseLog(2, 950n, OTHER, ME),
      purchaseLog(3, 960n, OTHER, THIRD), // someone else's sale
      purchaseLog(4, 970n, ME, OTHER, OTHER), // forged log from another contract
    ]);
    const { events, arcScan } = await aggregateActivity({ arcAddress: ME, client, marketplace: MARKETPLACE });
    const chain = events.filter((e) => e.source === "arc-chain");
    expect(chain.map((e) => e.purchaseId)).toEqual(["2", "1"]);
    expect(chain.find((e) => e.purchaseId === "1")?.role).toBe("buyer");
    expect(chain.find((e) => e.purchaseId === "2")?.role).toBe("seller");
    expect(chain.find((e) => e.purchaseId === "1")?.at).toBe((1_700_000_000 + 900) * 1000);
    expect(arcScan.scanned).toBe(true);
    expect(arcScan.timesUnknown).toBe(0);
  });

  it("does not scan Arc at all without a connected Arc address", async () => {
    const { client, getBlockCalls } = fakeClient([purchaseLog(1, 900n, ME, OTHER)]);
    const { events, arcScan } = await aggregateActivity({ arcAddress: null, client, marketplace: MARKETPLACE });
    expect(events).toHaveLength(0);
    expect(arcScan.scanned).toBe(false);
    expect(getBlockCalls).toHaveLength(0);
  });
});

describe("fillBlockTimes", () => {
  const ev = (block: string): ActivityEvent => ({ id: block, tier: "testnet", source: "arc-chain", kind: "purchase-completed", title: "", at: null, blockNumber: block });

  it("leaves the time unknown when a block read fails instead of inventing one", async () => {
    const events = [ev("10"), ev("20")];
    const { client } = fakeClient([], { failBlocks: [10n] });
    const unknown = await fillBlockTimes(client, events);
    expect(unknown).toBe(1);
    expect(events[0].at).toBeNull();
    expect(events[1].at).toBe((1_700_000_000 + 20) * 1000);
  });

  it("reads each block once and caps the number of reads", async () => {
    const events = Array.from({ length: 60 }, (_, i) => ev(String(i + 1))).concat(ev("60"));
    const { client, getBlockCalls } = fakeClient([]);
    const unknown = await fillBlockTimes(client, events);
    expect(getBlockCalls.length).toBe(40);
    expect(new Set(getBlockCalls.map(String)).size).toBe(40);
    // The newest 40 blocks get times; the 20 oldest stay unknown.
    expect(unknown).toBe(20);
    expect(events.find((e) => e.blockNumber === "60")?.at).not.toBeNull();
    expect(events.find((e) => e.blockNumber === "1")?.at).toBeNull();
  });

  it("sorts timed events first, then untimed ones by block", () => {
    const sorted = sortEvents([
      { ...ev("5"), at: null },
      { ...ev("9"), at: null },
      { ...ev("1"), at: 100 },
      { ...ev("2"), at: 200 },
    ]);
    expect(sorted.map((e) => e.blockNumber)).toEqual(["2", "1", "9", "5"]);
  });
});

describe("computeAnalytics", () => {
  it("derives payment totals from Arc events only, net of the protocol fee for sales", () => {
    const base = { tier: "testnet" as const, title: "", at: 1, kind: "purchase-completed" as const };
    const events: ActivityEvent[] = [
      { ...base, id: "a", source: "arc-chain", role: "seller", arcTxHash: "0x1", purchaseId: "1", amountWei: "1000", protocolFeeWei: "10" },
      { ...base, id: "b", source: "arc-chain", role: "buyer", arcTxHash: "0x2", purchaseId: "2", amountWei: "500", protocolFeeWei: "5" },
      // A local record claiming a big sale must not count.
      { ...base, id: "c", source: "app-index", kind: "access-status", role: "seller", amountWei: "999999" },
    ];
    const a = computeAnalytics({ events, files: [], bought: [], sold: [] });
    expect(a.payments).toEqual({ salesCount: 1, purchasesCount: 1, earnedWei: 990n, paidWei: 500n });
  });
});
