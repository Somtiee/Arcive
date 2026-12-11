"use client";

import { isValidSuiAddress, normalizeSuiAddress } from "@mysten/sui/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, Loader2, UserMinus, UserPlus } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { toStorageError } from "@/lib/storage/errors";
import { patchFile, updateFileIndex } from "@/lib/storage/file-index";
import type { ArciveFileRecord } from "@/lib/storage/types";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";
import { shortenAddress } from "@/lib/utils";

import { CopyButton, CopyField } from "./copy-field";
import { useStorageCapabilities } from "./use-capabilities";

export function shareLinkFor(morseFileId: string) {
  return `${window.location.origin}/dashboard?view=shared&file=${encodeURIComponent(morseFileId)}`;
}

export function ShareDialog({ record, onClose }: { record: ArciveFileRecord | null; onClose: () => void }) {
  if (!record) return null;
  return record.encryption === "seal" ? <PrivateShare record={record} onClose={onClose} /> : <PublicShare record={record} onClose={onClose} />;
}

function PublicShare({ record, onClose }: { record: ArciveFileRecord; onClose: () => void }) {
  const { profile } = useStorageEngine();
  const url = `${profile.aggregatorUrl}/v1/blobs/${record.walrusBlobId}`;
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-warning" /> Public file
          </DialogTitle>
          <DialogDescription>
            This file is not encrypted, so there is no access list to manage: anyone who has the blob ID can download it from
            any Walrus aggregator. To share privately, upload the file again as a private file.
          </DialogDescription>
        </DialogHeader>
        <div className="rounded-md border border-border px-3">
          <CopyField label="Walrus blob ID" value={record.walrusBlobId} />
          <CopyField label="Download URL" value={url} />
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PrivateShare({ record, onClose }: { record: ArciveFileRecord; onClose: () => void }) {
  const engine = useStorageEngine();
  const { capabilities } = useStorageCapabilities();
  const queryClient = useQueryClient();
  const [address, setAddress] = React.useState("");
  const [pending, setPending] = React.useState<string | null>(null);
  const [walletAction, setWalletAction] = React.useState<string | null>(null);

  const members = useQuery({
    queryKey: ["recipient-file", record.morseFileId],
    queryFn: async () => (await engine.createAdapter()).getFile(record.morseFileId),
  });
  const recipients = (members.data?.members ?? []).filter((member) => member !== members.data?.owner);
  const sharingAvailable = capabilities.recipientSharing.state === "available";
  const isOwner = engine.account?.address === record.ownerSuiAddress;
  const candidate = address.trim();
  const candidateValid = isValidSuiAddress(candidate);

  const change = async (kind: "add" | "remove", target: string) => {
    const normalized = normalizeSuiAddress(target);
    setPending(normalized);
    try {
      const adapter = await engine.createAdapter(({ action }) => setWalletAction(action));
      setWalletAction("Approve the access change in your wallet");
      if (kind === "add") await adapter.addRecipient(record.morseFileId, normalized);
      else await adapter.removeRecipient(record.morseFileId, normalized);
      const refreshed = await members.refetch();
      const next = (refreshed.data?.members ?? []).filter((member) => member !== refreshed.data?.owner);
      if (engine.account) {
        updateFileIndex(engine.profile.tier, engine.account.address, (state) => patchFile(state, record.id, { recipients: next }));
      }
      await queryClient.invalidateQueries({ queryKey: ["recipient-file", record.morseFileId] });
      toast.success(kind === "add" ? "Recipient added" : "Recipient removed");
      if (kind === "add") setAddress("");
    } catch (error) {
      toast.error(toStorageError(error).message);
    } finally {
      setPending(null);
      setWalletAction(null);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="truncate pr-6">Share {record.name}</DialogTitle>
          <DialogDescription>
            Recipients are Sui addresses in this file&apos;s on-chain member list. Seal key servers release the decryption key
            only to members, after the recipient signs in with that wallet.
          </DialogDescription>
        </DialogHeader>

        {!sharingAvailable ? <p className="rounded-md border border-warning/40 bg-warning/10 p-2 text-xs">{capabilities.recipientSharing.detail}</p> : null}

        {isOwner ? (
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (candidateValid) void change("add", candidate);
            }}
          >
            <Input value={address} onChange={(event) => setAddress(event.target.value)} placeholder="Recipient Sui address (0x…)" aria-label="Recipient Sui address" />
            <Button type="submit" disabled={!candidateValid || pending !== null || !sharingAvailable || !engine.readiness.ready}>
              <UserPlus className="h-4 w-4" /> Add
            </Button>
          </form>
        ) : null}
        {candidate && !candidateValid ? <p className="text-xs text-destructive">That is not a valid Sui address.</p> : null}
        {walletAction ? (
          <p className="flex items-center gap-2 text-xs text-primary">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> {walletAction}
          </p>
        ) : null}

        <div className="rounded-md border border-border">
          {members.isLoading ? (
            <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Reading members from Sui…
            </p>
          ) : members.isError ? (
            <p className="p-3 text-sm text-destructive">Could not read this file&apos;s members from Sui.</p>
          ) : recipients.length === 0 ? (
            <p className="p-3 text-sm text-muted-foreground">Only you can decrypt this file.</p>
          ) : (
            <ul>
              {recipients.map((member) => (
                <li key={member} className="flex items-center justify-between gap-2 border-b border-border/60 px-3 py-2 last:border-b-0">
                  <code className="truncate font-mono text-xs" title={member}>
                    {shortenAddress(member, 8)}
                  </code>
                  {isOwner ? (
                    <Button size="sm" variant="ghost" disabled={pending !== null || !engine.readiness.ready} onClick={() => change("remove", member)}>
                      {pending === member ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserMinus className="h-4 w-4" />} Remove
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Removing a recipient stops Seal from releasing the key to them from now on. It cannot take back a copy they already
          downloaded, or a key their open session already holds.
        </p>

        <div className="flex items-center justify-between gap-2 rounded-md border border-border p-2 text-xs">
          <span className="text-muted-foreground">Send recipients the share link. It contains only the file&apos;s on-chain ID.</span>
          <CopyButton value={shareLinkFor(record.morseFileId)} label="Share link" />
        </div>
      </DialogContent>
    </Dialog>
  );
}
