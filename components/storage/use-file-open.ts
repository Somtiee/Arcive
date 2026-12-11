"use client";

import * as React from "react";
import { toast } from "sonner";

import { toStorageError } from "@/lib/storage/errors";
import { patchFile, updateFileIndex } from "@/lib/storage/file-index";
import { updateSharedIndex } from "@/lib/storage/shared-index";
import type { ArciveFileRecord } from "@/lib/storage/types";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";

import type { PreviewFile } from "./file-preview";

export type OpenTarget =
  | { kind: "own"; record: ArciveFileRecord }
  | { kind: "shared"; morseFileId: string; encrypted: boolean };

/**
 * Downloads, verifies and (if encrypted) decrypts a file. Failures are reported and never presented
 * as success; bytes are only handed to the caller after every check passed.
 */
export function useFileOpen() {
  const engine = useStorageEngine();
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [status, setStatus] = React.useState<string | null>(null);

  const open = React.useCallback(
    async (target: OpenTarget): Promise<PreviewFile | null> => {
      const morseFileId = target.kind === "own" ? target.record.morseFileId : target.morseFileId;
      const encrypted = target.kind === "own" ? target.record.encryption === "seal" : target.encrypted;
      const owner = engine.account?.address;
      if (!owner) {
        toast.error("Connect your Sui wallet first.");
        return null;
      }
      setBusyId(morseFileId);
      try {
        setStatus(null);
        const adapter = await engine.createAdapter();
        const sessionKey = encrypted ? await engine.sealSession(({ action }) => setStatus(action)) : null;
        setStatus(encrypted ? "Downloading, verifying and decrypting…" : "Downloading and verifying…");
        const result = await adapter.retrieve(morseFileId, {
          sessionKey,
          expected:
            target.kind === "own"
              ? {
                  blobId: target.record.walrusBlobId,
                  storedDigest: target.record.storedDigest,
                  contentDigest: target.record.contentDigest,
                }
              : undefined,
        });

        if (target.kind === "own") {
          const record = target.record;
          const learnedName = record.nameIsPlaceholder && result.encrypted;
          updateFileIndex(engine.profile.tier, owner, (state) =>
            patchFile(state, record.id, {
              availability: "available",
              verifiedAt: Date.now(),
              ...(learnedName ? { name: result.name, mimeType: result.mimeType, nameIsPlaceholder: false } : {}),
            }),
          );
        } else if (result.encrypted) {
          updateSharedIndex(engine.profile.tier, owner, (entries) =>
            entries.map((entry) =>
              entry.morseFileId === morseFileId ? { ...entry, name: result.name, mimeType: result.mimeType } : entry,
            ),
          );
        }

        const name =
          target.kind === "own" && !target.record.nameIsPlaceholder ? target.record.name : result.name;
        const mimeType =
          target.kind === "own" && !target.record.nameIsPlaceholder ? target.record.mimeType : result.mimeType;
        return { name, mimeType, bytes: result.bytes, encrypted: result.encrypted, verifiedBy: result.verifiedBy };
      } catch (error) {
        const storageError = toStorageError(error);
        if (target.kind === "own" && (storageError.code === "storage-expired" || storageError.code === "blob-missing")) {
          updateFileIndex(engine.profile.tier, owner, (state) =>
            patchFile(state, target.record.id, { availability: storageError.code === "storage-expired" ? "expired" : "missing" }),
          );
        }
        toast.error(storageError.message, { description: storageError.retryable ? "You can try again." : undefined });
        return null;
      } finally {
        setBusyId(null);
        setStatus(null);
      }
    },
    [engine],
  );

  return { open, busyId, status };
}
