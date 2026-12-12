import { afterEach, beforeAll, describe, expect, it } from "vitest";

// Minimal localStorage shim so the client-only store works under the node environment.
beforeAll(() => {
  if (typeof (globalThis as unknown as { window?: object }).window !== "undefined") return;
  const store = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.assign(globalThis as unknown as Record<string, unknown>, {
    window: { localStorage, addEventListener: () => undefined },
    localStorage,
  });
});

import {
  buildPurchaseKey,
  canTransition,
  getPurchase,
  listPurchases,
  putPurchase,
  removePurchase,
  stateLabel,
  transitionPurchase,
  type PurchaseRecord,
} from "@/lib/arc/purchase-store";

const BUYER = "0xd01fdf30782457e18877e01b0b06df4f80c3f7ac";

function baseRecord(overrides: Partial<PurchaseRecord> = {}): PurchaseRecord {
  const key = buildPurchaseKey("testnet", "0", "0xabc0000000000000000000000000000000000000000000000000000000000001", BUYER);
  return {
    key,
    tier: "testnet",
    purchaseId: "1",
    listingId: "0",
    arcTxHash: "0xabc0000000000000000000000000000000000000000000000000000000000001",
    buyerArcAddress: BUYER,
    sellerArcAddress: "0xadf0e91930c6dd4b3cb1b67701fc0e1961d24614",
    priceWei: "1000000000000000000",
    morseFileId: "0x0ff1ce",
    buyerSuiAddress: "0x0000000000000000000000000000000000000000000000000000000000000001",
    suiAuthorizationDigest: null,
    state: "payment_confirmed",
    history: [{ at: 1, state: "payment_confirmed" }],
    updatedAt: 1,
    ...overrides,
  };
}

afterEach(() => {
  (globalThis as unknown as { localStorage: Storage }).localStorage.clear();
});

describe("purchase-store", () => {
  it("round-trips a record via put/list/get", () => {
    const rec = baseRecord();
    putPurchase("buyer", BUYER, rec);
    expect(listPurchases("buyer", BUYER)).toHaveLength(1);
    expect(getPurchase("buyer", BUYER, rec.key)?.listingId).toBe("0");
  });

  it("appends history on transition", () => {
    const rec = baseRecord();
    putPurchase("buyer", BUYER, rec);
    const next = transitionPurchase("buyer", BUYER, rec.key, "access_pending", undefined, "waiting on seller");
    expect(next?.state).toBe("access_pending");
    expect(next?.history.length).toBe(2);
    expect(next?.history.at(-1)?.note).toBe("waiting on seller");
  });

  it("isolates buyer and seller views", () => {
    const rec = baseRecord();
    putPurchase("buyer", BUYER, rec);
    expect(listPurchases("seller", BUYER)).toHaveLength(0);
  });

  it("never moves an access-granted purchase backwards when a claim is re-imported", () => {
    const seller = "0x00000000000000000000000000000000000000a1";
    const rec = baseRecord({ state: "access_granted", suiAuthorizationDigest: "digest-1" });
    putPurchase("seller", seller, rec);
    const after = putPurchase("seller", seller, baseRecord({ state: "access_pending", suiAuthorizationDigest: null }));
    expect(after.state).toBe("access_granted");
    expect(getPurchase("seller", seller, rec.key)?.suiAuthorizationDigest).toBe("digest-1");
  });

  it("refuses illegal transitions and writes nothing", () => {
    const buyer = "0x00000000000000000000000000000000000000a2";
    const rec = baseRecord({ state: "awaiting_payment" });
    putPurchase("buyer", buyer, rec);
    // Access cannot be granted before payment is confirmed.
    expect(transitionPurchase("buyer", buyer, rec.key, "access_granted")).toBeNull();
    expect(getPurchase("buyer", buyer, rec.key)?.state).toBe("awaiting_payment");
    // Terminal states stay terminal.
    expect(canTransition("completed", "access_pending")).toBe(false);
    expect(canTransition("refunded", "payment_confirmed")).toBe(false);
    expect(canTransition("payment_failed", "payment_confirmed")).toBe(false);
    expect(canTransition("authorization_failed", "authorization_submitted")).toBe(true);
  });

  it("returns null when transitioning an unknown record", () => {
    expect(transitionPurchase("buyer", BUYER, "missing", "access_pending")).toBeNull();
  });

  it("removes a draft record", () => {
    const buyer = "0x00000000000000000000000000000000000000a3";
    const rec = baseRecord({ state: "draft" });
    putPurchase("buyer", buyer, rec);
    removePurchase("buyer", buyer, rec.key);
    expect(listPurchases("buyer", buyer)).toHaveLength(0);
  });

  it("returns a stable list until the store changes (useSyncExternalStore would loop otherwise)", () => {
    const buyer = "0x00000000000000000000000000000000000000a4";
    putPurchase("buyer", buyer, baseRecord());
    const first = listPurchases("buyer", buyer);
    expect(listPurchases("buyer", buyer)).toBe(first);
    putPurchase("buyer", buyer, baseRecord({ key: "other", updatedAt: 5 }));
    expect(listPurchases("buyer", buyer)).not.toBe(first);
    expect(listPurchases("buyer", buyer)).toHaveLength(2);
  });

  it("gives a human label for every state", () => {
    expect(stateLabel("awaiting_payment")).toBe("Awaiting payment");
    expect(stateLabel("access_granted")).toBe("Access granted");
    expect(stateLabel("expired")).toBe("Expired");
  });
});
