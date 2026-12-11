import type { NetworkTier } from "@/lib/config/networks";

/**
 * ARCIVE storage records.
 *
 * A file uploaded through ARCIVE is a Morse `RecipientFile` on Sui that points at a Walrus blob. The
 * on-chain record is public, so it only ever carries an opaque label; the original filename, MIME type
 * and folder live in the local file index (and, for encrypted files, inside the Seal ciphertext too).
 */

export type StorageTier = NetworkTier;

/** `seal`: Seal threshold encryption under the Morse recipient-file policy. `none`: public bytes. */
export type EncryptionMode = "seal" | "none";

/**
 * Where a record came from. `morse` is every ARCIVE upload. `decendrive-legacy` marks files written by
 * the old DecenDrive contract with the broken wallet-key scheme; they are never treated as private.
 */
export type StorageProvider = "morse" | "decendrive-legacy";

export type FileAvailability =
  | "available"
  | "expiring"
  | "expired"
  | "missing"
  | "unverified"
  | "unknown";

export type SealReference = {
  /** Seal identity prefix bound to the RecipientFile on chain (hex). Public. */
  prefixHex: string;
  /** Nonce used for this ciphertext (hex), when known. Also embedded in the ciphertext; public. */
  nonceHex: string | null;
  /** Morse original package ID that Seal binds into the ciphertext. */
  packageId: string;
};

export type ArciveFileRecord = {
  /** Internal opaque ID. Also used as the opaque on-chain label suffix. */
  id: string;
  network: StorageTier;
  provider: "morse";
  ownerSuiAddress: string;
  ownerArcAddress: string | null;
  /** Original filename. Local only; never written on chain in clear. */
  name: string;
  /**
   * True for files recovered from chain whose real name is not known yet. Encrypted files get their
   * real name back from inside the ciphertext on the next successful download.
   */
  nameIsPlaceholder?: boolean;
  mimeType: string;
  /** Plaintext size in bytes. */
  size: number;
  /** Morse RecipientFile object ID. */
  morseFileId: string;
  walrusBlobId: string;
  walrusBlobObjectId: string;
  /** SHA-256 (hex) of the plaintext file. Null when recovered from chain and not yet downloaded. */
  contentDigest: string | null;
  /**
   * SHA-256 (hex) of the exact bytes stored on Walrus (ciphertext for encrypted files). Null when
   * recovered from chain; downloads then verify against the Walrus blob ID instead.
   */
  storedDigest: string | null;
  /** Digest of the transaction that certified the blob and created the RecipientFile. */
  txDigest: string | null;
  uploadedAt: number;
  epochs: number;
  storageEndEpoch: number | null;
  storageExpiresAtMs: number | null;
  encryption: EncryptionMode;
  seal: SealReference | null;
  /** The opaque label published as the RecipientFile name. */
  onChainName: string;
  folderId: string | null;
  /** Last known recipients, excluding the owner. */
  recipients: string[];
  trashedAt: number | null;
  availability: FileAvailability;
  /** Unix ms of the last successful read-back verification. */
  verifiedAt: number | null;
};

export type ArciveFolder = {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: number;
};

export type UploadStage =
  | "preparing"
  | "encrypting"
  | "uploading"
  | "registering"
  | "confirming"
  | "verifying"
  | "complete";

export const UPLOAD_STAGE_ORDER: readonly UploadStage[] = [
  "preparing",
  "encrypting",
  "uploading",
  "registering",
  "confirming",
  "verifying",
  "complete",
];

export const UPLOAD_STAGE_LABEL: Record<UploadStage, string> = {
  preparing: "Preparing file",
  encrypting: "Encrypting with Seal",
  uploading: "Uploading to Walrus",
  registering: "Registering through Morse",
  confirming: "Waiting for network confirmation",
  verifying: "Verifying stored content",
  complete: "Upload complete",
};

export type UploadStageEvent = {
  stage: UploadStage;
  /** Set while the user's wallet must approve something; tells the UI which prompt is pending. */
  awaitingWallet?: { step: number; of: number; action: string };
};

export type UploadOutcome = {
  record: ArciveFileRecord;
  /** False when the read-back did not complete in time; the upload itself succeeded. */
  verified: boolean;
};
