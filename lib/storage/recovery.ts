import { buildRecipientFileEventTypes, type RecipientFile } from "@arcadiasystems/morse-sdk";

import { queryEvents, type SuiEventRow } from "@/lib/sui/queries";

import { toHex } from "./digest";
import { StorageError } from "./errors";
import type { MorseStorageAdapter } from "./morse-adapter";
import type { ArciveFileRecord } from "./types";

/**
 * Rebuilds the file list from chain, for a new browser or a cleared index. The chain only knows opaque
 * labels, so recovered files carry placeholder names until they are downloaded (encrypted files restore
 * their real name from inside the ciphertext).
 */

const MAX_EVENT_PAGES = 20;
/** "Shared with me" scans this many recent RecipientAdded events network-wide. */
const SHARED_SCAN_PAGES = 10;
const OPAQUE_NAME = /^arcive-[0-9a-f]{20}$/;

function eventTypes(adapter: MorseStorageAdapter) {
  const morse = adapter.profile.morse;
  return buildRecipientFileEventTypes(morse.recipientFileEventOriginPackageId ?? morse.packageId);
}

async function collectEvents(filter: { sender?: string; type: string }, pages: number) {
  const rows: SuiEventRow[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < pages; page += 1) {
    const result = await queryEvents(filter, { cursor, order: "descending" });
    rows.push(...result.data);
    if (!result.hasNextPage || !result.nextCursor) break;
    cursor = result.nextCursor;
  }
  return rows;
}

async function readLiveFile(adapter: MorseStorageAdapter, id: string): Promise<RecipientFile | null> {
  try {
    return await adapter.getFile(id);
  } catch (error) {
    // Deleted files no longer exist on chain.
    if (error instanceof StorageError && error.code !== "network") return null;
    throw error;
  }
}

export function placeholderName(file: Pick<RecipientFile, "id">, encrypted: boolean) {
  const short = String(file.id).slice(2, 10);
  return encrypted ? `Encrypted file ${short}` : `Public file ${short}`;
}

async function toRecord(
  adapter: MorseStorageAdapter,
  file: RecipientFile,
  event: SuiEventRow | undefined,
): Promise<ArciveFileRecord> {
  const prefix = await adapter.getSealPrefix(file.id);
  const encrypted = prefix !== null;
  const storage = file.blobObjectId ? await adapter.readBlobStorage(file.blobObjectId).catch(() => null) : null;
  const expired = storage ? storage.endEpoch <= storage.currentEpoch : false;
  const opaqueId = OPAQUE_NAME.test(file.name) ? file.name.slice("arcive-".length) : String(file.id).slice(2, 22);
  return {
    id: `recovered-${opaqueId}`,
    network: adapter.profile.tier,
    provider: "morse",
    ownerSuiAddress: file.owner,
    ownerArcAddress: null,
    name: placeholderName(file, encrypted),
    nameIsPlaceholder: true,
    mimeType: encrypted ? "application/octet-stream" : file.contentType,
    size: Number(file.size),
    morseFileId: file.id,
    walrusBlobId: file.blobId,
    walrusBlobObjectId: file.blobObjectId ?? "",
    contentDigest: null,
    storedDigest: null,
    txDigest: event?.id.txDigest ?? null,
    uploadedAt: event?.timestampMs ?? Date.now(),
    epochs: storage ? storage.endEpoch - storage.startEpoch : 0,
    storageEndEpoch: storage?.endEpoch ?? null,
    storageExpiresAtMs: storage?.expiresAtMs ?? null,
    encryption: encrypted ? "seal" : "none",
    seal: prefix
      ? {
          prefixHex: toHex(prefix),
          nonceHex: null,
          packageId: adapter.profile.morse.originalPackageId ?? adapter.profile.morse.packageId,
        }
      : null,
    onChainName: file.name,
    folderId: null,
    recipients: file.members.filter((member) => member !== file.owner),
    trashedAt: null,
    availability: expired ? "expired" : "unknown",
    verifiedAt: null,
  };
}

/**
 * Every live ARCIVE RecipientFile this address owns on the current network: files it created, plus files
 * created by `earlierOwners` (earlier ARCIVE keys whose files were moved to this one).
 */
export async function recoverOwnedFiles(
  adapter: MorseStorageAdapter,
  owner: string,
  earlierOwners: readonly string[] = [],
): Promise<ArciveFileRecord[]> {
  const types = eventTypes(adapter);
  const created: SuiEventRow[] = [];
  for (const creator of [owner, ...earlierOwners]) {
    created.push(...(await collectEvents({ sender: creator, type: types.RecipientFileCreated }, MAX_EVENT_PAGES)));
  }
  const records: ArciveFileRecord[] = [];
  for (const event of created) {
    const id = String(event.parsedJson?.file ?? "");
    const name = String(event.parsedJson?.name ?? "");
    if (!id || !OPAQUE_NAME.test(name)) continue;
    const file = await readLiveFile(adapter, id);
    if (!file || file.owner !== owner) continue;
    records.push(await toRecord(adapter, file, event));
  }
  return records;
}

export type SharedFileEntry = {
  morseFileId: string;
  owner: string;
  encrypted: boolean;
  size: number;
  blobId: string;
  /** Real name and type, known only after a successful decryption in this browser. */
  name: string | null;
  mimeType: string | null;
  discoveredAt: number;
};

/** Checks on chain that `address` is a current member of the file, and describes it. */
export async function describeSharedFile(
  adapter: MorseStorageAdapter,
  morseFileId: string,
  address: string,
): Promise<SharedFileEntry | null> {
  const file = await readLiveFile(adapter, morseFileId);
  if (!file || file.owner === address || !file.members.includes(address as RecipientFile["owner"])) return null;
  const prefix = await adapter.getSealPrefix(file.id);
  return {
    morseFileId: file.id,
    owner: file.owner,
    encrypted: prefix !== null,
    size: Number(file.size),
    blobId: file.blobId,
    name: null,
    mimeType: null,
    discoveredAt: Date.now(),
  };
}

/**
 * Finds files recently shared with `address` by scanning recent RecipientAdded and RecipientFileCreated
 * events. Bounded, so older shares may need the share link; membership is re-checked on chain.
 */
export async function discoverSharedFiles(adapter: MorseStorageAdapter, address: string): Promise<SharedFileEntry[]> {
  const types = eventTypes(adapter);
  const [added, created] = await Promise.all([
    collectEvents({ type: types.RecipientAdded }, SHARED_SCAN_PAGES),
    collectEvents({ type: types.RecipientFileCreated }, SHARED_SCAN_PAGES),
  ]);
  const candidates = new Set<string>();
  for (const event of added) {
    if (event.parsedJson?.recipient === address) candidates.add(String(event.parsedJson.file));
  }
  for (const event of created) {
    const members = event.parsedJson?.members;
    if (Array.isArray(members) && members.includes(address) && event.parsedJson?.owner !== address) {
      candidates.add(String(event.parsedJson?.file));
    }
  }
  const entries: SharedFileEntry[] = [];
  for (const id of candidates) {
    const entry = await describeSharedFile(adapter, id, address);
    if (entry) entries.push(entry);
  }
  return entries;
}
