import { beforeAll, describe, expect, it } from "vitest";

import { buildDeleteBlobTransaction, buildExtendTransaction } from "@/lib/storage/blob-lifecycle";
import { insufficientFundsMessage, quoteUpload } from "@/lib/storage/costs";
import { sha256Hex } from "@/lib/storage/digest";
import { describeSharedFile, discoverSharedFiles, recoverOwnedFiles } from "@/lib/storage/recovery";
import { StorageError } from "@/lib/storage/errors";
import type { ArciveFileRecord, UploadStage } from "@/lib/storage/types";

import { createTestAdapter, loadTestWallets, sessionKeyFor, walletsPath, type TestWallets } from "./helpers";

/**
 * Real Morse + Walrus + Seal round trips on Sui Testnet with throwaway wallets. Spends Testnet SUI/WAL
 * only. Run with: ARCIVE_TESTNET_WALLETS=/path/to/wallets.json NODE_USE_ENV_PROXY=1 npm run test:testnet
 */
describe.skipIf(!walletsPath)("Testnet storage engine (live)", { timeout: 300_000 }, () => {
  let wallets: TestWallets;
  let owner: ReturnType<typeof createTestAdapter>;
  let recipient: ReturnType<typeof createTestAdapter>;
  let outsider: ReturnType<typeof createTestAdapter>;
  let privateRecord: ArciveFileRecord;
  let publicRecord: ArciveFileRecord;
  const secretName = `quarterly-salaries-${Date.now()}.csv`;
  const secretText = `name,salary\nalice,123456\nbob,654321\n${crypto.randomUUID()}\n`;
  const secretBytes = new TextEncoder().encode(secretText);
  const packageId = () => owner.profile.morse.originalPackageId ?? owner.profile.morse.packageId;

  beforeAll(() => {
    wallets = loadTestWallets();
    owner = createTestAdapter(wallets.owner);
    recipient = createTestAdapter(wallets.recipient);
    outsider = createTestAdapter(wallets.outsider);
  });

  it("encrypts with Seal before upload, registers through Morse and verifies the stored blob", async () => {
    const stages: UploadStage[] = [];
    const outcome = await owner.adapter.upload({
      file: { name: secretName, mimeType: "text/csv", bytes: secretBytes },
      mode: "seal",
      epochs: 1,
      ownerArcAddress: null,
      onStage: (event) => stages.push(event.stage),
    });
    privateRecord = outcome.record;
    console.info("private upload", {
      morseFileId: privateRecord.morseFileId,
      blobId: privateRecord.walrusBlobId,
      tx: privateRecord.txDigest,
      verified: outcome.verified,
    });

    expect(stages).toEqual(expect.arrayContaining(["preparing", "encrypting", "uploading", "registering", "confirming", "verifying", "complete"]));
    expect(stages.indexOf("encrypting")).toBeLessThan(stages.indexOf("uploading"));
    expect(privateRecord.encryption).toBe("seal");
    expect(privateRecord.contentDigest).toBe(await sha256Hex(secretBytes));
    expect(privateRecord.storedDigest).not.toBe(privateRecord.contentDigest);
    expect(outcome.verified).toBe(true);
    expect(privateRecord.storageEndEpoch).toBeGreaterThan(0);
  });

  it("recovers the file from chain events for a new browser, with a placeholder name", async () => {
    let found;
    for (let attempt = 0; attempt < 6 && !found; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 3_000)); // GraphQL indexing lag
      const recovered = await recoverOwnedFiles(owner.adapter, wallets.owner.toSuiAddress());
      found = recovered.find((file) => file.morseFileId === privateRecord.morseFileId);
    }
    expect(found).toMatchObject({
      encryption: "seal",
      nameIsPlaceholder: true,
      walrusBlobId: privateRecord.walrusBlobId,
      txDigest: privateRecord.txDigest,
      storedDigest: null,
    });
    expect(found!.name).not.toContain("salaries");
  });

  it("publishes only opaque metadata on chain and stores ciphertext on Walrus", async () => {
    const file = await owner.adapter.getFile(privateRecord.morseFileId);
    expect(file.name).toBe(privateRecord.onChainName);
    expect(file.name).not.toContain("salaries");
    expect(file.contentType).toBe("application/octet-stream");
    expect(file.blobId).toBe(privateRecord.walrusBlobId);
    expect(await owner.adapter.getSealPrefix(privateRecord.morseFileId)).not.toBeNull();

    const response = await fetch(`${owner.profile.aggregatorUrl}/v1/blobs/${privateRecord.walrusBlobId}`);
    const stored = new Uint8Array(await response.arrayBuffer());
    const storedText = new TextDecoder("utf-8", { fatal: false }).decode(stored);
    expect(storedText).not.toContain("alice,123456");
    expect(storedText).not.toContain("quarterly-salaries");
    expect(await sha256Hex(stored)).toBe(privateRecord.storedDigest);
  });

  it("lets the owner decrypt and verifies digest, name and type", async () => {
    const sessionKey = await sessionKeyFor(wallets.owner, owner.suiClient, packageId());
    const result = await owner.adapter.retrieve(privateRecord.morseFileId, {
      sessionKey,
      expected: { blobId: privateRecord.walrusBlobId, storedDigest: privateRecord.storedDigest, contentDigest: privateRecord.contentDigest },
    });
    expect(result.encrypted).toBe(true);
    expect(result.verifiedBy).toBe("stored-digest");
    expect(result.name).toBe(secretName);
    expect(result.mimeType).toBe("text/csv");
    expect(new TextDecoder().decode(result.bytes)).toBe(secretText);
  });

  it("verifies against the Walrus blob ID when no stored digest is known (recipient path)", async () => {
    const sessionKey = await sessionKeyFor(wallets.owner, owner.suiClient, packageId());
    const result = await owner.adapter.retrieve(privateRecord.morseFileId, { sessionKey });
    expect(result.verifiedBy).toBe("walrus-blob-id");
    expect(new TextDecoder().decode(result.bytes)).toBe(secretText);
  });

  it("refuses content that does not match the recorded digest", async () => {
    const sessionKey = await sessionKeyFor(wallets.owner, owner.suiClient, packageId());
    const error = await owner.adapter
      .retrieve(privateRecord.morseFileId, { sessionKey, expected: { storedDigest: "00".repeat(32) } })
      .catch((e) => e);
    expect(error).toBeInstanceOf(StorageError);
    expect((error as StorageError).code).toBe("integrity");
  });

  it("denies a wallet that is not a recipient", async () => {
    const sessionKey = await sessionKeyFor(wallets.outsider, outsider.suiClient, packageId());
    const error = await outsider.adapter.retrieve(privateRecord.morseFileId, { sessionKey }).catch((e) => e);
    expect(error).toBeInstanceOf(StorageError);
    expect((error as StorageError).code).toBe("access-denied");
  });

  it("grants and then revokes a recipient", async () => {
    const recipientAddress = wallets.recipient.toSuiAddress();
    const before = await recipient.adapter
      .retrieve(privateRecord.morseFileId, { sessionKey: await sessionKeyFor(wallets.recipient, recipient.suiClient, packageId()) })
      .catch((e) => e);
    expect((before as StorageError).code).toBe("access-denied");

    await owner.adapter.addRecipient(privateRecord.morseFileId, recipientAddress);
    expect((await owner.adapter.getFile(privateRecord.morseFileId)).members).toContain(recipientAddress);
    const granted = await recipient.adapter.retrieve(privateRecord.morseFileId, {
      sessionKey: await sessionKeyFor(wallets.recipient, recipient.suiClient, packageId()),
    });
    expect(new TextDecoder().decode(granted.bytes)).toBe(secretText);
    expect(granted.name).toBe(secretName);

    let discovered = false;
    for (let attempt = 0; attempt < 6 && !discovered; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 3_000));
      const shared = await discoverSharedFiles(recipient.adapter, recipientAddress);
      discovered = shared.some((entry) => entry.morseFileId === privateRecord.morseFileId && entry.encrypted);
    }
    expect(discovered).toBe(true);

    await owner.adapter.removeRecipient(privateRecord.morseFileId, recipientAddress);
    expect((await owner.adapter.getFile(privateRecord.morseFileId)).members).not.toContain(recipientAddress);
    expect(await describeSharedFile(recipient.adapter, privateRecord.morseFileId, recipientAddress)).toBeNull();

    // Known limit of revocation: a Seal client that already fetched the key keeps it in memory, so the
    // same session can still decrypt. Revocation stops new key releases; it cannot take back keys or
    // copies a recipient already has. The UI says so when removing a recipient.
    const cached = await recipient.adapter.retrieve(privateRecord.morseFileId, {
      sessionKey: await sessionKeyFor(wallets.recipient, recipient.suiClient, packageId()),
    });
    expect(new TextDecoder().decode(cached.bytes)).toBe(secretText);

    // A fresh client must go back to the key servers, which now refuse. Allow a few seconds for the key
    // servers' fullnodes to see the removal.
    let revokedCode: string | undefined;
    for (let attempt = 0; attempt < 5 && revokedCode !== "access-denied"; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 3_000));
      const fresh = createTestAdapter(wallets.recipient);
      const result = await fresh.adapter
        .retrieve(privateRecord.morseFileId, { sessionKey: await sessionKeyFor(wallets.recipient, fresh.suiClient, packageId()) })
        .catch((e) => e);
      revokedCode = result instanceof StorageError ? result.code : "decrypted";
    }
    expect(revokedCode).toBe("access-denied");
  });

  it("uploads a public file through Morse with no Seal policy and reads it back", async () => {
    const bytes = new TextEncoder().encode(`public notice ${crypto.randomUUID()}`);
    const { record, verified } = await owner.adapter.upload({
      file: { name: "notice.txt", mimeType: "text/plain", bytes },
      mode: "none",
      epochs: 1,
      ownerArcAddress: null,
    });
    console.info("public upload", { morseFileId: record.morseFileId, blobId: record.walrusBlobId, tx: record.txDigest });
    expect(verified).toBe(true);
    expect(record.encryption).toBe("none");
    expect(record.seal).toBeNull();
    expect(record.storedDigest).toBe(record.contentDigest);
    expect(await owner.adapter.getSealPrefix(record.morseFileId)).toBeNull();
    const file = await owner.adapter.getFile(record.morseFileId);
    expect(file.name).toBe(record.onChainName);
    expect(file.contentType).toBe("text/plain");

    const result = await outsider.adapter.retrieve(record.morseFileId, { expected: { storedDigest: record.storedDigest } });
    expect(result.encrypted).toBe(false);
    expect(new TextDecoder().decode(result.bytes)).toBe(new TextDecoder().decode(bytes));
    publicRecord = record;
  });

  it("extends Walrus storage for a Morse-uploaded blob", async () => {
    const before = await owner.adapter.readBlobStorage(publicRecord.walrusBlobObjectId);
    const transaction = buildExtendTransaction(owner.profile, owner.suiClient, publicRecord.walrusBlobObjectId, 1);
    transaction.setSender(wallets.owner.toSuiAddress());
    const result = await wallets.owner.signAndExecuteTransaction({ transaction, client: owner.suiClient });
    await owner.suiClient.core.waitForTransaction({ result });
    const after = await owner.adapter.readBlobStorage(publicRecord.walrusBlobObjectId);
    expect(after!.endEpoch).toBe(before!.endEpoch + 1);
  });

  it("deletes the Morse entry and then the Walrus blob", async () => {
    await owner.adapter.deleteFile(publicRecord.morseFileId);
    const gone = await owner.adapter.getFile(publicRecord.morseFileId).catch((e) => e);
    expect(gone).toBeInstanceOf(StorageError);

    const transaction = buildDeleteBlobTransaction(owner.profile, owner.suiClient, publicRecord.walrusBlobObjectId, wallets.owner.toSuiAddress());
    transaction.setSender(wallets.owner.toSuiAddress());
    const result = await wallets.owner.signAndExecuteTransaction({ transaction, client: owner.suiClient });
    await owner.suiClient.core.waitForTransaction({ result });
    expect(await owner.adapter.readBlobStorage(publicRecord.walrusBlobObjectId)).toBeNull();
  });

  it("quotes live storage cost, relay tip, balances and expiry", async () => {
    const quote = await quoteUpload({
      profile: owner.profile,
      suiClient: owner.suiClient,
      owner: wallets.owner.toSuiAddress(),
      size: 1024 * 1024,
      mode: "seal",
      epochs: 2,
    });
    expect(quote.storageWalMist).toBeGreaterThan(0n);
    expect(quote.relayTipSuiMist).toBeGreaterThanOrEqual(0n);
    expect(quote.walBalanceMist).toBeGreaterThan(0n);
    expect(quote.timing.maxEpochsAhead).toBeGreaterThan(1);
    // Two epochs from now, at most two epochs plus a little slack away.
    expect(quote.expiresAtMs).not.toBeNull();
    expect(quote.expiresAtMs!).toBeGreaterThan(Date.now());
    expect(quote.expiresAtMs!).toBeLessThanOrEqual(Date.now() + 2 * quote.timing.epochDurationMs + 60_000);
    expect(insufficientFundsMessage(quote)).toBeNull();

    const outsiderQuote = await quoteUpload({
      profile: owner.profile,
      suiClient: owner.suiClient,
      owner: wallets.outsider.toSuiAddress(),
      size: 1024,
      mode: "none",
      epochs: 1,
    });
    expect(outsiderQuote.hasEnoughWal).toBe(false);
    expect(insufficientFundsMessage(outsiderQuote)).toMatch(/does not swap/);
  });

  it("refuses to share a public file as if it were access-controlled", async () => {
    const error = await owner.adapter
      .upload({
        file: { name: "x.txt", mimeType: "text/plain", bytes: new Uint8Array([1]) },
        mode: "none",
        epochs: 1,
        ownerArcAddress: null,
        recipients: [wallets.recipient.toSuiAddress()],
      })
      .catch((e) => e);
    expect((error as StorageError).code).toBe("validation");
  });
});
