"use client";

import { toBase64 } from "@mysten/bcs";
import { useCurrentAccount, useSignTransaction } from "@mysten/dapp-kit";
import type { Transaction } from "@mysten/sui/transactions";
import { useCallback, useState } from "react";

import { getNetworkConfig } from "@/lib/config/networks";
import { getSuiClient } from "@/lib/sui/client";

export type ExecutedTransaction = { digest: string };

export type SuiTransactionExecutor = (transaction: Transaction) => Promise<ExecutedTransaction>;

export class SuiTransactionFailedError extends Error {
  constructor(
    readonly digest: string,
    detail: string,
  ) {
    super(`Transaction ${digest} failed on-chain: ${detail}`);
    this.name = "SuiTransactionFailedError";
  }
}

/**
 * The one way UI code submits Sui transactions.
 *
 * dapp-kit 1.x resolves and executes through a JSON-RPC client, and public Sui fullnodes no longer serve
 * JSON-RPC. So the transaction is built here with the gRPC client (gas, object versions and intents such
 * as Walrus's WAL `coinWithBalance`), the wallet only signs the finished bytes, and the signed bytes are
 * executed over gRPC. Waiting for the transaction before returning means follow-up reads (the Walrus
 * upload step looks up the registered blob by digest) see its effects.
 */
export function useSuiTransactionExecutor() {
  const account = useCurrentAccount();
  const { mutateAsync: signTransaction } = useSignTransaction();
  const [pendingCount, setPendingCount] = useState(0);

  const executeTransaction = useCallback<SuiTransactionExecutor>(
    async (transaction) => {
      if (!account) {
        throw new Error("Connect a Sui wallet first.");
      }
      setPendingCount((count) => count + 1);
      try {
        const client = getSuiClient();
        transaction.setSenderIfNotSet(account.address);
        const built = await transaction.build({ client });

        const { signature } = await signTransaction({
          transaction: toBase64(built),
          account,
          chain: getNetworkConfig().sui.walletChain,
        });

        const result = await client.core.executeTransaction({ transaction: built, signatures: [signature] });
        const executed = result.$kind === "Transaction" ? result.Transaction : result.FailedTransaction;
        if (!executed.status.success) {
          throw new SuiTransactionFailedError(executed.digest, executed.status.error.message);
        }
        await client.core.waitForTransaction({ result });
        return { digest: executed.digest };
      } finally {
        setPendingCount((count) => count - 1);
      }
    },
    [account, signTransaction],
  );

  return { executeTransaction, isPending: pendingCount > 0 };
}
