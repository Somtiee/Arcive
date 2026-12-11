import type { EncryptionMode, StorageTier } from "./types";

/**
 * Upload validation, run before any cost estimate, wallet prompt or network call.
 *
 * Size limit: Seal encrypts the whole file in browser memory and Walrus encodes it in WASM, so very large
 * files fail on ordinary devices. 100 MiB is a conservative ceiling for both modes; Walrus itself accepts
 * much larger blobs.
 */

export const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
export const MAX_FILENAME_LENGTH = 255;
export const MIN_EPOCHS = 1;

export type UploadRequest = {
  name: string;
  size: number;
  mimeType: string;
  mode: EncryptionMode;
  epochs: number;
};

export type UploadContext = {
  tier: StorageTier;
  /** Live result of the Seal capability probe for this tier. */
  privateStorageAvailable: boolean;
  /** Upper bound from the Walrus system object (`max_epochs_ahead`), when known. */
  maxEpochs: number | null;
  /** Mainnet writes spend real SUI and WAL; the user must confirm each one explicitly. */
  mainnetConfirmed: boolean;
};

export type ValidationIssue = { field: "file" | "mode" | "epochs" | "confirmation"; message: string };

export function validateUpload(request: UploadRequest, context: UploadContext): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (request.size <= 0) {
    issues.push({ field: "file", message: "The file is empty." });
  } else if (request.size > MAX_UPLOAD_BYTES) {
    issues.push({ field: "file", message: `Files larger than ${MAX_UPLOAD_BYTES / 1024 / 1024} MiB are not supported yet.` });
  }
  const name = request.name.trim();
  if (!name) {
    issues.push({ field: "file", message: "The file needs a name." });
  } else if (name.length > MAX_FILENAME_LENGTH) {
    issues.push({ field: "file", message: `File names are limited to ${MAX_FILENAME_LENGTH} characters.` });
  }
  if (request.mode === "seal" && !context.privateStorageAvailable) {
    issues.push({
      field: "mode",
      message:
        context.tier === "mainnet"
          ? "Private encrypted storage is not available on Mainnet. Choose public storage or use the Testnet profile."
          : "Seal key servers could not be verified right now, so private storage is unavailable. Try again shortly.",
    });
  }
  if (!Number.isInteger(request.epochs) || request.epochs < MIN_EPOCHS) {
    issues.push({ field: "epochs", message: "Choose at least one storage epoch." });
  } else if (context.maxEpochs !== null && request.epochs > context.maxEpochs) {
    issues.push({ field: "epochs", message: `Walrus accepts at most ${context.maxEpochs} epochs ahead.` });
  }
  if (context.tier === "mainnet" && !context.mainnetConfirmed) {
    issues.push({
      field: "confirmation",
      message: "Confirm that this Mainnet upload is public and spends real SUI and WAL.",
    });
  }
  return issues;
}

/** Opaque label published as the RecipientFile name. Reveals nothing about the file. */
export function opaqueOnChainName(id: string): string {
  return `arcive-${id.replace(/-/g, "").slice(0, 20)}`;
}

/** Content type published on chain. Encrypted files never reveal their real type. */
export function onChainContentType(mode: EncryptionMode, mimeType: string): string {
  if (mode === "seal") return "application/octet-stream";
  return mimeType && /^[\w.+-]+\/[\w.+-]+$/.test(mimeType) ? mimeType : "application/octet-stream";
}
