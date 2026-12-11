/**
 * Walrus epoch → wall-clock conversion.
 *
 * `first_epoch_start + epoch × epoch_duration` is NOT a valid clock on every network: Walrus Testnet has
 * had epochs of different lengths over its history, so that formula lands in the past there. The only
 * dependable anchors are the current time and, when the staking object reports `EpochChangeDone`, the
 * moment the current epoch began. Results are approximate (an epoch change can run late) and the UI must
 * label them as such.
 */

export type EpochClock = {
  currentEpoch: number;
  epochDurationMs: number;
  /** Start of the current epoch, when the chain reports it; otherwise null. */
  currentEpochStartMs: number | null;
};

type StakingLike = {
  epoch: number;
  epoch_duration: string | number | bigint;
  epoch_state?: unknown;
};

/** Reads the current epoch start from `epoch_state` when it is `EpochChangeDone(timestamp)`. */
export function epochClockFromStaking(staking: StakingLike): EpochClock {
  const duration = Number(staking.epoch_duration);
  let start: number | null = null;
  const state = staking.epoch_state as { $kind?: string; EpochChangeDone?: unknown } | undefined;
  if (state && state.$kind === "EpochChangeDone") {
    const value = Number(state.EpochChangeDone);
    if (Number.isFinite(value) && value > 0) start = value;
  }
  return {
    currentEpoch: staking.epoch,
    epochDurationMs: Number.isFinite(duration) && duration > 0 ? duration : 0,
    currentEpochStartMs: start,
  };
}

/**
 * Approximate wall-clock time at which a storage period ending at `endEpoch` runs out.
 * Returns null when the duration is unknown. With no epoch-start anchor the estimate counts whole epochs
 * from now, so it can be up to one epoch late; never earlier than the true end by more than clock skew.
 */
export function estimateEpochEndMs(clock: EpochClock, endEpoch: number, nowMs = Date.now()): number | null {
  if (!clock.epochDurationMs) return null;
  const remaining = endEpoch - clock.currentEpoch;
  if (remaining <= 0) return nowMs;
  const anchor = clock.currentEpochStartMs !== null && clock.currentEpochStartMs <= nowMs ? clock.currentEpochStartMs : nowMs;
  return anchor + remaining * clock.epochDurationMs;
}
