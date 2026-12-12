"use client";

import { addRecipient, removeRecipient, transferRecipientFileOwnership } from "@arcadiasystems/morse-sdk";
import type { SuiGrpcClient } from "@mysten/sui/grpc";
import type { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";

import { listAllOwnedObjectRows } from "@/lib/sui/queries";
import type { StorageProfile } from "@/lib/storage/profile";
import { BytesSigningWalletAdapter } from "@/lib/storage/wallet-adapter";

/**
 * Replacing an ARCIVE key: moves what the old key controls to the next key, so a key that may be
 * compromised can be retired without losing files or funds.
 *
 *  1. Each ARCIVE file owned by the old key: encrypted files add the new key as a member first, then Morse
 *     ownership moves to the new key (signed and paid by the old key).
 *  2. One transaction sends the old key's Walrus Blob objects, its WAL and all of its remaining SUI to the
 *     new key. Blobs must move too: renewing or deleting storage needs the Blob's owner.
 *  3. Encrypted files remove the old key as a member (signed and paid by the new key).
 *
 * Every step is a real Sui transaction. A step that fails is reported and the rest still run, so the user
 * can see exactly what moved.
 */

export type RotationFile = { morseFileId: string; encrypted: boolean; label: string };

export type RotationReport = {
  movedFiles: { label: string; morseFileId: string }[];
  failedFiles: { label: string; morseFileId: string; reason: string }[];
  sweepDigest: string | null;
  movedBlobs: number;
  movedWalCoins: number;
  sweepError: string | null;
  digests: string[];
};

export type RotationStep = { label: string; state: "running" | "done" | "failed"; detail?: string };

type Morse = StorageProfile["morse"];

function adapterFor(key: Ed25519Keypair, client: SuiGrpcClient, digests: string[]) {
  return new BytesSigningWalletAdapter({
    address: key.toSuiAddress(),
    client,
    signBytes: (bytes) => key.signTransaction(bytes),
    onSubmitted: (digest) => digests.push(digest),
  });
}

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error)).split("\n")[0].slice(0, 200);

export async function replaceArciveKey(input: {
  client: SuiGrpcClient;
  morse: Morse;
  walCoinType: string;
  oldKey: Ed25519Keypair;
  newKey: Ed25519Keypair;
  files: RotationFile[];
  onStep?: (step: RotationStep) => void;
}): Promise<RotationReport> {
  const { client, morse, walCoinType, oldKey, newKey, files, onStep } = input;
  const oldAddress = oldKey.toSuiAddress();
  const newAddress = newKey.toSuiAddress();
  const digests: string[] = [];
  const report: RotationReport = {
    movedFiles: [],
    failedFiles: [],
    sweepDigest: null,
    movedBlobs: 0,
    movedWalCoins: 0,
    sweepError: null,
    digests,
  };
  const oldAdapter = adapterFor(oldKey, client, digests);
  const newAdapter = adapterFor(newKey, client, digests);

  // 1. Hand each file to the new key.
  for (const file of files) {
    const step = `Move ${file.label}`;
    onStep?.({ label: step, state: "running" });
    try {
      if (file.encrypted) await addRecipient(oldAdapter, morse, { fileId: file.morseFileId as never, recipient: newAddress as never });
      await transferRecipientFileOwnership(oldAdapter, morse, { fileId: file.morseFileId as never, newOwner: newAddress as never });
      report.movedFiles.push({ label: file.label, morseFileId: file.morseFileId });
      onStep?.({ label: step, state: "done" });
    } catch (error) {
      report.failedFiles.push({ label: file.label, morseFileId: file.morseFileId, reason: reason(error) });
      onStep?.({ label: step, state: "failed", detail: reason(error) });
    }
  }

  // 2. Send storage objects, WAL and all remaining SUI to the new key.
  const sweepLabel = "Move SUI, WAL and Walrus storage";
  onStep?.({ label: sweepLabel, state: "running" });
  try {
    const owned = await listAllOwnedObjectRows(oldAddress);
    const walCoin = `0x2::coin::Coin<${walCoinType}>`;
    const blobs: string[] = [];
    const walCoins: string[] = [];
    for (const row of owned) {
      const type = row.data?.type ?? "";
      if (!row.data) continue;
      if (/::blob::Blob$/.test(type)) blobs.push(row.data.objectId);
      else if (type === walCoin) walCoins.push(row.data.objectId);
    }
    const { balance } = await client.core.getBalance({ owner: oldAddress });
    if (BigInt(balance.balance ?? "0") === BigInt(0)) {
      throw new Error("The old key has no SUI to pay for moving its storage and WAL.");
    }
    const tx = new Transaction();
    tx.setSender(oldAddress);
    tx.transferObjects([...blobs.map((id) => tx.object(id)), ...walCoins.map((id) => tx.object(id)), tx.gas], newAddress);
    const receipt = await oldAdapter.signAndExecuteTransaction(tx);
    report.sweepDigest = receipt.digest;
    report.movedBlobs = blobs.length;
    report.movedWalCoins = walCoins.length;
    onStep?.({ label: sweepLabel, state: "done", detail: `${blobs.length} storage objects, ${walCoins.length} WAL coins` });
  } catch (error) {
    report.sweepError = reason(error);
    onStep?.({ label: sweepLabel, state: "failed", detail: reason(error) });
  }

  // 3. Encrypted files: the old key stops being able to decrypt them. Needs SUI on the new key.
  if (report.sweepDigest) {
    for (const file of files.filter((f) => f.encrypted && report.movedFiles.some((m) => m.morseFileId === f.morseFileId))) {
      const step = `Remove the old key from ${file.label}`;
      onStep?.({ label: step, state: "running" });
      try {
        await removeRecipient(newAdapter, morse, { fileId: file.morseFileId as never, recipient: oldAddress as never });
        onStep?.({ label: step, state: "done" });
      } catch (error) {
        onStep?.({ label: step, state: "failed", detail: reason(error) });
      }
    }
  }
  return report;
}
