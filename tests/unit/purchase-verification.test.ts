import { encodeAbiParameters, encodeEventTopics, type Address, type Hex, type PublicClient } from "viem";
import { describe, expect, it } from "vitest";

import { ARCIVE_MARKETPLACE_ABI } from "@/lib/arc/abi";
import { morseEntryCommitment, PurchaseVerificationError, verifyPurchaseOnChain } from "@/lib/arc/marketplace";

// Real ABI-encoded logs go through the real decoder. The fake client only stands in for the RPC
// transport: it returns whatever an attacker-controlled chain state would look like.
const MARKETPLACE = "0x6e4db190dc257fef579c7a943224b3a6b8f85e39" as Address;
const FAKE = "0x000000000000000000000000000000000000dead" as Address;
const BUYER = "0xd01fdf30782457e18877e01b0b06df4f80c3f7ac" as Address;
const SELLER = "0xadf0e91930c6dd4b3cb1b67701fc0e1961d24614" as Address;
const TX = `0x${"ab".repeat(32)}` as Hex;
const DIGEST = `0x${"11".repeat(32)}` as Hex;
const ENTRY = morseEntryCommitment("0x0ff1ce");

type EventArgs = { purchaseId: bigint; listingId: bigint; buyer: Address; seller: Address; price: bigint; protocolFee: bigint };
const GOOD: EventArgs = { purchaseId: 4n, listingId: 2n, buyer: BUYER, seller: SELLER, price: 5n * 10n ** 18n, protocolFee: 10n ** 17n };

function purchaseLog(emitter: Address, a: EventArgs = GOOD) {
  return {
    address: emitter,
    topics: encodeEventTopics({
      abi: ARCIVE_MARKETPLACE_ABI,
      eventName: "PurchaseCompleted",
      args: { purchaseId: a.purchaseId, listingId: a.listingId, buyer: a.buyer },
    }),
    data: encodeAbiParameters(
      [{ type: "address" }, { type: "bytes32" }, { type: "bytes32" }, { type: "uint128" }, { type: "uint128" }],
      [a.seller, DIGEST, ENTRY, a.price, a.protocolFee],
    ),
    blockNumber: 10n,
    transactionHash: TX,
    logIndex: 0,
    blockHash: `0x${"cd".repeat(32)}` as Hex,
    transactionIndex: 0,
    removed: false,
  };
}

function client(opts: { status?: "success" | "reverted"; to?: Address; logs?: ReturnType<typeof purchaseLog>[]; stored?: Partial<EventArgs> | "missing" }) {
  const stored = opts.stored === "missing" ? null : { ...GOOD, ...(opts.stored ?? {}) };
  return {
    getTransactionReceipt: async () => ({
      status: opts.status ?? "success",
      to: opts.to ?? MARKETPLACE,
      blockNumber: 10n,
      logs: opts.logs ?? [purchaseLog(MARKETPLACE)],
    }),
    readContract: async () => {
      if (!stored) throw new Error("PurchaseNotFound()");
      return {
        listingId: stored.listingId,
        buyer: stored.buyer,
        seller: stored.seller,
        price: stored.price,
        protocolFee: stored.protocolFee,
        purchasedAt: 1_700_000_000n,
        contentDigest: DIGEST,
        morseEntry: ENTRY,
      };
    },
  } as unknown as PublicClient;
}

async function code(c: PublicClient): Promise<string> {
  try {
    await verifyPurchaseOnChain(TX, { client: c, marketplace: MARKETPLACE });
    return "accepted";
  } catch (err) {
    return err instanceof PurchaseVerificationError ? err.code : `other: ${(err as Error).message}`;
  }
}

describe("verifyPurchaseOnChain", () => {
  it("accepts a successful marketplace purchase whose event matches contract storage", async () => {
    const verified = await verifyPurchaseOnChain(TX, { client: client({}), marketplace: MARKETPLACE });
    expect(verified.purchase).toMatchObject({ purchaseId: 4n, listingId: 2n, buyer: BUYER, price: GOOD.price, morseEntry: ENTRY });
  });

  it("rejects a reverted transaction even if it carries a matching log", async () => {
    expect(await code(client({ status: "reverted" }))).toBe("reverted");
  });

  it("rejects a transaction sent to another contract", async () => {
    expect(await code(client({ to: FAKE, logs: [purchaseLog(FAKE)] }))).toBe("wrong_contract");
  });

  it("ignores a PurchaseCompleted log emitted by a contract other than the marketplace", async () => {
    // A router-style call to the marketplace that also triggers a hostile contract's forged event.
    expect(await code(client({ logs: [purchaseLog(FAKE, { ...GOOD, listingId: 99n })] }))).toBe("no_event");
  });

  it("rejects more than one marketplace purchase event in one transaction", async () => {
    expect(await code(client({ logs: [purchaseLog(MARKETPLACE), purchaseLog(MARKETPLACE)] }))).toBe("ambiguous_event");
  });

  it("rejects a purchase the contract has no record of", async () => {
    expect(await code(client({ stored: "missing" }))).toBe("not_in_contract");
  });

  it("rejects when contract storage disagrees with the event", async () => {
    expect(await code(client({ stored: { listingId: 3n } }))).toBe("event_mismatch");
    expect(await code(client({ stored: { buyer: SELLER } }))).toBe("event_mismatch");
    expect(await code(client({ stored: { price: 1n } }))).toBe("event_mismatch");
  });
});

describe("morseEntryCommitment", () => {
  it("is stable across id spellings and different for different files", () => {
    expect(morseEntryCommitment("0x0ff1ce")).toBe(morseEntryCommitment("0x00000000000000000000000000000000000000000000000000000000000ff1ce"));
    expect(morseEntryCommitment("0x0ff1ce")).not.toBe(morseEntryCommitment("0x0ff1cf"));
  });
});
