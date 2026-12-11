"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity as ActivityIcon,
  ArrowDownCircle,
  Database,
  Loader2,
  Receipt,
  Search,
  Share2,
  ShieldCheck,
  Store,
  UserMinus,
  UserPlus,
} from "lucide-react";
import * as React from "react";
import { useAccount } from "wagmi";
import { useCurrentAccount } from "@mysten/dapp-kit";

import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { aggregateActivity } from "@/lib/activity/aggregate";
import type { ActivityEvent, ActivityCategory, ActivitySource } from "@/lib/activity/types";
import { KIND_CATEGORY } from "@/lib/activity/types";
import { arcTxExplorerUrl } from "@/lib/arc/transactions";
import { formatUsdcDisplay } from "@/lib/arc/payments";
import { getNetworkConfig } from "@/lib/config/networks";

const CATEGORIES: readonly ("all" | ActivityCategory)[] = [
  "all",
  "storage",
  "payments",
  "sharing",
  "access",
  "verification",
];

const SOURCES: readonly ("all" | ActivitySource)[] = ["all", "arc-chain", "sui-chain", "app-index"];

const PAGE_SIZE = 50;

export function ActivityView() {
  const { address: arcAddress } = useAccount();
  const sui = useCurrentAccount();
  const tier = getNetworkConfig().arc.tier;

  const [filter, setFilter] = React.useState<{ q: string; category: (typeof CATEGORIES)[number]; source: (typeof SOURCES)[number] }>({
    q: "",
    category: "all",
    source: "all",
  });
  const [page, setPage] = React.useState(0);

  const query = useQuery<ActivityEvent[]>({
    queryKey: ["activity", tier, arcAddress, sui?.address ?? null],
    queryFn: () =>
      aggregateActivity({
        arcAddress: (arcAddress ?? null) as `0x${string}` | null,
        suiAddress: sui?.address ?? null,
        limit: 500,
      }),
    staleTime: 30_000,
  });

  const filtered = React.useMemo(() => {
    const needle = filter.q.trim().toLowerCase();
    return (query.data ?? []).filter((e) => {
      if (filter.category !== "all" && KIND_CATEGORY[e.kind] !== filter.category) return false;
      if (filter.source !== "all" && e.source !== filter.source) return false;
      if (!needle) return true;
      const hay = [
        e.title,
        e.detail,
        e.arcTxHash,
        e.suiTxDigest,
        e.listingId,
        e.purchaseId,
        e.morseFileId,
        e.walrusBlobId,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [query.data, filter]);

  const pageItems = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input placeholder="Search tx, blob id, Morse id, listing…" value={filter.q} onChange={(e) => setFilter((f) => ({ ...f, q: e.target.value }))} className="pl-9" />
        </div>
        <Selector
          label="Category"
          value={filter.category}
          onChange={(v) => setFilter((f) => ({ ...f, category: v as typeof filter.category }))}
          options={CATEGORIES}
          render={(c) => (c === "all" ? "All activity" : `${c[0].toUpperCase()}${c.slice(1)}`)}
        />
        <Selector
          label="Source"
          value={filter.source}
          onChange={(v) => setFilter((f) => ({ ...f, source: v as typeof filter.source }))}
          options={SOURCES}
          render={(c) => (c === "all" ? "All sources" : c === "app-index" ? "App index" : c === "arc-chain" ? "Arc" : "Sui")}
        />
      </div>

      {query.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Aggregating activity across Arc, Sui and the local index…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No events match" description="Try widening the filter or scan a longer window." />
      ) : (
        <div className="flex flex-col gap-2">
          {pageItems.map((event) => (
            <ActivityRow key={event.id} event={event} />
          ))}
          <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Showing {pageItems.length} of {filtered.length} events
            </span>
            <div className="flex items-center gap-2">
              <button disabled={page === 0} onClick={() => setPage((p) => Math.max(0, p - 1))} className="rounded-md border border-border px-3 py-1 disabled:opacity-50">
                Previous
              </button>
              <span>
                {page + 1} / {pageCount}
              </span>
              <button disabled={page + 1 >= pageCount} onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))} className="rounded-md border border-border px-3 py-1 disabled:opacity-50">
                Next
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Selector<T extends string>({ label, value, onChange, options, render }: { label: string; value: T; onChange(v: T): void; options: readonly T[]; render(v: T): string }) {
  return (
    <label className="flex items-center gap-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className="h-10 rounded-md border border-border bg-surface px-3 text-sm outline-none focus-visible:border-primary">
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {render(opt)}
          </option>
        ))}
      </select>
    </label>
  );
}

