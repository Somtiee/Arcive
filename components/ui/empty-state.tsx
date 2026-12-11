import * as React from "react";

import { cn } from "@/lib/utils";

export function EmptyState({
  className,
  icon,
  title,
  description,
  action,
  variant = "default",
}: {
  className?: string;
  icon?: React.ReactNode;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  variant?: "default" | "compact";
}) {
  const padding = variant === "compact" ? "px-6 py-10" : "px-6 py-16";
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-surface/40 text-center",
        padding,
        className,
      )}
    >
      {icon ? (
        <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-xl border border-border bg-background text-primary">
          {icon}
        </div>
      ) : null}
      <h3 className="text-base font-semibold tracking-tight">{title}</h3>
      {description ? (
        <p className="mt-1 max-w-sm text-sm text-muted-foreground">{description}</p>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
