"use client";

import { useNetworkSummary } from "@/components/network/use-network-summary";
import {
  Clock,
  FileLock,
  FilePlus,
  FolderOpen,
  HardDrive,
  Inbox,
  Lock,
  ShieldAlert,
} from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { StatTile } from "@/components/ui/stat-tile";
import { useActivities } from "@/components/drive/use-activities";
import type { DriveActivity } from "@/lib/drive/activity";
import { suiTxExplorerUrl } from "@/lib/sui/explorer";
import { shortenAddress } from "@/lib/utils";
import type { OwnedFileView } from "@/components/drive/types";

type OverviewPanelProps = {
  address: string | null;
  files: OwnedFileView[];
  isLoading: boolean;
  isConnected: boolean;
  expiredRentCount: number;
  currentEpoch?: number;
  onOpenDrive: () => void;
  onOpenStorageRent: () => void;
  onOpenShared: () => void;
};

/** Format bytes with one decimal place; returns "—" for zero so the tile stays accurate. */
function formatBytes(bytes: number) {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index] ?? "B"}`;
}

export function OverviewPanel({
  address,
  files,
  isLoading,
  isConnected,
  expiredRentCount,
  currentEpoch,
  onOpenDrive,
  onOpenStorageRent,
  onOpenShared,
}: OverviewPanelProps) {
  const activity = useActivities();

  const totalFiles = files.length;
  const totalBytes = files.reduce((sum, file) => sum + (file.size || 0), 0);
  const expiringSoon = files.filter((f) => f.needsStorageRenewal && !f.inTrash).length;

  const sharedWithCount = React.useMemo(
    () =>
      files.reduce(
        (acc, file) =>
          acc + (file.accessList ? file.accessList.filter((e) => !e.revoked).length : 0),
        0,
      ),
    [files],
  );

  const recentFiles = React.useMemo(() => {
    return [...files]
      .filter((f) => !f.inTrash)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5);
  }, [files]);

  const { data: network } = useNetworkSummary();

  if (!isConnected) {
    return (
      <EmptyState
        icon={<Lock className="h-6 w-6" />}
        title="Connect your wallet to see your drive"
        description="Your Sui wallet is your identity in ARCIVE. Connect to see what you have stored, who you have shared with, and what expires soon."
      />
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Honest Mainnet notice: Walrus Mainnet blobs are public today. */}
      {network?.sui.tier === "mainnet" && (!network.seal.keyServerObjectIds || network.seal.keyServerObjectIds.length === 0) ? (
        <Card className="border-warning/40 bg-warning/5">
          <CardContent className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-warning/40 bg-warning/10 text-warning">
              <ShieldAlert className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-foreground">Public storage only</span>
                <Badge variant="warning">Mainnet</Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                Walrus Mainnet blobs are publicly retrievable by blob ID. Private encrypted sharing becomes
                available once Mainnet Seal credentials are configured and verified.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Stored files"
          value={totalFiles.toLocaleString()}
          hint="Owned by this wallet"
          icon={<FolderOpen className="h-4 w-4" />}
          loading={isLoading}
        />
        <StatTile
          label="Walrus storage"
          value={formatBytes(totalBytes)}
          hint="Cleartext size recorded on-chain"
          icon={<HardDrive className="h-4 w-4" />}
          loading={isLoading}
        />
        <StatTile
          label="Expiring soon"
          value={expiringSoon.toLocaleString()}
          hint={currentEpoch ? `Within renewal buffer · epoch ${currentEpoch}` : "Within renewal buffer"}
          icon={<Clock className="h-4 w-4" />}
          loading={isLoading}
          trend={expiredRentCount > 0 ? { label: `${expiredRentCount} overdue`, tone: "down" } : undefined}
        />
        <StatTile
          label="Active shares"
          value={sharedWithCount.toLocaleString()}
          hint="On-chain invitations, not revoked"
          icon={<Inbox className="h-4 w-4" />}
          loading={isLoading}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <div className="flex flex-col gap-1">
              <CardTitle className="flex items-center gap-2">
                <FileLock className="h-4 w-4 text-primary" /> Recent files
              </CardTitle>
              <CardDescription>Most recent uploads in this drive.</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={onOpenDrive}>
              Open drive
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {recentFiles.length === 0 ? (
              <EmptyState
                variant="compact"
                className="m-5"
                icon={<FilePlus className="h-6 w-6" />}
                title="No files yet"
                description="Your first upload will show up here with its on-chain proof."
                action={<Button onClick={onOpenDrive}>Open drive</Button>}
              />
            ) : (
              <div className="divide-y divide-border">
                {recentFiles.map((file) => (
                  <div key={file.objectId} className="flex items-center gap-3 px-5 py-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-primary">
                      <FileLock className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium text-foreground">{file.name}</div>
                      <div className="truncate text-xs text-muted-foreground">
                        {formatBytes(file.size)} · {file.mimeType || "unknown type"}
                      </div>
                    </div>
                    <div className="hidden text-right text-[11px] text-muted-foreground sm:block">
                      {file.storageEndEpoch != null ? `ends epoch ${file.storageEndEpoch}` : "No end epoch"}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <div className="flex flex-col gap-1">
              <CardTitle className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" /> Recent activity
              </CardTitle>
              <CardDescription>Local record of actions taken from this browser.</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={onOpenShared}>
              Shared by me
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {activity.length === 0 ? (
              <EmptyState
                variant="compact"
                className="m-5"
                icon={<Clock className="h-6 w-6" />}
                title="No local activity yet"
                description="Uploads, shares and renewals show here after they succeed."
              />
            ) : (
              <div className="divide-y divide-border">
                {activity.slice(0, 6).map((item) => (
                  <ActivityRow key={`${item.id}-${item.timestamp}`} item={item} />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between gap-2 space-y-0">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2">
                <HardDrive className="h-4 w-4 text-primary" /> Storage expiration
              </CardTitle>
              <CardDescription>Blobs needing renewal, read live from Walrus.</CardDescription>
            </div>
            {expiredRentCount > 0 ? <Badge variant="warning">{expiredRentCount} overdue</Badge> : null}
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-baseline gap-1">
              <span className="font-mono text-3xl font-semibold tabular-nums">{expiringSoon}</span>
              <span className="text-xs text-muted-foreground">file(s) expiring soon</span>
            </div>
            <Button size="sm" variant="outline" onClick={onOpenStorageRent} disabled={expiringSoon === 0}>
              Manage storage rent
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-primary" /> Verifiable identity
            </CardTitle>
            <CardDescription>The wallet that owns this drive.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {address ? (
              <>
                <div className="truncate rounded-md border border-border bg-surface px-3 py-2 font-mono text-xs text-foreground">
                  {address}
                </div>
                <p className="text-xs text-muted-foreground">
                  Short form: <span className="font-mono text-foreground">{shortenAddress(address)}</span>
                </p>
              </>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ActivityRow({ item }: { item: DriveActivity }) {
  const Icon = item.type === "upload" ? FilePlus : item.type === "shared" ? Inbox : FileLock;
  return (
    <div className="flex items-start gap-3 px-5 py-3">
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm border border-border bg-background text-muted-foreground">
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm text-foreground">{item.name}{item.counterparty ? ` · ${item.counterparty.slice(0,6)}…${item.counterparty.slice(-4)}` : ""}</div>
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
          <time dateTime={new Date(item.timestamp).toISOString()}>
            {new Date(item.timestamp).toLocaleString()}
          </time>
          {item.txDigest ? (
            <Link
              href={suiTxExplorerUrl(item.txDigest)}
              target="_blank"
              className="truncate font-mono text-primary hover:underline"
            >
              {item.txDigest.slice(0, 8)}…{item.txDigest.slice(-6)}
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}

