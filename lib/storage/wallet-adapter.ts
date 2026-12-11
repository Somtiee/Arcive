import {
  ContractAbortError,
  TransportError,
  toSuiAddress,
  toSuiObjectId,
  type AbortModule,
  type SimulationReturnValues,
  type SuiAddress,
  type TxCreatedObject,
  type TxDeletedObject,
  type TxReceipt,
  type WalletAdapter,
} from "@arcadiasystems/morse-sdk";
import { SimulationError } from "@mysten/sui/client";
import type { SuiGrpcClient } from "@mysten/sui/grpc";
import type { Transaction } from "@mysten/sui/transactions";

/**
 * Morse `WalletAdapter` for a wallet that can only sign finished transaction bytes.
 *
 * Morse ships `KeypairAdapter`, which hands a `Signer` to `client.signAndExecuteTransaction`. That calls
 * the raw-byte `signer.signTransaction`, which browser wallets (and Morse's own `WalletStandardSigner`)
 * do not expose. This adapter builds the transaction over gRPC, asks the caller to sign the bytes (a
 * wallet popup in the browser, a keypair in tests), executes over gRPC and normalises the effects into
 * the same `TxReceipt` and error shapes as `KeypairAdapter`.
 */

export type SignTransactionBytes = (bytes: Uint8Array) => Promise<{ signature: string }>;

const TX_INCLUDE = { effects: true, objectTypes: true } as const;
const SIM_INCLUDE = { effects: true, commandResults: true } as const;
const KNOWN_ABORT_MODULES = new Set<string>(["publication", "collection", "entry", "recipient_file"]);

type Client = Pick<SuiGrpcClient, "core" | "simulateTransaction">;

export class BytesSigningWalletAdapter implements WalletAdapter {
  readonly address: SuiAddress;
  readonly #client: Client;
  readonly #signBytes: SignTransactionBytes;
  readonly #onSubmitted?: (digest: string) => void;

  constructor(options: {
    address: string;
    client: Client;
    signBytes: SignTransactionBytes;
    /** Called once the signed transaction was accepted by the fullnode, before finality. */
    onSubmitted?: (digest: string) => void;
  }) {
    this.address = toSuiAddress(options.address);
    this.#client = options.client;
    this.#signBytes = options.signBytes;
    this.#onSubmitted = options.onSubmitted;
  }

  async signAndExecuteTransaction(tx: Transaction, signal?: AbortSignal): Promise<TxReceipt> {
    tx.setSenderIfNotSet(this.address);
    const bytes = await callClient("buildTransaction", () => tx.build({ client: this.#client as SuiGrpcClient }));
    signal?.throwIfAborted();
    // Wallet rejections propagate untouched so the caller can tell them apart from network failures.
    const { signature } = await this.#signBytes(bytes);

    const submitted = await callClient("executeTransaction", () =>
      this.#client.core.executeTransaction({ transaction: bytes, signatures: [signature], include: TX_INCLUDE, signal }),
    );
    if (submitted.$kind === "FailedTransaction") throw mapFailedTransaction(submitted.FailedTransaction);
    this.#onSubmitted?.(submitted.Transaction.digest);

    const final = await callClient("waitForTransaction", () =>
      this.#client.core.waitForTransaction({ result: submitted, include: TX_INCLUDE, signal }),
    );
    if (final.$kind === "FailedTransaction") throw mapFailedTransaction(final.FailedTransaction);
    return parseReceipt(final.Transaction);
  }

  async simulateTransaction(tx: Transaction, signal?: AbortSignal): Promise<SimulationReturnValues> {
    tx.setSenderIfNotSet(this.address);
    const result = await callClient("simulateTransaction", () =>
      this.#client.simulateTransaction({ transaction: tx, include: SIM_INCLUDE, signal }),
    );
    if (result.$kind === "FailedTransaction") throw mapFailedTransaction(result.FailedTransaction);
    const commandResults = result.commandResults;
    if (!commandResults) {
      throw new TransportError("Simulation result missing commandResults", { operation: "sui.simulateTransaction" });
    }
    return commandResults.map((command) => command.returnValues.map((value) => value.bcs));
  }
}

async function callClient<T>(operation: string, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (cause) {
    if (cause instanceof SimulationError) {
      const abort = cause.executionError?.MoveAbort;
      const mapped = abort ? mapMoveAbort(abort) : null;
      if (mapped) throw mapped;
    }
    throw new TransportError(`${operation} failed`, { cause, operation: `sui.${operation}` });
  }
}

type MoveAbortLike = { abortCode: string | number | bigint; location?: { module?: string } };

function mapMoveAbort(abort: MoveAbortLike): ContractAbortError | null {
  const moduleName = abort.location?.module;
  const code = Number(abort.abortCode);
  if (moduleName && KNOWN_ABORT_MODULES.has(moduleName) && Number.isFinite(code)) {
    return ContractAbortError.fromAbortCode(moduleName as AbortModule, code);
  }
  return null;
}

type FailedLike = {
  effects?: { status: { success: boolean; error?: { message: string; MoveAbort?: MoveAbortLike } | null } } | null;
};

function mapFailedTransaction(failed: FailedLike): Error {
  const status = failed.effects?.status;
  if (status && !status.success && status.error) {
    const mapped = status.error.MoveAbort ? mapMoveAbort(status.error.MoveAbort) : null;
    if (mapped) return mapped;
    return new TransportError(`Transaction execution failed: ${status.error.message}`, {
      operation: "sui.executeTransaction",
    });
  }
  return new TransportError("Transaction failed without an effects status", { operation: "sui.executeTransaction" });
}

type FinalTransaction = {
  digest: string;
  effects?: {
    gasUsed: { computationCost: string; storageCost: string; storageRebate: string };
    changedObjects: { objectId: string; idOperation: string }[];
  } | null;
  objectTypes?: Record<string, string> | null;
};

export function parseReceipt(tx: FinalTransaction): TxReceipt {
  const effects = tx.effects;
  if (!effects) {
    throw new TransportError("Transaction effects missing", { operation: "sui.waitForTransaction" });
  }
  const objectTypes = tx.objectTypes ?? {};
  const createdObjects: TxCreatedObject[] = [];
  const deletedObjects: TxDeletedObject[] = [];
  for (const change of effects.changedObjects) {
    if (change.idOperation === "Created") {
      const objectType = objectTypes[change.objectId];
      if (objectType !== undefined) createdObjects.push({ objectId: toSuiObjectId(change.objectId), objectType });
    } else if (change.idOperation === "Deleted") {
      deletedObjects.push({ objectId: toSuiObjectId(change.objectId) });
    }
  }
  const gas = effects.gasUsed;
  return {
    digest: tx.digest,
    gasUsedMist: BigInt(gas.computationCost) + BigInt(gas.storageCost) - BigInt(gas.storageRebate),
    createdObjects,
    deletedObjects,
  };
}
