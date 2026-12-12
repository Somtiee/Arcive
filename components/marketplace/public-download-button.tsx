"use client";

import { Download, Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { saveBytes } from "@/components/storage/file-preview";
import { Button } from "@/components/ui/button";
import type { ListingFile } from "@/lib/arc/listing-file";
import { toStorageError } from "@/lib/storage/errors";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";

function extension(contentType: string) {
  const sub = contentType.split("/")[1]?.split(/[;+]/)[0] ?? "";
  return /^[a-z0-9]{1,8}$/i.test(sub) && sub !== "octet-stream" ? `.${sub.toLowerCase()}` : "";
}

/**
 * Downloads a public listing's file from Walrus. The bytes are checked against the Walrus blob id on the
 * Morse record before they are saved, so a buyer never saves something other than what was listed.
 */
export function PublicDownloadButton({
  file,
  listingId,
  title,
  size = "sm",
}: {
  file: ListingFile;
  listingId: string;
  title?: string | null;
  size?: "sm" | "md";
}) {
  const engine = useStorageEngine();
  const [busy, setBusy] = React.useState(false);
  const download = async () => {
    setBusy(true);
    try {
      const adapter = await engine.createAdapter();
      const result = await adapter.retrieve(file.morseFileId, { expected: { blobId: file.blobId } });
      const base = (title?.trim() || `arcive-listing-${listingId}`).replace(/[^\w.\- ]+/g, "").slice(0, 80) || `arcive-listing-${listingId}`;
      saveBytes(result.bytes, base + extension(file.contentType));
      toast.success("Downloaded and checked against its Walrus blob id.");
    } catch (error) {
      toast.error(toStorageError(error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size={size} onClick={() => void download()} disabled={busy}>
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download file
    </Button>
  );
}
