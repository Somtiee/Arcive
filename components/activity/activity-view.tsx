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
import { aggregateActivity, DEFAULT_LOOKBACK_BLOCKS } from "@/lib/activity/aggregate";
import type { ActivityEvent, ActivityCategory, ActivitySource } from "@/lib/activity/types";
import { computeAnalytics, type Analytics } from "@/lib/analytics/compute";
import { usePurchases } from "@/lib/arc/purchase-store";
import { useFileIndex } from "@/lib/storage/file-index";
import { formatBytes } from "@/lib/storage/format";
import { KIND_CATEGORY } from "@/lib/activity/types";
import { arcTxExplorerUrl } from "@/lib/arc/transactions";
import { formatUsdcDisplay } from "@/lib/arc/payments";
import { getNetworkConfig } from "@/lib/config/networks";

// Arc blocks are 0.5 s apart.
const lookbackDays = (Number(DEFAULT_LOOKBACK_BLOCKS) / 2 / 86_400).toFixed(1);

const CATEGORIES: readonly ("all" | ActivityCategory)[] = [
  "all",
  "storage",
  "payments",
  "sharing",
  "access",
  "verification",
];

const SOURCES: readonly ("all" | ActivitySource)[] = ["all", "arc-chain", "app-index"];

const PAGE_SIZE = 50;

