"use client";

import { AlertTriangle, CheckCircle2, Clock, Loader2, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { SOURCE_LABEL, STATUS_LABEL, type VerificationCheck } from "@/lib/verification/sources";
import { cn } from "@/lib/utils";

/** Single row in a verification table. */
export function CheckRow({ check }: { check: VerificationCheck }) {
  const { icon, tone } = iconFor(check.status);
  return (
    <div className="flex items-start gap-3 rounded-md border border-border bg-surface p-3">
      <div className={cn("mt-0.5", tone)}>{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-foreground">{check.label}</div>
          <div className="flex items-center gap-2">
            <Badge variant="muted">{SOURCE_LABEL[check.source]}</Badge>
            <StatusBadge status={check.status} />
          </div>
        </div>
        <div className="mt-1 text-xs text-muted-foreground">{check.detail}</div>
        {check.value ? (
          <code className="mt-1 block truncate font-mono text-[11px] text-foreground/80">{check.value}</code>
        ) : null}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: VerificationCheck["status"] }) {
  const variant =
    status === "verified"
      ? "success"
      : status === "failed" || status === "metadata-mismatch"
        ? "destructive"
        : status === "blob-unavailable" || status === "storage-expired" || status === "network-error" || status === "rate-limited"
          ? "warning"
          : "muted";
  return <Badge variant={variant}>{STATUS_LABEL[status]}</Badge>;
}

function iconFor(status: VerificationCheck["status"]): { icon: React.ReactNode; tone: string } {
  switch (status) {
    case "verified":
      return { icon: <CheckCircle2 className="h-4 w-4" />, tone: "text-success" };
    case "failed":
    case "metadata-mismatch":
      return { icon: <XCircle className="h-4 w-4" />, tone: "text-destructive" };
    case "pending":
    case "not-checked":
      return { icon: <Clock className="h-4 w-4" />, tone: "text-muted-foreground" };
    case "rate-limited":
    case "network-error":
    case "blob-unavailable":
    case "storage-expired":
      return { icon: <AlertTriangle className="h-4 w-4" />, tone: "text-warning" };
    default:
      return { icon: <Loader2 className="h-4 w-4 animate-spin" />, tone: "text-muted-foreground" };
  }
}
