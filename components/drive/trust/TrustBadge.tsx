"use client";

import { KeyRound, Link2, Lock, ShieldAlert, ShieldCheck, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";

const BADGE_STYLES = {
  encrypted: "border-warning/35 bg-warning/10 text-warning",
  onchain: "border-primary/35 bg-primary/10 text-primary",
  walrus: "border-success/35 bg-success/10 text-success",
  "local-decrypt": "border-border bg-muted text-muted-foreground",
  wallet: "border-border bg-muted text-muted-foreground",
} as const;

export type TrustBadgeKind = keyof typeof BADGE_STYLES;

const BADGE_ICONS: Record<TrustBadgeKind, typeof Lock> = {
  encrypted: ShieldAlert,
  onchain: Link2,
  walrus: ShieldCheck,
  "local-decrypt": KeyRound,
  wallet: Sparkles,
};

const BADGE_LABELS: Record<TrustBadgeKind, string> = {
  encrypted: "Treat as public",
  onchain: "On-chain rules",
  walrus: "Walrus storage",
  "local-decrypt": "Opens in browser",
  wallet: "Wallet-gated",
};

type TrustBadgeProps = {
  kind: TrustBadgeKind;
  className?: string;
  label?: string;
};

export function TrustBadge({ kind, className, label }: TrustBadgeProps) {
  const Icon = BADGE_ICONS[kind];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide",
        BADGE_STYLES[kind],
        className,
      )}
    >
      <Icon className="h-3 w-3 shrink-0 opacity-90" aria-hidden />
      {label ?? BADGE_LABELS[kind]}
    </span>
  );
}

export function TrustBadgeRow({
  kinds,
  className,
}: {
  kinds: TrustBadgeKind[];
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)}>
      {kinds.map((kind) => (
        <TrustBadge key={kind} kind={kind} />
      ))}
    </div>
  );
}
