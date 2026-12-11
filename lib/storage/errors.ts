import {
  BlobExpiredError,
  ConfigurationError,
  ContractAbortError,
  NotFoundError,
  SealError,
  TransportError,
  UncertifiedBlobError,
  UnsupportedWalletSchemeError,
  ValidationError,
} from "@arcadiasystems/morse-sdk";

import { InsufficientWalError } from "@/lib/sui/wallet";

import { EnvelopeError } from "./envelope";
import { NetworkMismatchError } from "./profile";

/**
 * One error type for the storage engine, with a stable code the UI can branch on, a retry hint and a
 * message that is safe to show. Messages never include credentials: anything that looks like a key or
 * bearer token is redacted before it leaves this module.
 */

export type StorageErrorCode =
  | "cancelled"
  | "wallet-rejected"
  | "network"
  | "insufficient-wal"
  | "insufficient-sui"
  | "access-denied"
  | "session-expired"
  | "blob-missing"
  | "storage-expired"
  | "integrity"
  | "uncertified"
  | "contract-abort"
  | "network-mismatch"
  | "unsupported-wallet"
  | "unavailable"
  | "validation"
  | "unknown";

const RETRYABLE: ReadonlySet<StorageErrorCode> = new Set(["network", "session-expired"]);

export class StorageError extends Error {
  readonly retryable: boolean;
  constructor(
    readonly code: StorageErrorCode,
    message: string,
    readonly detail?: { blobId?: string; blobObjectId?: string },
    options?: { cause?: unknown },
  ) {
    super(redactSecrets(message), options);
    this.name = "StorageError";
    this.retryable = RETRYABLE.has(code);
  }
}

