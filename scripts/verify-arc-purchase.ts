/**
 * Live check of ARCIVE's Arc payment verification against Arc Testnet. Read-only: it sends no
 * transactions and needs no keys.
 *
 *   npx tsx scripts/verify-arc-purchase.ts [txHash ...]
 *
 * With no arguments it finds the most recent PurchaseCompleted events emitted by the configured
 * marketplace and verifies each one. It also runs negative checks against real transactions that
 * are not purchases (the deployment transaction) and a hash that does not exist.
 */

import { createPublicClient, http, parseEventLogs, TransactionReceiptNotFoundError, type Address, type Hex } from "viem";

import { ARCIVE_MARKETPLACE_ABI } from "../lib/arc/abi";
import { PurchaseVerificationError, verifyPurchaseOnChain } from "../lib/arc/marketplace";

const RPC = process.env.ARC_TESTNET_RPC_URL ?? "https://rpc.testnet.arc.io";
const MARKETPLACE = (process.env.ARC_MARKETPLACE ?? "0x6E4dB190Dc257FeF579C7a943224B3a6B8f85e39") as Address;
const DEPLOY_TX = "0xb756e1d0ddba61a235d1abbe41ccb9516540581a6f68d289dd48e0805f7df361" as Hex;

// The public RPC rate-limits bursts; retry with backoff instead of failing the run.
const client = createPublicClient({ transport: http(RPC, { retryCount: 6, retryDelay: 1_500 }) });

async function findPurchases(): Promise<Hex[]> {
  const latest = await client.getBlockNumber();
  const hashes: Hex[] = [];
  const window = 10_000n;
  for (let to = latest, i = 0; i < 60 && to > 0n && hashes.length < 3; i++) {
    const from = to > window ? to - window + 1n : 0n;
    const logs = await client.getLogs({ address: MARKETPLACE, fromBlock: from, toBlock: to });
    for (const log of parseEventLogs({ abi: ARCIVE_MARKETPLACE_ABI, eventName: "PurchaseCompleted", logs }).reverse()) {
      if (log.transactionHash && !hashes.includes(log.transactionHash)) hashes.push(log.transactionHash);
    }
    to = from - 1n;
  }
  return hashes;
}

async function expectRejection(label: string, hash: Hex, marketplace: Address = MARKETPLACE) {
  try {
    await verifyPurchaseOnChain(hash, { client, marketplace });
    console.log(`FAIL  ${label}: was accepted`);
    process.exitCode = 1;
  } catch (err) {
    if (err instanceof PurchaseVerificationError) {
      console.log(`PASS  ${label}: rejected (${err.code})`);
    } else if (err instanceof TransactionReceiptNotFoundError) {
      console.log(`PASS  ${label}: rejected (no receipt on chain)`);
    } else {
      // A transport error proves nothing about the verifier.
      console.log(`INCONCLUSIVE  ${label}: ${(err as Error).name}: ${(err as Error).message.split("\n")[0]}`);
      process.exitCode = 1;
    }
  }
}

async function main() {
  console.log(`Arc RPC ${RPC}\nMarketplace ${MARKETPLACE}\nChain id ${await client.getChainId()}\n`);
  const args = process.argv.slice(2) as Hex[];
  const hashes = args.length ? args : await findPurchases();
  if (hashes.length === 0) console.log("No PurchaseCompleted events found in the scanned window.");
  for (const hash of hashes) {
    try {
      const v = await verifyPurchaseOnChain(hash, { client, marketplace: MARKETPLACE });
      const p = v.purchase;
      console.log(
        `PASS  ${hash}\n      purchase #${p.purchaseId} listing #${p.listingId} block ${v.blockNumber}\n      buyer ${p.buyer} seller ${p.seller}\n      price ${p.price} wei fee ${p.protocolFee} wei`,
      );
    } catch (err) {
      console.log(`FAIL  ${hash}: ${(err as Error).message}`);
      process.exitCode = 1;
    }
  }
  console.log("");
  await expectRejection("deployment tx (not a purchase)", DEPLOY_TX);
  if (hashes[0]) await expectRejection("real purchase checked against another contract address", hashes[0], "0x000000000000000000000000000000000000dEaD");
  await expectRejection("nonexistent tx hash", `0x${"0".repeat(63)}1`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
