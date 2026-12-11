"use client";

import { Check, Copy, ExternalLink } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { shortId } from "@/lib/storage/format";
import { cn } from "@/lib/utils";

export function CopyButton({ value, label, className }: { value: string; label: string; className?: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-secondary/70 hover:text-foreground",
        className,
      )}
      aria-label={`Copy ${label}`}
      title={`Copy ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          toast.success(`${label} copied`);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          toast.error("Clipboard is not available in this browser.");
        }
      }}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

/** A labelled identifier with copy and (optionally) an explorer link. */
export function CopyField({
  label,
  value,
  href,
  full = false,
}: {
  label: string;
  value: string | null | undefined;
  href?: string | null;
  full?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/60 py-2 last:border-b-0">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <div className="flex min-w-0 items-center gap-1">
        <code className={cn("min-w-0 truncate font-mono text-xs", !value && "text-muted-foreground")} title={value ?? undefined}>
          {value ? (full ? value : shortId(value, 10, 8)) : "Not available"}
        </code>
        {value ? <CopyButton value={value} label={label} /> : null}
        {value && href ? (
          <a
            href={href}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground transition hover:bg-secondary/70 hover:text-foreground"
            aria-label={`Open ${label} in explorer`}
            title="Open in explorer"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        ) : null}
      </div>
    </div>
  );
}
