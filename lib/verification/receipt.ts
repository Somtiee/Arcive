"use client";

/**
 * Unified proof receipt. Composes per-domain verifications (file storage, Arc payment, Sui access)
 * into one report whose overall status is computed from every underlying check.
 */

import type { NetworkTier } from "@/lib/config/networks";

import type { ArcPaymentVerification } from "./arc-verification";
import type { FileVerification } from "./file-verification";
import type { SuiAuthorizationVerification } from "./sui-verification";
import { rollupStatus, type VerificationCheck, type VerificationStatus } from "./sources";

export type ProofReceipt = {
  receiptId: string;
  generatedAt: number;
  network: NetworkTier;
  file: FileVerification | null;
  payment: ArcPaymentVerification | null;
  access: SuiAuthorizationVerification | null;
  overall: VerificationStatus;
  allChecks: VerificationCheck[];
};

export function buildReceipt(args: {
  network: NetworkTier;
  file: FileVerification | null;
  payment: ArcPaymentVerification | null;
  access: SuiAuthorizationVerification | null;
  extraChecks?: VerificationCheck[];
}): ProofReceipt {
  const fileChecks = args.file?.checks ?? [];
  // A decrypt test result replaces the "not run" placeholder for the same check.
  const extra = args.extraChecks ?? [];
  const extraIds = new Set(extra.map((c) => c.id));
  const allChecks: VerificationCheck[] = [
    ...fileChecks.filter((c) => !extraIds.has(c.id)),
    ...extra,
    ...(args.payment?.checks ?? []),
    ...(args.access?.checks ?? []),
  ];
  return {
    receiptId: makeReceiptId(args),
    generatedAt: Date.now(),
    network: args.network,
    file: args.file,
    payment: args.payment,
    access: args.access,
    overall: rollupStatus(allChecks),
    allChecks,
  };
}

function makeReceiptId(args: { file: FileVerification | null; payment: ArcPaymentVerification | null }): string {
  const parts: string[] = [];
  if (args.payment?.purchaseId !== null && args.payment?.purchaseId !== undefined) {
    parts.push(`arc-${args.payment.arcChainId}-p${args.payment.purchaseId.toString()}`);
  } else if (args.payment) {
    parts.push(`arc-${args.payment.arcTxHash.slice(2, 12)}`);
  }
  if (args.file) parts.push(`m-${args.file.morseFileId.slice(2, 10)}`);
  return parts.length === 0 ? `r-${Date.now().toString(36)}` : parts.join("-");
}
