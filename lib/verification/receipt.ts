"use client";

/**
 * Unified proof receipt. Composes per-domain verifications (file storage, Arc payment, Sui auth)
 * into one report whose overall status is computed from the component results rather than a
 * global green-badge boolean.
 */

import type { ArcPaymentVerification } from "./arc-verification";
import type { FileVerification } from "./file-verification";
import type { SuiAuthorizationVerification } from "./sui-verification";
import { rollupStatus, type VerificationCheck, type VerificationStatus } from "./sources";

export type ProofReceipt = {
  /** Stable, user-visible id for the receipt page. */
  receiptId: string;
  generatedAt: number;
  file: FileVerification | null;
  payment: ArcPaymentVerification | null;
  access: SuiAuthorizationVerification | null;
  /** The receipt's overall status, computed from the component rollups. */
  overall: VerificationStatus;
  /** Every check, in display order. */
  allChecks: VerificationCheck[];
};

export type ReceiptPrivacy = {
  publishFileName: boolean;
  publishDescription: boolean;
  publishOwnerAddresses: boolean;
};

export function buildReceipt(args: {
  file: FileVerification | null;
  payment: ArcPaymentVerification | null;
  access: SuiAuthorizationVerification | null;
}): ProofReceipt {
  const allChecks: VerificationCheck[] = [
    ...(args.file?.checks ?? []),
    ...(args.payment?.checks ?? []),
    ...(args.access?.checks ?? []),
  ];
  const overall = rollupStatus(allChecks);
  return {
    receiptId: makeReceiptId(args),
    generatedAt: Date.now(),
    file: args.file,
    payment: args.payment,
    access: args.access,
    overall,
    allChecks,
  };
}

function makeReceiptId(args: {
  file: FileVerification | null;
  payment: ArcPaymentVerification | null;
}): string {
  const parts: string[] = [];
  if (args.payment?.purchaseId !== null && args.payment?.purchaseId !== undefined) {
    parts.push(`arc-${args.payment.arcChainId}-p${args.payment.purchaseId.toString()}`);
  } else if (args.payment?.arcTxHash) {
    parts.push(`arc-${args.payment.arcTxHash.slice(0, 12)}`);
  }
  if (args.file?.arciveFileId) {
    parts.push(`f-${args.file.arciveFileId.slice(0, 8)}`);
  }
  return parts.length === 0 ? `r-${Date.now().toString(36)}` : parts.join("-");
}
