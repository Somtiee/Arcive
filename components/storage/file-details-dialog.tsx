"use client";

import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { getWALBalance } from "@/lib/sui/wallet";
import { suiObjectExplorerUrl, suiTxExplorerUrl } from "@/lib/sui/explorer";
import { useSuiTransactionExecutor } from "@/lib/sui/use-transaction-executor";
import { buildExtendTransaction, quoteExtension } from "@/lib/storage/blob-lifecycle";
import { epochEndMs, fetchWalrusTiming, formatTokenAmount } from "@/lib/storage/costs";
import { toStorageError } from "@/lib/storage/errors";
import { patchFile, updateFileIndex } from "@/lib/storage/file-index";
import { formatBytes, formatDateTime } from "@/lib/storage/format";
import type { ArciveFileRecord } from "@/lib/storage/types";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";

import { CopyField } from "./copy-field";
import { EncryptionBadge, availabilityBadge } from "./badges";

export function FileDetailsDialog({ record, onClose }: { record: ArciveFileRecord | null; onClose: () => void }) {
  const engine = useStorageEngine();
  const { executeTransaction, isPending } = useSuiTransactionExecutor();
  const [epochs, setEpochs] = React.useState(5);
  const [confirmed, setConfirmed] = React.useState(false);
  const isMainnet = engine.profile.tier === "mainnet";

  const storage = useQuery({
    queryKey: ["blob-storage", record?.walrusBlobObjectId],
    enabled: Boolean(record?.walrusBlobObjectId),
    queryFn: async () => {
      const adapter = await engine.createAdapter();
      return adapter.readBlobStorage(record!.walrusBlobObjectId);
    },
  });
  const timing = useQuery({
    queryKey: ["walrus-timing", engine.profile.tier],
    enabled: Boolean(record),
    staleTime: 60_000,
    queryFn: () => fetchWalrusTiming(engine.profile, engine.suiClient),
  });
  const quote = useQuery({
    queryKey: ["extend-quote", record?.walrusBlobObjectId, storage.data?.storageSize, epochs],
    enabled: Boolean(storage.data && epochs > 0 && engine.account),
    queryFn: async () => {
      const [cost, wal] = await Promise.all([
        quoteExtension(engine.profile, engine.suiClient, storage.data!.storageSize, epochs),
        getWALBalance(engine.account!.address),
      ]);
      return { cost, wal: wal.totalMist };
    },
  });

  if (!record) return null;

  const live = storage.data;
  const expired = live ? live.endEpoch <= live.currentEpoch : false;
  const maxEpochs = timing.data && live ? Math.max(0, timing.data.currentEpoch + timing.data.maxEpochsAhead - live.endEpoch) : null;
  const enoughWal = quote.data ? quote.data.wal >= quote.data.cost : false;
  const isOwner = engine.account?.address === record.ownerSuiAddress;
  const canRenew =
    isOwner && live && !expired && epochs > 0 && (maxEpochs === null || epochs <= maxEpochs) && enoughWal && (!isMainnet || confirmed) && engine.readiness.ready;

  const renew = async () => {
    if (!live || !engine.account) return;
    try {
      const { digest } = await executeTransaction(buildExtendTransaction(engine.profile, engine.suiClient, record.walrusBlobObjectId, epochs));
      const refreshed = await storage.refetch();
      const end = refreshed.data?.endEpoch ?? live.endEpoch + epochs;
      updateFileIndex(engine.profile.tier, engine.account.address, (state) =>
        patchFile(state, record.id, {
          storageEndEpoch: end,
          storageExpiresAtMs: (timing.data ? epochEndMs(timing.data, end) : null) ?? refreshed.data?.expiresAtMs ?? record.storageExpiresAtMs,
          availability: "available",
        }),
      );
      toast.success("Storage extended", { description: `Transaction ${digest.slice(0, 10)}…` });
      setConfirmed(false);
    } catch (error) {
      toast.error(toStorageError(error).message);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="truncate pr-6">{record.name}</DialogTitle>
          <DialogDescription>
            {formatBytes(record.size)} · {record.mimeType} · uploaded {formatDateTime(record.uploadedAt)}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5">
          <EncryptionBadge record={record} />
          {availabilityBadge(record)}
        </div>
        <div className="rounded-md border border-border px-3">
          <CopyField label="Morse entry" value={record.morseFileId} href={suiObjectExplorerUrl(record.morseFileId)} />
          <CopyField label="Walrus blob ID" value={record.walrusBlobId} />
          <CopyField label="Walrus blob object" value={record.walrusBlobObjectId} href={record.walrusBlobObjectId ? suiObjectExplorerUrl(record.walrusBlobObjectId) : null} />
          <CopyField label="Content SHA-256" value={record.contentDigest} />
          <CopyField label="Stored SHA-256" value={record.storedDigest} />
          <CopyField label="Transaction" value={record.txDigest} href={record.txDigest ? suiTxExplorerUrl(record.txDigest) : null} />
          <CopyField label="On-chain label" value={record.onChainName} full />
          {record.seal ? <CopyField label="Seal policy prefix" value={record.seal.prefixHex} /> : null}
          <div className="flex items-center justify-between py-2 text-xs">
            <span className="text-muted-foreground">Last verified</span>
            <span>{record.verifiedAt ? formatDateTime(record.verifiedAt) : "Not yet"}</span>
          </div>
        </div>

        <section className="rounded-md border border-border p-3 text-sm">
          <h3 className="mb-2 font-medium">Walrus storage</h3>
          {storage.isLoading ? (
            <p className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Reading the blob from Sui…
            </p>
          ) : live ? (
            <div className="grid grid-cols-2 gap-y-1 text-xs">
              <span className="text-muted-foreground">Current epoch</span>
              <span className="text-right">{live.currentEpoch}</span>
              <span className="text-muted-foreground">Paid through epoch</span>
              <span className="text-right">{live.endEpoch}</span>
              <span className="text-muted-foreground">Expires</span>
              <span className="text-right">{expired ? "Expired" : live.expiresAtMs ? `About ${formatDateTime(live.expiresAtMs)}` : "Unknown"}</span>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">The blob object could not be read. It may have been deleted.</p>
          )}

          {isOwner && live && !expired ? (
            <div className="mt-3 flex flex-col gap-2 border-t border-border/60 pt-3">
              <label htmlFor="extend-epochs" className="text-xs font-medium">
                Extend by epochs{maxEpochs !== null ? ` (up to ${maxEpochs})` : ""}
              </label>
              <div className="flex items-center gap-2">
                <Input
                  id="extend-epochs"
                  type="number"
                  min={1}
                  max={maxEpochs ?? undefined}
                  value={epochs}
                  onChange={(event) => setEpochs(Math.max(0, Math.floor(Number(event.target.value) || 0)))}
                  className="w-24"
                />
                <span className="text-xs text-muted-foreground">
                  {quote.data
                    ? `${formatTokenAmount(quote.data.cost, "WAL")} · you hold ${formatTokenAmount(quote.data.wal, "WAL")}`
                    : quote.isFetching
                      ? "Pricing…"
                      : ""}
                </span>
              </div>
              {quote.data && !enoughWal ? (
                <p className="text-xs text-destructive">Not enough WAL for this extension. Add WAL to your wallet; ARCIVE does not swap tokens.</p>
              ) : null}
              {isMainnet ? (
                <label className="flex items-start gap-2 text-xs">
                  <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
                  I confirm this Mainnet transaction spends real WAL and SUI.
                </label>
              ) : null}
              <Button size="sm" className="self-start" disabled={!canRenew || isPending} onClick={renew}>
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Extend storage
              </Button>
            </div>
          ) : null}
          {expired ? (
            <p className="mt-2 text-xs text-destructive">
              Walrus storage for this file has ended, so its content can no longer be retrieved or renewed. Upload it again if
              you still have it.
            </p>
          ) : null}
        </section>
      </DialogContent>
    </Dialog>
  );
}
