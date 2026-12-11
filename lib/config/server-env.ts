import "server-only";

import { isValidSuiAddress } from "@mysten/sui/utils";

/**
 * Server-only environment. Values are validated when first used, not at import time, so
 * `next build` can collect route data without production secrets present.
 */

export class MissingServerEnvError extends Error {
  constructor(variable: string, detail?: string) {
    super(`Missing or invalid ${variable} in the server environment.${detail ? ` ${detail}` : ""}`);
    this.name = "MissingServerEnvError";
  }
}

/** Sui address that receives ARCIVE service fees on uploads and shares. */
export function getTreasuryAddress(): string {
  const value = process.env.TREASURY_ADDRESS?.trim();
  if (!value || !isValidSuiAddress(value)) {
    throw new MissingServerEnvError("TREASURY_ADDRESS", "It must be a Sui address (0x followed by 64 hex characters).");
  }
  return value;
}