/** `name: value` pairs whose value is a credential. An auth scheme word (Bearer, Basic) is kept. */
const NAMED_SECRET = /(x-api-key|api[_-]?key|authorization|bearer)(["'\s:=]+)((?:bearer|basic|token)\s+)?([^\s"',;]+)/gi;
/** Credentials recognisable on their own. */
const BARE_SECRETS = [/suiprivkey1[0-9a-z]+/gi];

export function redactSecrets(text: string): string {
  let out = text.replace(
    NAMED_SECRET,
    (_match, name: string, separator: string, scheme: string | undefined) => `${name}${separator}${scheme ?? ""}[redacted]`,
  );
  for (const pattern of BARE_SECRETS) out = out.replace(pattern, "[redacted]");
  return out;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : typeof error === "string" ? error : "";
}

export function isUserRejection(error: unknown): boolean {
  const text = messageOf(error).toLowerCase();
  return /reject|denied by user|user denied|cancel|declined/.test(text);
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException ? error.name === "AbortError" : (error as { name?: string })?.name === "AbortError";
}

/** Normalises anything thrown by the storage engine, Morse, Seal, Walrus or the wallet. */
export function toStorageError(error: unknown): StorageError {
  if (error instanceof StorageError) return error;
  if (isAbort(error)) return new StorageError("cancelled", "The operation was cancelled.", undefined, { cause: error });
  if (error instanceof InsufficientWalError) {
    return new StorageError("insufficient-wal", error.message, undefined, { cause: error });
  }
  if (error instanceof NetworkMismatchError) {
    return new StorageError("network-mismatch", error.message, undefined, { cause: error });
  }
  if (error instanceof EnvelopeError) return new StorageError("integrity", error.message, undefined, { cause: error });
  if (error instanceof UncertifiedBlobError) {
    return new StorageError(
      "uncertified",
      "The file reached Walrus but the registration transaction did not complete, so it was not certified. " +
        "Its storage stays reserved until it expires. Upload again to register a usable copy.",
      { blobId: error.blobId, blobObjectId: error.blobObjectId },
      { cause: error },
    );
  }
  if (error instanceof BlobExpiredError) {
    return new StorageError(
      "storage-expired",
      `This file's Walrus storage ended at epoch ${error.endEpoch} (current epoch ${error.currentEpoch}). The content is no longer retrievable.`,
      undefined,
      { cause: error },
    );
  }
  if (error instanceof NotFoundError) {
    return new StorageError(
      error.resource === "blob" ? "blob-missing" : "unknown",
      error.resource === "blob"
        ? "Walrus does not have this blob. It may have expired or never been certified."
        : `The ${error.resource} was not found on chain.`,
      undefined,
      { cause: error },
    );
  }
  if (error instanceof SealError) {
    if (error.code === "no-access") {
      return new StorageError(
        "access-denied",
        "Seal key servers refused to release the decryption key: this Sui wallet is not an authorised recipient of the file.",
        undefined,
        { cause: error },
      );
    }
    if (error.code === "session-expired") {
      return new StorageError("session-expired", "Your decryption session expired. Sign in to Seal again.", undefined, {
        cause: error,
      });
    }
    if (error.code === "rate-limited") {
      return new StorageError("network", "Seal key servers are rate-limiting requests. Try again shortly.", undefined, {
        cause: error,
      });
    }
    return new StorageError("integrity", "The file could not be decrypted. The ciphertext may be corrupt.", undefined, {
      cause: error,
    });
  }
  if (error instanceof UnsupportedWalletSchemeError) {
    return new StorageError(
      "unsupported-wallet",
      "This Sui wallet's account type cannot sign for Walrus and Seal. Use an Ed25519 account (Slush or Suiet).",
      undefined,
      { cause: error },
    );
  }
  if (error instanceof ContractAbortError) {
    return new StorageError("contract-abort", `The Morse contract rejected the transaction (${error.reason}).`, undefined, {
      cause: error,
    });
  }
  if (error instanceof ConfigurationError) {
    return new StorageError("unavailable", error.message, undefined, { cause: error });
  }
  if (error instanceof ValidationError) return new StorageError("validation", error.message, undefined, { cause: error });
  if (isUserRejection(error)) {
    return new StorageError("wallet-rejected", "You declined the request in your wallet.", undefined, { cause: error });
  }
  const text = messageOf(error);
  const taggedCode = (error as { code?: unknown } | null)?.code;
  if (taggedCode === "blob-missing" || taggedCode === "network") {
    return new StorageError(taggedCode, text, undefined, { cause: error });
  }
  if (/insufficient balance of .*::wal::wal/i.test(text)) {
    return new StorageError("insufficient-wal", "This wallet does not hold enough WAL for Walrus storage.", undefined, {
      cause: error,
    });
  }
  if (/insufficientgas|insufficient gas|gasbalancetoolow|no valid gas coins/i.test(text)) {
    return new StorageError("insufficient-sui", "This wallet does not hold enough SUI to pay network gas.", undefined, {
      cause: error,
    });
  }
  if (
    error instanceof TransportError ||
    /timeout|timed out|failed to fetch|network|econnreset|429|502|503|504|notenoughblobconfirmations/i.test(text)
  ) {
    return new StorageError("network", "The network request failed. It is safe to try again.", undefined, {
      cause: error,
    });
  }
  return new StorageError("unknown", text || "Something went wrong.", undefined, { cause: error });
}

/** Retries `run` on retryable storage errors with linear backoff. Never retries wallet prompts. */
export async function withRetry<T>(
  run: () => Promise<T>,
  options: { attempts?: number; baseDelayMs?: number; signal?: AbortSignal } = {},
): Promise<T> {
  const attempts = options.attempts ?? 3;
  const base = options.baseDelayMs ?? 1000;
  let last: StorageError | null = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    options.signal?.throwIfAborted();
    try {
      return await run();
    } catch (error) {
      last = toStorageError(error);
      if (!last.retryable || attempt === attempts - 1) throw last;
      await new Promise((resolve) => setTimeout(resolve, base * (attempt + 1)));
    }
  }
  throw last ?? new StorageError("unknown", "Retry failed.");
}
