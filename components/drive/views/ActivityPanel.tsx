"use client";

import { ArrowDownLeft, ArrowUpRight, FilePlus } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { EmptyState } from "@/components/ui/empty-state";
import { useActivities } from "@/components/drive/use-activities";
import type { DriveActivity } from "@/lib/drive/activity";
import { suiTxExplorerUrl } from "@/lib/sui/explorer";
import { shortenAddress } from "@/lib/utils";

export function ActivityPanel({ isConnected }: { isConnected: boolean }) {
  const items = useActivities();

  if (!isConnected) {
    return (
      <EmptyState
        title="Connect your wallet"
        description="Activity is recorded per wallet. Connect to see your actions."
      />
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<FilePlus className="h-6 w-6" />}
        title="No activity yet"
        description="Uploads, shares and renewals will appear here with their on-chain proofs."
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-surface">
      <div className="hidden grid-cols-[1fr_12rem_8rem_12rem] gap-4 border-b border-border px-5 py-3 text-xs font-medium uppercase tracking-wider text-muted-foreground md:grid">
        <span>What happened</span>
        <span>Counterparty</span>
        <span>When</span>
        <span>Proof</span>
      </div>
      <ul className="divide-y divide-border">
        {items.map((item) => (
          <li
            key={item.id}
            className="grid grid-cols-1 gap-2 px-5 py-3 md:grid-cols-[1fr_12rem_8rem_12rem] md:items-center md:gap-4"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-border bg-background"
              >
                <ActivityIcon type={item.type} />
              </span>
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-foreground">{item.name}</div>
                <div className="truncate text-xs text-muted-foreground">
                  {item.detail ?? labelForType(item.type)}
                </div>
              </div>
            </div>
            <div className="truncate font-mono text-xs text-muted-foreground">
              {item.counterparty ? shortenAddress(item.counterparty) : "None"}
            </div>
            <div className="text-xs text-muted-foreground">
              {new Date(item.timestamp).toLocaleString()}
            </div>
            <div className="truncate font-mono text-xs">
              {item.txDigest ? (
                <Link
                  href={suiTxExplorerUrl(item.txDigest)}
                  target="_blank"
                  className="text-primary hover:underline"
                >
                  {item.txDigest.slice(0, 10)}…{item.txDigest.slice(-6)}
                </Link>
              ) : (
                <span className="text-muted-foreground">Not recorded</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ActivityIcon({ type }: { type: DriveActivity["type"] }) {
  if (type === "upload") return <FilePlus className="h-3.5 w-3.5 text-primary" />;
  if (type === "shared") return <ArrowUpRight className="h-3.5 w-3.5 text-primary" />;
  return <ArrowDownLeft className="h-3.5 w-3.5 text-primary" />;
}

function labelForType(type: DriveActivity["type"]) {
  if (type === "upload") return "Uploaded to Walrus";
  if (type === "shared") return "Shared wallet-to-wallet";
  return "Accepted incoming share";
}
