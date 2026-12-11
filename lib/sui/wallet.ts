import { isValidSuiAddress } from "@mysten/sui/utils";

import { getSuiClient } from "./client";
import { getWalCoinType } from "./walrus-network";

/**
 * Sui wallet balances. ARCIVE does not swap tokens: users fund their wallet with SUI (gas and fees)
 * and WAL (Walrus storage) themselves.
 */

const MIST_PER_UNIT = 1_000_000_000;

export type TokenBalance = {
  /** Base units (MIST for SUI, FROST for WAL), both 9 decimals. */
  totalMist: bigint;
  /** Display amount. Not for arithmetic on large balances. */
  total: number;
};

async function getBalance(address: string, coinType?: string): Promise<TokenBalance> {
  if (!isValidSuiAddress(address)) {
    throw new Error("Invalid wallet address for balance check.");
  }
  const { balance } = await getSuiClient().core.getBalance({ owner: address, coinType });
  const totalMist = BigInt(balance.balance ?? "0");
  return { totalMist, total: Number(totalMist) / MIST_PER_UNIT };
}

export async function getSuiBalance(address: string) {
  const balance = await getBalance(address);
  return { totalMist: balance.totalMist, totalSui: balance.total };
}

export async function getWALBalance(address: string) {
  const balance = await getBalance(address, await getWalCoinType());
  return { totalMist: balance.totalMist, totalWal: balance.total };
}

/** WAL amount in FROST, for display. */
export function formatWal(frost: bigint, fractionDigits = 4) {
  return `${(Number(frost) / MIST_PER_UNIT).toFixed(fractionDigits)} WAL`;
}

export class InsufficientWalError extends Error {
  constructor(
    readonly requiredWal: number,
    readonly balanceWal: number,
    purpose: string,
  ) {
    super(
      `You need about ${requiredWal.toFixed(4)} WAL to ${purpose}, but this wallet holds ${balanceWal.toFixed(4)} WAL. ` +
        "Add WAL to your wallet and try again.",
    );
    this.name = "InsufficientWalError";
  }
}

/** Throws {@link InsufficientWalError} when the wallet cannot pay `requiredWalMist` of storage. */
export async function assertWalBalance(address: string, requiredWalMist: bigint, purpose: string) {
  if (requiredWalMist <= 0n) {
    return;
  }
  const balance = await getWALBalance(address);
  if (balance.totalMist < requiredWalMist) {
    throw new InsufficientWalError(Number(requiredWalMist) / MIST_PER_UNIT, balance.totalWal, purpose);
  }
}