function ActivityRow({ event }: { event: ActivityEvent }) {
  const icon = iconFor(event);
  const sourceVariant = event.source === "arc-chain" ? "primary" : event.source === "sui-chain" ? "success" : "muted";
  const sourceLabel = event.source === "arc-chain" ? "Arc" : event.source === "sui-chain" ? "Sui" : "App";
  return (
    <Card className="flex items-start gap-3 p-3">
      <div className="mt-1 text-primary">{icon}</div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 text-sm font-semibold text-foreground">{event.title}</div>
          <div className="flex items-center gap-2">
            <Badge variant={sourceVariant as "primary" | "success" | "muted"}>{sourceLabel}</Badge>
            {event.status ? <Badge variant={event.status === "ok" ? "success" : event.status === "failed" ? "destructive" : "muted"}>{event.status}</Badge> : null}
            {event.amountWei && event.amountWei !== "0" ? <Badge variant="outline">{formatUsdcDisplay(BigInt(event.amountWei))}</Badge> : null}
          </div>
        </div>
        {event.detail ? <div className="mt-1 truncate text-xs text-muted-foreground">{event.detail}</div> : null}
        <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span>{new Date(event.at).toLocaleString()}</span>
          {event.arcTxHash ? (
            <a className="text-primary hover:underline" href={arcTxExplorerUrl(event.arcTxHash)} target="_blank" rel="noreferrer noopener">
              Arc tx
            </a>
          ) : null}
          {event.suiTxDigest ? <code className="font-mono">Sui {event.suiTxDigest.slice(0, 10)}…</code> : null}
          {event.listingId ? <code className="font-mono">Listing #{event.listingId}</code> : null}
          {event.purchaseId ? <code className="font-mono">Purchase #{event.purchaseId}</code> : null}
          {event.morseFileId ? <code className="font-mono">Morse {event.morseFileId.slice(0, 10)}…</code> : null}
        </div>
      </div>
    </Card>
  );
}

function iconFor(event: ActivityEvent): React.ReactNode {
  switch (event.kind) {
    case "listing-created":
    case "listing-updated":
    case "listing-deactivated":
      return <Store className="h-4 w-4" />;
    case "purchase-completed":
    case "payment-settled":
      return <Receipt className="h-4 w-4" />;
    case "file-registered":
    case "upload-completed":
    case "file-renamed":
    case "file-moved":
    case "file-trashed":
    case "file-restored":
    case "folder-created":
      return <Database className="h-4 w-4" />;
    case "recipient-added":
      return <UserPlus className="h-4 w-4" />;
    case "recipient-removed":
      return <UserMinus className="h-4 w-4" />;
    case "verification-run":
      return <ShieldCheck className="h-4 w-4" />;
    case "profile-updated":
      return <Share2 className="h-4 w-4" />;
    default:
      return <ActivityIcon className="h-4 w-4" />;
  }
}

export function ActivityDownloadHint() {
  return (
    <div className="flex items-center gap-2 text-xs text-muted-foreground">
      <ArrowDownCircle className="h-3.5 w-3.5" /> Timeline reads the last 50,000 Arc blocks on each refresh to respect public RPC rate limits.
    </div>
  );
}
