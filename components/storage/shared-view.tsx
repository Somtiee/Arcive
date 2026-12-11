"use client";

import { isValidSuiObjectId, normalizeSuiObjectId } from "@mysten/sui/utils";
import { Download, Eye, Globe, Inbox, Loader2, Lock, RefreshCw, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { toStorageError } from "@/lib/storage/errors";
import { formatBytes, formatDate } from "@/lib/storage/format";
import { describeSharedFile, discoverSharedFiles, type SharedFileEntry } from "@/lib/storage/recovery";
import { mergeSharedEntries, updateSharedIndex, useSharedIndex } from "@/lib/storage/shared-index";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";
import { shortenAddress } from "@/lib/utils";

import { FilePreview, saveBytes, type PreviewFile } from "./file-preview";
import { useFileOpen } from "./use-file-open";

export function SharedView() {
  const engine = useStorageEngine();
  const address = engine.account?.address ?? null;
  const tier = engine.profile.tier;
  const entries = useSharedIndex(tier, address);
  const params = useSearchParams();
  const [scanning, setScanning] = React.useState(false);
  const [input, setInput] = React.useState("");
  const [preview, setPreview] = React.useState<PreviewFile | null>(null);
  const { open, busyId, status } = useFileOpen();
  const linkHandled = React.useRef<string | null>(null);

  const addById = React.useCallback(
    async (raw: string) => {
      if (!address) return;
      const id = raw.trim();
      if (!isValidSuiObjectId(id)) {
        toast.error("That is not a valid file ID.");
        return;
      }
      try {
        const adapter = await engine.createAdapter();
        const entry = await describeSharedFile(adapter, normalizeSuiObjectId(id), address);
        if (!entry) {
          toast.error(`This file is not shared with ${shortenAddress(address)} on ${engine.profile.label}, or it was deleted.`);
          return;
        }
        updateSharedIndex(tier, address, (current) => mergeSharedEntries(current, [entry]));
        toast.success("File added to Shared with me");
        setInput("");
      } catch (error) {
        toast.error(toStorageError(error).message);
      }
    },
    [address, engine, tier],
  );

  // A share link (?view=shared&file=0x…) adds the file once, after membership is checked on chain.
  React.useEffect(() => {
    const file = params.get("file");
    if (!file || !address || linkHandled.current === `${address}:${file}`) return;
    linkHandled.current = `${address}:${file}`;
    void addById(file);
  }, [params, address, addById]);

  if (!address) {
    return <EmptyState icon={<Inbox className="h-6 w-6" />} title="Connect your Sui wallet" description="Files are shared with Sui addresses." />;
  }

  const scan = async () => {
    setScanning(true);
    try {
      const adapter = await engine.createAdapter();
      const found = await discoverSharedFiles(adapter, address);
      // Drop remembered files whose access was removed: discovery re-checks membership on chain.
      const stillShared = await Promise.all(entries.map((entry) => describeSharedFile(adapter, entry.morseFileId, address)));
      const kept = entries.filter((_, i) => stillShared[i] !== null);
      updateSharedIndex(tier, address, () => mergeSharedEntries(kept, found));
      toast.success(found.length > 0 ? `${found.length} shared file${found.length === 1 ? "" : "s"} found.` : "No new shared files found.");
    } catch (error) {
      toast.error(toStorageError(error).message);
    } finally {
      setScanning(false);
    }
  };

  const openEntry = async (entry: SharedFileEntry, action: "preview" | "download") => {
    const result = await open({ kind: "shared", morseFileId: entry.morseFileId, encrypted: entry.encrypted });
    if (!result) return;
    if (action === "download") saveBytes(result.bytes, result.name);
    else setPreview(result);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <form
          className="flex min-w-[16rem] flex-1 gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void addById(input);
          }}
        >
          <Input value={input} onChange={(event) => setInput(event.target.value)} placeholder="Paste a shared file ID (0x…)" aria-label="Shared file ID" />
          <Button type="submit" variant="outline" disabled={!input.trim()}>
            Add
          </Button>
        </form>
        <Button variant="outline" onClick={scan} disabled={scanning}>
          {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Find shared files
        </Button>
      </div>

      {status ? (
        <p className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 p-2.5 text-sm" aria-live="polite">
          <Loader2 className="h-4 w-4 animate-spin text-primary" /> {status}
        </p>
      ) : null}

      {entries.length === 0 ? (
        <EmptyState
          icon={<Inbox className="h-6 w-6" />}
          title="Nothing shared with you yet"
          description="Open a share link, paste a file ID, or use Find shared files to scan recent shares on Sui."
        />
      ) : (
        <ul className="overflow-hidden rounded-lg border border-border">
          {entries.map((entry) => (
            <li key={entry.morseFileId} className="flex flex-wrap items-center gap-3 border-b border-border/60 px-3 py-2.5 last:border-b-0">
              {busyId === entry.morseFileId ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : entry.encrypted ? (
                <Lock className="h-4 w-4 text-success" />
              ) : (
                <Globe className="h-4 w-4 text-warning" />
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{entry.name ?? <span className="italic text-muted-foreground">Name revealed after decryption</span>}</p>
                <p className="text-xs text-muted-foreground">
                  From {shortenAddress(entry.owner, 6)} · {formatBytes(entry.size)} · added {formatDate(entry.discoveredAt)}
                </p>
              </div>
              <Badge variant={entry.encrypted ? "success" : "warning"}>{entry.encrypted ? "Private" : "Public"}</Badge>
              <Button size="sm" variant="ghost" disabled={busyId !== null} onClick={() => openEntry(entry, "preview")}>
                <Eye className="h-4 w-4" /> Open
              </Button>
              <Button size="sm" variant="ghost" disabled={busyId !== null} onClick={() => openEntry(entry, "download")}>
                <Download className="h-4 w-4" /> Download
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8"
                aria-label="Remove from this list"
                title="Remove from this list (does not change access)"
                onClick={() => updateSharedIndex(tier, address, (current) => current.filter((item) => item.morseFileId !== entry.morseFileId))}
              >
                <X className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-muted-foreground">
        Opening a private file asks your wallet to sign a Seal session (no gas). If the owner removed you, Seal refuses the key
        and the file will not open.
      </p>
      <FilePreview file={preview} onClose={() => setPreview(null)} />
    </div>
  );
}
