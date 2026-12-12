/**
 * Shared types for ARCIVE's Verification Centre.
 *
 * Each verification result identifies the authoritative source that produced it. The brief draws
 * a sharp line between what is independently checkable on chain and what is only an application
 * record, so every `VerificationResult` carries both a `source` and a `verdict` and is rendered
 * with a per-check status in the UI. Nothing collapses a mixed set of results into a single
 * "verified" badge.
 */

export type VerificationSource =
  /** Read from the Arc EVM chain (receipts, logs, contract views). */
  | "arc-chain"
  /** Read from Sui via gRPC / GraphQL (objects, transactions, events). */
  | "sui-chain"
  /** Retrieved through the Walrus aggregator proxy. */
  | "walrus"
  /** Resolved through the Morse SDK (RecipientFile objects, seal prefixes). */
  | "morse"
  /** Computed in the browser against bytes we hold. */
  | "local-compute"
  /** From ARCIVE's local file / purchase index — not independently verifiable. */
  | "app-index";

export type VerificationStatus =
  | "verified"
  | "pending"
  | "not-checked"
  | "failed"
  | "blob-unavailable"
  | "storage-expired"
  | "metadata-mismatch"
  | "rate-limited"
  | "network-error";

export type VerificationCheck = {
  /** Short stable id for this check, e.g. "walrus.blob-fetched". */
  id: string;
  /** Short human label. */
  label: string;
  /** Longer description shown on hover / in the detail panel. */
  description?: string;
  status: VerificationStatus;
  source: VerificationSource;
  /** Short explanation of why the status is what it is (shown in the UI). */
  detail: string;
  /** Optional computed value to show next to the check (hash, address, byte count). */
  value?: string;
  /** Unix millis the check ran at. */
  checkedAt: number;
};

/**
 * Overall status of a block of checks. A single failed or expired check must not be reported as
 * "verified". "verified" requires every check to be verified; a check that was not run keeps the
 * rollup at "not-checked".
 */
export function rollupStatus(checks: readonly VerificationCheck[]): VerificationStatus {
  if (checks.length === 0) return "not-checked";
  if (checks.some((c) => c.status === "failed" || c.status === "metadata-mismatch")) return "failed";
  if (checks.some((c) => c.status === "blob-unavailable")) return "blob-unavailable";
  if (checks.some((c) => c.status === "storage-expired")) return "storage-expired";
  if (checks.some((c) => c.status === "network-error" || c.status === "rate-limited")) return "network-error";
  if (checks.some((c) => c.status === "pending")) return "pending";
  if (checks.some((c) => c.status === "not-checked")) return "not-checked";
  return checks.every((c) => c.status === "verified") ? "verified" : "pending";
}

/** Label for a rollup, where "not-checked" means some checks passed and others were not run. */
export function overallLabel(status: VerificationStatus): string {
  if (status === "not-checked") return "Partly verified: some checks not run";
  if (status === "verified") return "All checks verified";
  return STATUS_LABEL[status];
}

export const STATUS_LABEL: Record<VerificationStatus, string> = {
  verified: "Verified",
  pending: "Pending",
  "not-checked": "Not yet checked",
  failed: "Verification failed",
  "blob-unavailable": "Blob unavailable",
  "storage-expired": "Storage expired",
  "metadata-mismatch": "Metadata mismatch",
  "rate-limited": "Rate-limited",
  "network-error": "Network error",
};

export const SOURCE_LABEL: Record<VerificationSource, string> = {
  "arc-chain": "Arc chain",
  "sui-chain": "Sui chain",
  walrus: "Walrus network",
  morse: "Morse SDK",
  "local-compute": "Local compute",
  "app-index": "ARCIVE index",
};
