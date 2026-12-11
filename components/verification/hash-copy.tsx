"use client";

import { Copy } from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";

/** A monospace hash/identifier with a copy button. */
export function HashCopy({ label, value, className }: { label?: string; value: string; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2 rounded-md border border-border bg-surface p-2 text-xs", className)}>
      {label ? <span className="shrink-0 text-muted-foreground">{label}</span> : null}
      <code className="flex-1 truncate font-mono text-foreground">{value}</code>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(value).then(
            () => toast.success("Copied"),
            () => toast.error("Could not copy"),
          );
        }}
        className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground"
        aria-label="Copy"
      >
        <Copy className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
