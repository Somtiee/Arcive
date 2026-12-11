"use client";

import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useSuiTransactionExecutor } from "@/lib/sui/use-transaction-executor";
import { buildDeleteBlobTransaction } from "@/lib/storage/blob-lifecycle";
import { toStorageError } from "@/lib/storage/errors";
import { patchFile, removeFile, updateFileIndex, useFileIndex } from "@/lib/storage/file-index";
import { formatBytes, formatDate } from "@/lib/storage/format";
import type { ArciveFileRecord } from "@/lib/storage/types";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";

import { EncryptionBadge } from "./badges";

export function TrashView() {
  const engine = useStorageEngine();
  const owner = engine.account?.address ?? null;
  const tier = engine.profile.tier;
  const index = useFileIndex(tier, owner);
  const [deleting, setDeleting] = React.useState<ArciveFileRecord | null>(null);

  if (!owner) {
    return <EmptyState icon={<Trash2 className="h-6 w-6" />} title="Connect your Sui wallet" />;
  }
  const trashed = index.files.filter((file) => file.trashedAt).sort((a, b) => (b.trashedAt ?? 0) - (a.trashedAt ?? 0));

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Trash only hides files in this browser: they stay stored and shared until you delete them permanently.
      </p>
      {trashed.length === 0 ? (
        <EmptyState icon={<Trash2 className="h-6 w-6" />} title="Trash is empty" />
      ) : (
        <ul className="overflow-hidden rounded-lg border border-border">
          {trashed.map((file) => (
            <li key={file.id} className="flex flex-wrap items-center gap-3 border-b border-border/60 px-3 py-2.5 last:border-b-0">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-xs text-muted-foreground">
                  {formatBytes(file.size)} · trashed {formatDate(file.trashedAt)}
                </p>
              </div>
              <EncryptionBadge record={file} />
              <Button size="sm" variant="ghost" onClick={() => updateFileIndex(tier, owner, (state) => patchFile(state, file.id, { trashedAt: null }))}>
                <RotateCcw className="h-4 w-4" /> Restore
              </Button>
              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setDeleting(file)} disabled={file.ownerSuiAddress !== owner}>
                <Trash2 className="h-4 w-4" /> Delete permanently
              </Button>
            </li>
          ))}
        </ul>
      )}
      <DeleteDialog key={deleting?.id ?? "none"} record={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

type Step = "idle" | "morse" | "walrus" | "done";

function DeleteDialog({ record, onClose }: { record: ArciveFileRecord | null; onClose: () => void }) {
  const engine = useStorageEngine();
  const { executeTransaction } = useSuiTransactionExecutor();
  const [confirmed, setConfirmed] = React.useState(false);
  const [step, setStep] = React.useState<Step>("idle");
  const isMainnet = engine.profile.tier === "mainnet";
  if (!record) return null;

  const run = async () => {
    const owner = engine.account?.address;
    if (!owner) return;
    try {
      setStep("morse");
      const adapter = await engine.createAdapter();
      await adapter.deleteFile(record.morseFileId);
      // The Morse entry is gone; drop it locally before the optional Walrus step.
      updateFileIndex(engine.profile.tier, owner, (state) => removeFile(state, record.id));
      if (record.walrusBlobObjectId) {
        setStep("walrus");
        try {
          await executeTransaction(buildDeleteBlobTransaction(engine.profile, engine.suiClient, record.walrusBlobObjectId, owner));
        } catch (error) {
          toast.warning("The Morse entry was deleted, but the Walrus blob was not.", {
            description: `${toStorageError(error).message} The blob expires on its own at the end of its storage period.`,
          });
          setStep("done");
          onClose();
          return;
        }
      }
      setStep("done");
      toast.success("File deleted");
      onClose();
    } catch (error) {
      setStep("idle");
      toast.error(toStorageError(error).message);
    }
  };

  const busy = step === "morse" || step === "walrus";
  return (
    <Dialog open onOpenChange={(next) => !next && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {record.name} permanently?</DialogTitle>
          <DialogDescription>
            This deletes the Morse entry (recipients lose access) and then the Walrus blob, in two wallet approvals. Anyone who
            already downloaded the file keeps their copy.
            {record.encryption === "none" ? " Public files may also remain in aggregator caches for a while." : ""}
          </DialogDescription>
        </DialogHeader>
        {isMainnet ? (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-0.5" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
            I confirm these Mainnet transactions.
          </label>
        ) : null}
        {busy ? (
          <p className="flex items-center gap-2 text-sm text-primary">
            <Loader2 className="h-4 w-4 animate-spin" />
            {step === "morse" ? "Step 1 of 2: approve deleting the Morse entry" : "Step 2 of 2: approve deleting the Walrus blob"}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={run} disabled={busy || (isMainnet && !confirmed) || !engine.readiness.ready}>
            Delete permanently
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
