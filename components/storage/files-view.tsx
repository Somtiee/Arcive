"use client";

import {
  ChevronRight,
  Download,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  Globe,
  Info,
  Loader2,
  Lock,
  MoreHorizontal,
  Pencil,
  RefreshCw,
  Search,
  Tag,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { toStorageError } from "@/lib/storage/errors";
import {
  addFolder,
  deleteFolder,
  mergeRecovered,
  patchFile,
  renameFolder,
  updateFileIndex,
  useFileIndex,
} from "@/lib/storage/file-index";
import { daysUntil, formatBytes, formatDate } from "@/lib/storage/format";
import { recoverOwnedFiles } from "@/lib/storage/recovery";
import { earlierArciveKeyAddresses } from "@/lib/sui/arcive-key-wallet";
import type { ArciveFileRecord, ArciveFolder } from "@/lib/storage/types";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";
import { cn } from "@/lib/utils";

import { CreateListingDialog } from "@/components/marketplace/create-listing-dialog";
import { tryMarketplaceAddress } from "@/lib/arc/marketplace";

import { EncryptionBadge, availabilityBadge } from "./badges";
import { FileDetailsDialog } from "./file-details-dialog";
import { FilePreview, saveBytes, type PreviewFile } from "./file-preview";
import { ReadinessNotice } from "./readiness-notice";
import { ShareDialog } from "./share-dialog";
import { UploadDialog } from "./upload-dialog";
import { useFileOpen } from "./use-file-open";

function folderPath(folders: ArciveFolder[], id: string | null): ArciveFolder[] {
  const path: ArciveFolder[] = [];
  let current = folders.find((folder) => folder.id === id);
  while (current) {
    path.unshift(current);
    const parentId: string | null = current.parentId;
    current = folders.find((folder) => folder.id === parentId);
  }
  return path;
}

export function FilesView() {
  const engine = useStorageEngine();
  const owner = engine.account?.address ?? null;
  const tier = engine.profile.tier;
  const index = useFileIndex(tier, owner);
  const [folderId, setFolderId] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [uploadOpen, setUploadOpen] = React.useState(false);
  const [details, setDetails] = React.useState<ArciveFileRecord | null>(null);
  const [sharing, setSharing] = React.useState<ArciveFileRecord | null>(null);
  const [listing, setListing] = React.useState<ArciveFileRecord | null>(null);
  // Listings need the marketplace contract; on a network without it the action is hidden, not broken.
  const marketplaceLive = tryMarketplaceAddress() !== null;
  const [preview, setPreview] = React.useState<PreviewFile | null>(null);
  const [nameDialog, setNameDialog] = React.useState<
    { kind: "new-folder" } | { kind: "rename-folder"; folder: ArciveFolder } | { kind: "rename-file"; file: ArciveFileRecord } | null
  >(null);
  const [syncing, setSyncing] = React.useState(false);
  const { open, busyId, status } = useFileOpen();

  const update = React.useCallback(
    (fn: Parameters<typeof updateFileIndex>[2]) => {
      if (owner) updateFileIndex(tier, owner, fn);
    },
    [owner, tier],
  );

  React.useEffect(() => {
    const handler = () => setUploadOpen(true);
    window.addEventListener("arcive:open-upload", handler);
    return () => window.removeEventListener("arcive:open-upload", handler);
  }, []);

  if (!owner) {
    return (
      <div className="flex flex-col gap-4">
        <ReadinessNotice readiness={engine.readiness} />
        <EmptyState icon={<FileText className="h-6 w-6" />} title="Connect your Sui wallet" description="Your files are listed per Sui address and network." />
      </div>
    );
  }

  const search = query.trim().toLowerCase();
  const live = index.files.filter((file) => !file.trashedAt);
  const files = (search ? live.filter((file) => file.name.toLowerCase().includes(search)) : live.filter((file) => (file.folderId ?? null) === folderId))
    .sort((a, b) => b.uploadedAt - a.uploadedAt);
  const folders = search ? [] : index.folders.filter((folder) => folder.parentId === folderId).sort((a, b) => a.name.localeCompare(b.name));
  const path = folderPath(index.folders, folderId);

  const sync = async () => {
    setSyncing(true);
    try {
      const adapter = await engine.createAdapter();
      const recovered = await recoverOwnedFiles(adapter, owner, earlierArciveKeyAddresses(owner));
      update((state) => mergeRecovered(state, recovered));
      const known = new Set(index.files.map((file) => file.morseFileId));
      const added = recovered.filter((file) => !known.has(file.morseFileId)).length;
      toast.success(added > 0 ? `Recovered ${added} file${added === 1 ? "" : "s"} from Sui.` : "Your file list matches the chain.");
    } catch (error) {
      toast.error(toStorageError(error).message);
    } finally {
      setSyncing(false);
    }
  };

  const openFile = async (record: ArciveFileRecord, action: "preview" | "download") => {
    const result = await open({ kind: "own", record });
    if (!result) return;
    if (action === "download") saveBytes(result.bytes, result.name);
    else setPreview(result);
  };

  return (
    <div className="flex flex-col gap-4">
      <ReadinessNotice readiness={engine.readiness} />

      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Folder path" className="flex min-w-0 flex-1 items-center gap-1 text-sm">
          <button type="button" className={cn("hover:underline", folderId === null && "font-semibold")} onClick={() => setFolderId(null)}>
            All files
          </button>
          {path.map((folder) => (
            <React.Fragment key={folder.id}>
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
              <button type="button" className={cn("truncate hover:underline", folder.id === folderId && "font-semibold")} onClick={() => setFolderId(folder.id)}>
                {folder.name}
              </button>
            </React.Fragment>
          ))}
        </nav>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search names" className="h-9 w-48 pl-8" aria-label="Search files" />
        </div>
        <Button size="sm" variant="outline" onClick={() => setNameDialog({ kind: "new-folder" })}>
          <FolderPlus className="h-4 w-4" /> New folder
        </Button>
        <Button size="sm" variant="outline" onClick={sync} disabled={syncing} title="Rebuild the list from Sui">
          {syncing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />} Sync from chain
        </Button>
        <Button size="sm" onClick={() => setUploadOpen(true)} disabled={!engine.readiness.ready}>
          <Upload className="h-4 w-4" /> Upload
        </Button>
      </div>

      {status ? (
        <p className="flex items-center gap-2 rounded-md border border-primary/30 bg-primary/5 p-2.5 text-sm" aria-live="polite">
          <Loader2 className="h-4 w-4 animate-spin text-primary" /> {status}
        </p>
      ) : null}

      {folders.length === 0 && files.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title={search ? "No files match" : folderId ? "This folder is empty" : "No files yet"}
          description={
            search
              ? "Search looks at the names stored in this browser."
              : "Upload a file, or use Sync from chain to recover files you uploaded from another browser."
          }
        />
      ) : (
        <div className="overflow-hidden rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-surface text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="hidden px-3 py-2 font-medium sm:table-cell">Size</th>
                <th className="hidden px-3 py-2 font-medium md:table-cell">Uploaded</th>
                <th className="hidden px-3 py-2 font-medium md:table-cell">Expires</th>
                <th className="w-10 px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {folders.map((folder) => (
                <tr key={folder.id} className="border-t border-border/60 hover:bg-secondary/40">
                  <td className="px-3 py-2" colSpan={4}>
                    <button type="button" className="flex items-center gap-2 font-medium" onClick={() => setFolderId(folder.id)}>
                      <Folder className="h-4 w-4 text-primary" /> {folder.name}
                    </button>
                  </td>
                  <td className="px-3 py-2">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Actions for folder ${folder.name}`}>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={() => setNameDialog({ kind: "rename-folder", folder })}>
                          <Pencil className="h-4 w-4" /> Rename
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => update((state) => deleteFolder(state, folder.id))}>
                          <Trash2 className="h-4 w-4" /> Delete folder (keeps files)
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
              {files.map((file) => (
                <tr key={file.id} className="border-t border-border/60 hover:bg-secondary/40">
                  <td className="max-w-0 px-3 py-2">
                    <button type="button" className="flex w-full min-w-0 items-center gap-2 text-left" onClick={() => openFile(file, "preview")} disabled={busyId !== null}>
                      {busyId === file.morseFileId ? <Loader2 className="h-4 w-4 shrink-0 animate-spin" /> : file.encryption === "seal" ? <Lock className="h-4 w-4 shrink-0 text-success" /> : <Globe className="h-4 w-4 shrink-0 text-warning" />}
                      <span className={cn("truncate", file.nameIsPlaceholder && "italic text-muted-foreground")}>{file.name}</span>
                    </button>
                    <div className="mt-1 flex flex-wrap gap-1 pl-6">
                      <EncryptionBadge record={file} />
                      {file.recipients.length > 0 ? (
                        <Badge variant="muted" className="gap-1">
                          <Users className="h-3 w-3" /> {file.recipients.length}
                        </Badge>
                      ) : null}
                      {availabilityBadge(file)}
                    </div>
                  </td>
                  <td className="hidden px-3 py-2 tabular-nums text-muted-foreground sm:table-cell">{formatBytes(file.size)}</td>
                  <td className="hidden px-3 py-2 text-muted-foreground md:table-cell">{formatDate(file.uploadedAt)}</td>
                  <td className="hidden px-3 py-2 text-muted-foreground md:table-cell">{formatDate(file.storageExpiresAtMs)}</td>
                  <td className="px-3 py-2">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={`Actions for ${file.name}`}>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-52">
                        <DropdownMenuItem onSelect={() => openFile(file, "preview")}>
                          <Eye className="h-4 w-4" /> Open
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => openFile(file, "download")}>
                          <Download className="h-4 w-4" /> Download
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setDetails(file)}>
                          <Info className="h-4 w-4" /> Details and storage
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => setSharing(file)}>
                          <Users className="h-4 w-4" /> {file.encryption === "seal" ? "Share" : "Share link"}
                        </DropdownMenuItem>
                        {marketplaceLive ? (
                          <DropdownMenuItem onSelect={() => setListing(file)}>
                            <Tag className="h-4 w-4" /> Create access listing
                          </DropdownMenuItem>
                        ) : null}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={() => setNameDialog({ kind: "rename-file", file })}>
                          <Pencil className="h-4 w-4" /> Rename
                        </DropdownMenuItem>
                        <DropdownMenuSub>
                          <DropdownMenuSubTrigger>
                            <Folder className="h-4 w-4" /> Move to
                          </DropdownMenuSubTrigger>
                          <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                            <DropdownMenuItem onSelect={() => update((state) => patchFile(state, file.id, { folderId: null }))}>All files</DropdownMenuItem>
                            {index.folders.map((folder) => (
                              <DropdownMenuItem key={folder.id} onSelect={() => update((state) => patchFile(state, file.id, { folderId: folder.id }))}>
                                {folderPath(index.folders, folder.id).map((part) => part.name).join(" / ")}
                              </DropdownMenuItem>
                            ))}
                          </DropdownMenuSubContent>
                        </DropdownMenuSub>
                        <DropdownMenuSeparator />
                        <DropdownMenuLabel className="text-[11px] font-normal text-muted-foreground">Trash keeps the file stored</DropdownMenuLabel>
                        <DropdownMenuItem onSelect={() => update((state) => patchFile(state, file.id, { trashedAt: Date.now() }))}>
                          <Trash2 className="h-4 w-4" /> Move to trash
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        Names, folders and trash are kept in this browser only and never published on chain. Sync from chain restores the
        files themselves; encrypted files get their names back when opened.
      </p>

      <UploadDialog open={uploadOpen} onOpenChange={setUploadOpen} folderId={folderId} />
      <FileDetailsDialog key={details?.id ?? "none"} record={details} onClose={() => setDetails(null)} />
      <ShareDialog record={sharing} onClose={() => setSharing(null)} />
      {listing ? <CreateListingDialog file={listing} onClose={() => setListing(null)} /> : null}
      <FilePreview file={preview} onClose={() => setPreview(null)} />
      <NameDialog
        key={nameDialog ? (nameDialog.kind === "rename-folder" ? nameDialog.folder.id : nameDialog.kind === "rename-file" ? nameDialog.file.id : "new") : "closed"}
        state={nameDialog}
        onClose={() => setNameDialog(null)}
        onSubmit={(name) => {
          if (!nameDialog) return;
          if (nameDialog.kind === "new-folder") update((state) => addFolder(state, name, folderId));
          if (nameDialog.kind === "rename-folder") update((state) => renameFolder(state, nameDialog.folder.id, name));
          if (nameDialog.kind === "rename-file") update((state) => patchFile(state, nameDialog.file.id, { name: name.trim(), nameIsPlaceholder: false }));
          setNameDialog(null);
        }}
      />
    </div>
  );
}

function NameDialog({
  state,
  onClose,
  onSubmit,
}: {
  state: { kind: "new-folder" } | { kind: "rename-folder"; folder: ArciveFolder } | { kind: "rename-file"; file: ArciveFileRecord } | null;
  onClose: () => void;
  onSubmit: (name: string) => void;
}) {
  const initial = state?.kind === "rename-folder" ? state.folder.name : state?.kind === "rename-file" ? state.file.name : "";
  const [value, setValue] = React.useState(initial);
  const title = state?.kind === "new-folder" ? "New folder" : "Rename";
  return (
    <Dialog open={state !== null} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (value.trim()) onSubmit(value.trim().slice(0, 255));
          }}
          className="flex flex-col gap-3"
        >
          <Input autoFocus value={value} onChange={(event) => setValue(event.target.value)} maxLength={255} />
          {state?.kind === "rename-file" ? (
            <p className="text-xs text-muted-foreground">Renaming changes the name in this browser only. Nothing is written on chain.</p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!value.trim()}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
