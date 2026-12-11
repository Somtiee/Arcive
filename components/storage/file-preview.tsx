"use client";

import { Download, FileQuestion, ShieldCheck, X } from "lucide-react";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export type PreviewFile = {
  name: string;
  mimeType: string;
  bytes: Uint8Array;
  encrypted: boolean;
  verifiedBy: "stored-digest" | "walrus-blob-id";
};

type Kind = "image" | "pdf" | "video" | "audio" | "text" | "none";

const TEXT_LIMIT = 512 * 1024;

function kindFor(mime: string): Kind {
  // SVG can carry script; it is only ever shown through <img>, where scripts do not run.
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime.startsWith("text/") || mime === "application/json" || mime === "application/xml") return "text";
  return "none";
}

/**
 * Previews verified file bytes. Shared files can be hostile, so nothing is rendered as a document in
 * this origin: text (including HTML) is shown as plain text, PDFs load in a sandboxed frame, and media
 * use native elements.
 */
export function FilePreview({ file, onClose }: { file: PreviewFile | null; onClose: () => void }) {
  const kind = file ? kindFor(file.mimeType) : "none";
  const url = React.useMemo(() => {
    if (!file) return null;
    const type = kind === "none" || kind === "text" ? "application/octet-stream" : file.mimeType;
    return URL.createObjectURL(new Blob([file.bytes as BlobPart], { type }));
  }, [file, kind]);
  React.useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  if (!file) return null;
  const text = kind === "text" ? new TextDecoder("utf-8", { fatal: false }).decode(file.bytes.slice(0, TEXT_LIMIT)) : "";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6" onClick={onClose}>
      <div
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-border bg-background shadow-2xl"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-label={`Preview of ${file.name}`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <p className="truncate text-sm font-semibold">{file.name}</p>
            <Badge variant="muted" className="hidden sm:inline-flex">{file.mimeType || "unknown type"}</Badge>
          </div>
          <div className="flex items-center gap-2">
            {url ? (
              <Button asChild size="sm" variant="outline">
                <a href={url} download={file.name}>
                  <Download className="h-4 w-4" /> Download
                </a>
              </Button>
            ) : null}
            <button type="button" onClick={onClose} className="rounded-md p-1.5 text-muted-foreground hover:bg-secondary/60" aria-label="Close preview">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="flex items-center gap-2 border-b border-border bg-success/5 px-4 py-2 text-xs text-muted-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-success" />
          {file.encrypted ? "Decrypted in your browser. " : ""}
          Content verified against its {file.verifiedBy === "stored-digest" ? "recorded SHA-256 digest" : "Walrus blob ID"}.
        </div>
        <div className="flex min-h-[40vh] flex-1 items-center justify-center overflow-auto bg-surface/40 p-3">
          {url && kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt={file.name} className="max-h-[75vh] w-auto object-contain" />
          ) : null}
          {url && kind === "pdf" ? (
            <iframe title={file.name} src={url} sandbox="" className="h-[75vh] w-full rounded-md border-0 bg-white" />
          ) : null}
          {url && kind === "video" ? <video src={url} controls playsInline className="max-h-[75vh] w-full rounded-md bg-black" /> : null}
          {url && kind === "audio" ? <audio src={url} controls className="w-full" /> : null}
          {kind === "text" ? (
            <pre className="h-[75vh] w-full overflow-auto whitespace-pre-wrap break-words rounded-md bg-surface p-4 font-mono text-xs">
              {text}
              {file.bytes.byteLength > TEXT_LIMIT ? "\n\n… (preview truncated; download for the full file)" : ""}
            </pre>
          ) : null}
          {kind === "none" ? (
            <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
              <FileQuestion className="h-8 w-8 text-muted-foreground" />
              <p className="text-sm">No preview for this file type. Use Download to open it.</p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function saveBytes(bytes: Uint8Array, name: string) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/octet-stream" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
