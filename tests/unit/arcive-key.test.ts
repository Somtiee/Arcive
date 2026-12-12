import { verifyPersonalMessageSignature } from "@mysten/sui/verify";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";

import { ArciveKeyError, MAX_KEY_NUMBER, arciveKeyMessage, deriveArciveKey, keypairFromSignature } from "@/lib/sui/arcive-key";

// Throwaway test keys: never funded, never used anywhere else.
const alice = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const bob = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");

describe("ARCIVE key", () => {
  it("keeps the signed message byte-for-byte stable (changing it would move every user's Sui address)", () => {
    expect(arciveKeyMessage(alice.address)).toBe(
      [
        "ARCIVE key",
        "",
        "Sign this only on ARCIVE. This signature creates your ARCIVE key, the Sui key ARCIVE uses for your storage.",
        "Anyone who has this signature controls that key and any SUI or WAL it holds.",
        "",
        `Arc account: ${alice.address}`,
        "Key version: 1",
      ].join("\n"),
    );
  });

  it("gives the same Arc account the same Sui key every time, and different accounts different keys", async () => {
    const sigA1 = await alice.signMessage({ message: arciveKeyMessage(alice.address) });
    const sigA2 = await alice.signMessage({ message: arciveKeyMessage(alice.address) });
    const sigB = await bob.signMessage({ message: arciveKeyMessage(bob.address) });
    const a1 = await deriveArciveKey(alice.address, sigA1);
    const a2 = await deriveArciveKey(alice.address, sigA2);
    const b = await deriveArciveKey(bob.address, sigB);
    expect(sigA1).toBe(sigA2);
    expect(a1.toSuiAddress()).toBe(a2.toSuiAddress());
    expect(a1.toSuiAddress()).not.toBe(b.toSuiAddress());
    expect(a1.getSecretKey()).toMatch(/^suiprivkey1/);
  });

  it("refuses a signature from another account", async () => {
    const forged = await bob.signMessage({ message: arciveKeyMessage(alice.address) });
    await expect(deriveArciveKey(alice.address, forged)).rejects.toBeInstanceOf(ArciveKeyError);
  });

  it("signs Sui messages that verify against its own address", async () => {
    const key = await deriveArciveKey(alice.address, await alice.signMessage({ message: arciveKeyMessage(alice.address) }));
    const message = new TextEncoder().encode("ARCIVE test");
    const { signature } = await key.signPersonalMessage(message);
    const publicKey = await verifyPersonalMessageSignature(message, signature);
    expect(publicKey.toSuiAddress()).toBe(key.toSuiAddress());
  });

  it("keeps key #1 exactly as before numbered keys existed, and gives each number its own stable key", async () => {
    const sig = await alice.signMessage({ message: arciveKeyMessage(alice.address) });
    // Key #1 must never move: it is the address people already use. Pinned from the first release.
    const first = await deriveArciveKey(alice.address, sig);
    expect(keypairFromSignature(sig).toSuiAddress()).toBe(first.toSuiAddress());
    expect(keypairFromSignature(sig, 1).toSuiAddress()).toBe(first.toSuiAddress());
    const addresses = Array.from({ length: 5 }, (_, i) => keypairFromSignature(sig, i + 1).toSuiAddress());
    expect(new Set(addresses).size).toBe(5);
    expect(keypairFromSignature(sig, 3).toSuiAddress()).toBe(addresses[2]);
    expect((await deriveArciveKey(alice.address, sig, 2)).toSuiAddress()).toBe(addresses[1]);
  });

  it("refuses key numbers outside 1..MAX_KEY_NUMBER", async () => {
    const sig = await alice.signMessage({ message: arciveKeyMessage(alice.address) });
    for (const bad of [0, -1, 1.5, MAX_KEY_NUMBER + 1]) {
      expect(() => keypairFromSignature(sig, bad)).toThrow(ArciveKeyError);
    }
  });
});
