"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Archive, Loader2, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import type { LegacyFile } from "@/app/api/legacy/files/route";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useSuiTransactionExecutor } from "@/lib/sui/use-transaction-executor";
import { buildDeleteBlobTransaction } from "@/lib/storage/blob-lifecycle";
import { toStorageError } from "@/lib/storage/errors";
import { formatBytes, formatDate } from "@/lib/storage/format";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";

import { CopyButton } from "./copy-field";

/**
 * Files from the old DecenDrive scheme. Read-only: they cannot be opened here, because the only way
 * to decrypt them was the broken key scheme that has been removed. They are labelled as exposed and
 * their owners are asked to re-upload anything that must stay private.
 */
export function LegacyView() {
  const engine = useStorageEngine();
  const owner = engine.account?.address ?? null;
  const [deleting, setDeleting] = React.useState<LegacyFile | null>(null);
  const query = useQuery({
    queryKey: ["legacy-files", engine.profile.tier, owner],
    enabled: Boolean(owner),
    queryFn: async () => {
      const response = await fetch(`/api/legacy/files?owner=${encodeURIComponent(owner!)}`, { cache: "no-store" });
      if (!response.ok) throw new Error("Could not list legacy files.");
      return (await response.json()) as { supported: boolean; files: LegacyFile[] };
    },
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">
        <p className="flex items-center gap-2 font-semibold text-destructive">
          <AlertTriangle className="h-4 w-4" /> Exposed: re-upload required
        </p>
        <p className="mt-1">
          DecenDrive published each wallet&apos;s file encryption key on Sui, so anyone can decrypt these files. They are not
          private and ARCIVE does not treat them as private. ARCIVE has removed that key scheme and no longer opens these
          files. If a file must stay confidential, upload a copy you hold as a private (Seal) file, then delete the old
          Walrus blob below. Deleting stops Walrus from serving it but cannot recall copies others already downloaded.
        </p>
      </div>

      {!owner ? (
        <EmptyState icon={<Archive className="h-6 w-6" />} title="Connect your Sui wallet" />
      ) : query.isLoading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Reading your objects from Sui…
        </p>
      ) : query.isError ? (
        <p className="text-sm text-destructive">Could not list legacy files. Try again shortly.</p>
      ) : !query.data?.supported ? (
        <EmptyState icon={<Archive className="h-6 w-6" />} title="No legacy files on this network" description="DecenDrive was only deployed to Mainnet." />
      ) : query.data.files.length === 0 ? (
        <EmptyState icon={<Archive className="h-6 w-6" />} title="No legacy files" description="This wallet holds no DecenDrive uploads." />
      ) : (
        <ul className="overflow-hidden rounded-lg border border-border">
          {query.data.files.map((file) => (
            <li key={file.blobId} className="flex flex-wrap items-center gap-3 border-b border-border/60 px-3 py-2.5 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  {formatBytes(file.size)} · {formatDate(file.uploadedAt)} · blob {file.blobId.slice(0, 10)}…
                  <CopyButton value={file.blobId} label="Blob ID" className="h-6 w-6" />
                </p>
              </div>
              <Badge variant="destructive">{file.legacyKeyPublished ? "Key published: treat as public" : "Unencrypted: public"}</Badge>
              <Badge variant="muted">Legacy</Badge>
              {file.storageExpired ? <Badge variant="muted">Storage expired</Badge> : null}
              {file.blobObjectId && file.deletable ? (
                <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleting(file)} disabled={!engine.readiness.ready}>
                  <Trash2 className="h-4 w-4" /> Delete blob
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <DeleteLegacyDialog key={deleting?.blobId ?? "none"} file={deleting} onClose={() => setDeleting(null)} onDeleted={() => query.refetch()} />
    </div>
  );
}

function DeleteLegacyDialog({ file, onClose, onDeleted }: { file: LegacyFile | null; onClose: () => void; onDeleted: () => void }) {
  const engine = useStorageEngine();
  const { executeTransaction, isPending } = useSuiTransactionExecutor();
  const [confirmed, setConfirmed] = React.useState(false);
  if (!file?.blobObjectId) return null;
  const isMainnet = engine.profile.tier === "mainnet";
  return (
    <Dialog open onOpenChange={(next) => !next && !isPending && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Delete the Walrus blob for {file.name}?</DialogTitle>
          <DialogDescription>
            Walrus stops serving the blob and its storage is returned to you. Anyone who already downloaded it keeps their copy.
          </DialogDescription>
        </DialogHeader>
        {isMainnet ? (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            I confirm this Mainnet transaction.
          </label>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={isPending}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            disabled={isPending || (isMainnet && !confirmed) || !engine.account}
            onClick={async () => {
              try {
                await executeTransaction(buildDeleteBlobTransaction(engine.profile, engine.suiClient, file.blobObjectId!, engine.account!.address));
                toast.success("Legacy blob deleted");
                onDeleted();
                onClose();
              } catch (error) {
                toast.error(toStorageError(error).message);
              }
            }}
          >
            {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Delete blob
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
