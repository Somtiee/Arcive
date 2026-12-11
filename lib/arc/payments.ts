/**
 * USDC price helpers for ARCIVE payments on Arc.
 *
 * Arc denominates all native balances in 18-decimal USDC and exposes a 6-decimal ERC-20 interface
 * over the SAME balance at ARC_USDC_ADDRESS. These helpers only convert between a user-facing
 * decimal amount and the 18-decimal on-chain amount used in `msg.value`. They NEVER touch the
 * 6-decimal ERC-20 interface — mixing the two would silently misprice listings by 10^12.
 */

import { formatUnits, keccak256, parseUnits, toBytes } from "viem";

/** On-chain decimals used by `msg.value` and the marketplace contract. */
export const USDC_NATIVE_DECIMALS = 18 as const;

/** The 6-decimal ERC-20 view (reference only; not used for pricing). */
export const USDC_ERC20_DECIMALS = 6 as const;

/**
 * Parse a user-entered dollar amount into native USDC wei (18 decimals).
 *
 * Accepts "1", "1.50", "0.000001". Rejects negative and non-numeric strings. Truncates excess
 * precision beyond 18 decimals.
 */
export function parseUsdcAmount(input: string): bigint {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Price is required");
  if (!/^\d+(\.\d+)?$/.test(trimmed)) throw new Error("Price must be a positive decimal");
  // Truncate (not round) excess precision so the UI preview matches the on-chain value exactly.
  const [whole, frac = ""] = trimmed.split(".");
  const fracTrimmed = frac.slice(0, USDC_NATIVE_DECIMALS);
  const canonical = fracTrimmed ? `${whole}.${fracTrimmed}` : whole;
  const wei = parseUnits(canonical as `${number}`, USDC_NATIVE_DECIMALS);
  if (wei <= 0n) throw new Error("Price must be greater than zero");
  return wei;
}

/** Format a native USDC wei amount as a human string, trimming trailing zeros. */
export function formatUsdcAmount(wei: bigint, maxFractionDigits = 6): string {
  const s = formatUnits(wei, USDC_NATIVE_DECIMALS);
  if (!s.includes(".")) return s;
  const [whole, frac] = s.split(".");
  const clipped = frac.slice(0, maxFractionDigits).replace(/0+$/, "");
  return clipped ? `${whole}.${clipped}` : whole;
}

/** Format for currency display: "$1.50". */
export function formatUsdcDisplay(wei: bigint): string {
  return `$${formatUsdcAmount(wei, 6)}`;
}

/**
 * Convert a native 18-decimal amount to the 6-decimal view (truncating). Only for display
 * alongside external tools that read the ERC-20. ARCIVE never uses this for payment math.
 */
export function nativeToErc20View(wei: bigint): bigint {
  return wei / 10n ** 12n;
}

/** Build a deterministic 32-byte content commitment from an opaque application string. */
export function hashContentCommitment(commitment: string): `0x${string}` {
  return keccak256(toBytes(commitment));
}
