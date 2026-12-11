import type { SuiGrpcClient } from "@mysten/sui/grpc";

import { getSuiBalance, getWALBalance } from "@/lib/sui/wallet";

import type { StorageProfile } from "./profile";
import type { EncryptionMode } from "./types";
import { epochClockFromStaking, estimateEpochEndMs, type EpochClock } from "./epochs";
import { createProfileWalrusClient } from "./walrus";

/**
 * Live storage pricing and balance checks. Every figure comes from chain state (Walrus system object,
 * staking object, upload relay tip config, wallet balances). Nothing is estimated from constants except
 * where labelled: the SUI gas reserve, because gas is only known once the wallet builds the transaction.
 * ARCIVE never swaps tokens to cover a shortfall.
 */

const MIST_PER_UNIT = 1_000_000_000n;
/** Headroom for the two upload transactions' gas. A floor, not a quote: the wallet shows the real gas. */
export const SUI_GAS_RESERVE_MIST = 50_000_000n;
/** Seal ciphertext plus the ARCIVE envelope header is slightly larger than the file. */
const ENCRYPTION_OVERHEAD_BYTES = 2_048;
export const DEFAULT_MAX_EPOCHS = 53;

export type WalrusTiming = EpochClock & {
  maxEpochsAhead: number;
};

export type UploadCostQuote = {
  storedSize: number;
  epochs: number;
  storageWalMist: bigint;
  relayTipSuiMist: bigint;
  gasReserveSuiMist: bigint;
  walBalanceMist: bigint;
  suiBalanceMist: bigint;
  hasEnoughWal: boolean;
  hasEnoughSui: boolean;
  /** Approximate; see lib/storage/epochs.ts. Null when the epoch duration is unknown. */
  expiresAtMs: number | null;
  timing: WalrusTiming;
};

export function formatTokenAmount(mist: bigint, symbol: "WAL" | "SUI", digits = 4) {
  const whole = mist / MIST_PER_UNIT;
  const fraction = (mist % MIST_PER_UNIT).toString().padStart(9, "0").slice(0, digits);
  return `${whole.toString()}.${fraction} ${symbol}`;
}

export async function fetchWalrusTiming(profile: StorageProfile, suiClient: SuiGrpcClient): Promise<WalrusTiming> {
  const walrus = createProfileWalrusClient(profile, suiClient);
  const [staking, system] = await Promise.all([walrus.stakingState(), walrus.systemState()]);
  const maxEpochsAhead = Number(system.future_accounting?.length);
  return {
    ...epochClockFromStaking(staking),
    maxEpochsAhead: Number.isFinite(maxEpochsAhead) && maxEpochsAhead > 0 ? maxEpochsAhead : DEFAULT_MAX_EPOCHS,
  };
}

/** Approximate wall-clock end of a storage period that ends at `endEpoch` (null if unknown). */
export function epochEndMs(timing: WalrusTiming, endEpoch: number, nowMs = Date.now()) {
  return estimateEpochEndMs(timing, endEpoch, nowMs);
}

export function storedSizeFor(size: number, mode: EncryptionMode) {
  return mode === "seal" ? size + ENCRYPTION_OVERHEAD_BYTES : size;
}

export async function quoteUpload(options: {
  profile: StorageProfile;
  suiClient: SuiGrpcClient;
  owner: string;
  size: number;
  mode: EncryptionMode;
  epochs: number;
}): Promise<UploadCostQuote> {
  const walrus = createProfileWalrusClient(options.profile, options.suiClient, { withUploadRelay: true });
  const storedSize = Math.max(1, storedSizeFor(options.size, options.mode));
  const [cost, tip, timing, wal, sui] = await Promise.all([
    walrus.storageCost(storedSize, options.epochs),
    walrus.calculateUploadRelayTip({ size: storedSize }),
    fetchWalrusTiming(options.profile, options.suiClient),
    getWALBalance(options.owner),
    getSuiBalance(options.owner),
  ]);
  const relayTipSuiMist = BigInt(tip);
  return {
    storedSize,
    epochs: options.epochs,
    storageWalMist: cost.totalCost,
    relayTipSuiMist,
    gasReserveSuiMist: SUI_GAS_RESERVE_MIST,
    walBalanceMist: wal.totalMist,
    suiBalanceMist: sui.totalMist,
    hasEnoughWal: wal.totalMist >= cost.totalCost,
    hasEnoughSui: sui.totalMist >= relayTipSuiMist + SUI_GAS_RESERVE_MIST,
    // Storage bought now runs from the current epoch for `epochs` epochs.
    expiresAtMs: epochEndMs(timing, timing.currentEpoch + options.epochs),
    timing,
  };
}

export function insufficientFundsMessage(quote: UploadCostQuote): string | null {
  if (!quote.hasEnoughWal) {
    return (
      `Storing this file costs ${formatTokenAmount(quote.storageWalMist, "WAL")}, but your wallet holds ` +
      `${formatTokenAmount(quote.walBalanceMist, "WAL")}. Add WAL to your Sui wallet and try again. ARCIVE does not swap tokens for you.`
    );
  }
  if (!quote.hasEnoughSui) {
    return (
      `You need at least ${formatTokenAmount(quote.relayTipSuiMist + quote.gasReserveSuiMist, "SUI")} for the upload relay tip and gas, ` +
      `but your wallet holds ${formatTokenAmount(quote.suiBalanceMist, "SUI")}.`
    );
  }
  return null;
}