export function ActivityView() {
  const { address: arcAddress } = useAccount();
  const sui = useCurrentAccount();
  const tier = getNetworkConfig().arc.tier;
  const index = useFileIndex(tier, sui?.address ?? null);
  const bought = usePurchases("buyer", arcAddress ?? null);
  const sold = usePurchases("seller", arcAddress ?? null);

  const [filter, setFilter] = React.useState<{ q: string; category: (typeof CATEGORIES)[number]; source: (typeof SOURCES)[number] }>({
    q: "",
    category: "all",
    source: "all",
  });
  const [page, setPage] = React.useState(0);
  const updateFilter = (patch: Partial<typeof filter>) => {
    setFilter((f) => ({ ...f, ...patch }));
    setPage(0);
  };

  const query = useQuery({
    queryKey: ["activity", tier, arcAddress, sui?.address ?? null, bought.length, sold.length, index.files.length],
    queryFn: () =>
      aggregateActivity({
        arcAddress: (arcAddress ?? null) as `0x${string}` | null,
        suiAddress: sui?.address ?? null,
        limit: 500,
      }),
    staleTime: 30_000,
  });
  const events = React.useMemo(() => query.data?.events ?? [], [query.data]);
  const analytics = React.useMemo(() => computeAnalytics({ events, files: index.files, bought, sold }), [events, index.files, bought, sold]);

  const filtered = React.useMemo(() => {
    const needle = filter.q.trim().toLowerCase();
    return events.filter((e) => {
      if (filter.category !== "all" && KIND_CATEGORY[e.kind] !== filter.category) return false;
      if (filter.source !== "all" && e.source !== filter.source) return false;
      if (!needle) return true;
      const hay = [e.title, e.detail, e.arcTxHash, e.suiTxDigest, e.listingId, e.purchaseId, e.morseFileId, e.walrusBlobId]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [events, filter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageItems = filtered.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const scan = query.data?.arcScan;

  return (
    <div className="flex flex-col gap-4">
      <AnalyticsSummary analytics={analytics} scanned={!!scan?.scanned} connected={!!arcAddress} />

      {scan?.error ? (
        <div role="alert" className="rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
          Could not read Arc events ({scan.error}). Only this browser&apos;s records are shown, and the payment totals above are incomplete.
        </div>
      ) : null}
      {scan?.scanned && scan.timesUnknown > 0 ? (
        <p className="text-xs text-muted-foreground">
          {scan.timesUnknown} older Arc events are shown by block number because their block times were not fetched (request budget).
        </p>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            aria-label="Search activity"
            placeholder="Search tx, blob id, Morse id, listing…"
            value={filter.q}
            onChange={(e) => updateFilter({ q: e.target.value })}
            className="pl-9"
          />
        </div>
        <Selector
          label="Category"
          value={filter.category}
          onChange={(v) => updateFilter({ category: v })}
          options={CATEGORIES}
          render={(c) => (c === "all" ? "All activity" : `${c[0].toUpperCase()}${c.slice(1)}`)}
        />
        <Selector
          label="Source"
          value={filter.source}
          onChange={(v) => updateFilter({ source: v })}
          options={SOURCES}
          render={(c) => (c === "all" ? "All sources" : c === "app-index" ? "This browser" : "Arc chain")}
        />
      </div>

      {query.isLoading ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="h-4 w-4 animate-spin" /> Reading Arc events and this browser&apos;s records…
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState title="No events match" description={arcAddress ? "Try widening the filter." : "Connect your Arc wallet to include your payments and listings."} />
      ) : (
        <div className="flex flex-col gap-2">
          <ul className="flex flex-col gap-2" aria-label="Activity events">
            {pageItems.map((event) => (
              <li key={event.id}>
                <ActivityRow event={event} />
              </li>
            ))}
          </ul>
          <nav className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground" aria-label="Activity pages">
            <span>
              Showing {pageItems.length} of {filtered.length} events
            </span>
            <div className="flex items-center gap-2">
              <button type="button" disabled={safePage === 0} onClick={() => setPage(Math.max(0, safePage - 1))} className="min-h-9 rounded-md border border-border px-3 py-1 disabled:opacity-50">
                Previous
              </button>
              <span>
                {safePage + 1} / {pageCount}
              </span>
              <button
                type="button"
                disabled={safePage + 1 >= pageCount}
                onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
                className="min-h-9 rounded-md border border-border px-3 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </nav>
        </div>
      )}
    </div>
  );
}

function AnalyticsSummary({ analytics, scanned, connected }: { analytics: Analytics; scanned: boolean; connected: boolean }) {
  const { payments, storage, access } = analytics;
  return (
    <section aria-label="Summary" className="grid gap-3 md:grid-cols-3">
      <Card className="flex flex-col gap-1 p-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Payments · Arc chain</span>
        {connected && scanned ? (
          <>
            <span className="text-sm">
              Earned <strong>{formatUsdcDisplay(payments.earnedWei)}</strong> from {payments.salesCount} sale{payments.salesCount === 1 ? "" : "s"}
            </span>
            <span className="text-sm">
              Paid <strong>{formatUsdcDisplay(payments.paidWei)}</strong> for {payments.purchasesCount} purchase{payments.purchasesCount === 1 ? "" : "s"}
            </span>
            <span className="text-[11px] text-muted-foreground">Read from PurchaseCompleted events in the last {lookbackDays} days on Arc. Earned is after the protocol fee.</span>
          </>
        ) : (
          <span className="text-sm text-muted-foreground">{connected ? "Arc events not read yet." : "Connect your Arc wallet to read payments."}</span>
        )}
      </Card>
      <Card className="flex flex-col gap-1 p-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Storage · this browser&apos;s index</span>
        <span className="text-sm">
          <strong>{storage.files}</strong> files ({storage.encryptedFiles} encrypted), {formatBytes(storage.bytes)}
        </span>
        <span className="text-sm">
          <strong>{storage.sharedFiles}</strong> encrypted file{storage.sharedFiles === 1 ? "" : "s"} shared
        </span>
        <span className="text-[11px] text-muted-foreground">Check any file against Sui and Walrus in the Verification Centre.</span>
      </Card>
      <Card className="flex flex-col gap-1 p-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Access · this browser</span>
        <span className="text-sm">
          <strong>{access.awaitingSellerAction}</strong> sale{access.awaitingSellerAction === 1 ? "" : "s"} waiting for you to authorize
        </span>
        <span className="text-sm">
          <strong>{access.awaitingAccess}</strong> purchase{access.awaitingAccess === 1 ? "" : "s"} waiting for access
        </span>
      </Card>
    </section>
  );
}

function Selector<T extends string>({ label, value, onChange, options, render }: { label: string; value: T; onChange(v: T): void; options: readonly T[]; render(v: T): string }) {
  const id = React.useId();
  return (
    <div className="flex items-center gap-2 text-xs">
      <label htmlFor={id} className="text-muted-foreground">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} className="h-10 min-w-0 flex-1 rounded-md border border-border bg-surface px-3 text-sm outline-none focus-visible:border-primary sm:flex-none">
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {render(opt)}
          </option>
        ))}
      </select>
    </div>
  );
}

function ActivityRow({ event }: { event: ActivityEvent }) {
  const icon = iconFor(event);
  const sourceVariant = event.source === "arc-chain" ? "primary" : event.source === "sui-chain" ? "success" : "muted";
  const sourceLabel = event.source === "arc-chain" ? "Arc chain" : event.source === "sui-chain" ? "Sui chain" : "This browser";
  return (
    <Card className="flex items-start gap-3 p-3">
      <div className="mt-1 text-primary" aria-hidden>
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 break-words text-sm font-semibold text-foreground">{event.title}</div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={sourceVariant as "primary" | "success" | "muted"}>{sourceLabel}</Badge>
            {event.status ? <Badge variant={event.status === "ok" ? "success" : event.status === "failed" ? "destructive" : "muted"}>{event.status}</Badge> : null}
            {event.amountWei && event.amountWei !== "0" ? <Badge variant="outline">{formatUsdcDisplay(BigInt(event.amountWei))}</Badge> : null}
          </div>
        </div>
        {event.detail ? <div className="mt-1 truncate text-xs text-muted-foreground">{event.detail}</div> : null}
        <div className="mt-1 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
          <span>{event.at !== null ? new Date(event.at).toLocaleString() : `Time unknown · block ${event.blockNumber ?? "?"}`}</span>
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
    case "access-status":
      return <ShieldCheck className="h-4 w-4" />;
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
      <ArrowDownCircle className="h-3.5 w-3.5" aria-hidden /> Reads your marketplace events from the last {lookbackDays} days on Arc on each refresh, to stay within public RPC limits.
    </div>
  );
}
