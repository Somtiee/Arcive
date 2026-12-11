import { describe, expect, it } from "vitest";

import { epochClockFromStaking, estimateEpochEndMs } from "@/lib/storage/epochs";

const DAY = 86_400_000;

describe("Walrus epoch clock", () => {
  it("ignores first_epoch_start, which is not a valid clock on Testnet", () => {
    // Real Walrus Testnet values seen on 2026-12-11: the old formula gave a date in the past.
    const staking = {
      epoch: 608,
      epoch_duration: "86400000",
      first_epoch_start: "1743692414626",
      epoch_state: { $kind: "NextParamsSelected", NextParamsSelected: "1796943421021" },
    };
    const now = 1_797_001_291_612;
    const clock = epochClockFromStaking(staking);
    expect(clock.currentEpochStartMs).toBeNull();
    expect(estimateEpochEndMs(clock, 610, now)).toBe(now + 2 * DAY);
  });

  it("anchors to the current epoch start when the chain reports EpochChangeDone", () => {
    const clock = epochClockFromStaking({ epoch: 10, epoch_duration: DAY, epoch_state: { $kind: "EpochChangeDone", EpochChangeDone: "5000" } });
    expect(clock.currentEpochStartMs).toBe(5000);
    expect(estimateEpochEndMs(clock, 13, 6000)).toBe(5000 + 3 * DAY);
  });

  it("treats past end epochs as already ended and unknown durations as null", () => {
    const clock = epochClockFromStaking({ epoch: 10, epoch_duration: "86400000" });
    expect(estimateEpochEndMs(clock, 9, 42)).toBe(42);
    expect(estimateEpochEndMs(epochClockFromStaking({ epoch: 1, epoch_duration: "nope" }), 5)).toBeNull();
  });
});
