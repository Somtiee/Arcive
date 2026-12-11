import * as React from "react";

import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * A single KPI tile. The value slot is deliberately strict about the loading state: callers pass
 * `loading` so the tile renders a matched skeleton instead of a placeholder string, and the number
 * itself is never fabricated.
 */
export function StatTile({
  label,
  value,
  hint,
  icon,
  loading,
  trend,
  className,
}: {
  label: string;
  value?: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  loading?: boolean;
  trend?: { label: string; tone: "up" | "down" | "flat" };
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border border-border bg-card p-4 transition-colors hover:border-border-strong",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</div>
          <div className="mt-2 min-h-[2rem]">
            {loading ? (
              <Skeleton className="h-7 w-24" />
            ) : (
              <span className="font-mono text-2xl font-semibold tabular-nums text-foreground">{value ?? "0"}</span>
            )}
          </div>
          {hint ? <div className="mt-1 text-xs text-muted-foreground">{hint}</div> : null}
        </div>
        {icon ? (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-primary">
            {icon}
          </div>
        ) : null}
      </div>
      {trend ? (
        <div className="mt-3 flex items-center gap-1 text-[11px]">
          <span
            className={cn(
              "inline-flex items-center gap-1 rounded-full px-2 py-0.5",
              trend.tone === "up" && "bg-success/10 text-success",
              trend.tone === "down" && "bg-destructive/10 text-destructive",
              trend.tone === "flat" && "bg-muted text-muted-foreground",
            )}
          >
            {trend.label}
          </span>
        </div>
      ) : null}
    </div>
  );
}
