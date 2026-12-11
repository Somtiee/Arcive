"use client";

import { useSyncExternalStore } from "react";

import type { NetworkTier } from "@/lib/config/networks";

import type { ArciveFileRecord, ArciveFolder, FileAvailability } from "./types";

/**
 * The ARCIVE file index: one per network and owner Sui address, kept in this browser's localStorage.
 *
 * It holds what the chain must not: real filenames, MIME types and folders. It holds no keys or
 * secrets (Seal prefixes and nonces are public on chain). Losing it loses only names and folders: the
 * files themselves are recovered from chain (see recovery.ts), and encrypted files' real names come
 * back from inside their encrypted envelope on the next download.
 *
 * No external database is used. Testnet and Mainnet indexes are separate keys and never mix.
 */

export const FILE_INDEX_VERSION = 1;

export type FileIndexState = {
  version: number;
  network: NetworkTier;
  owner: string;
  files: ArciveFileRecord[];
  folders: ArciveFolder[];
};

export function fileIndexKey(network: NetworkTier, owner: string) {
  return `arcive:index:v${FILE_INDEX_VERSION}:${network}:${owner.toLowerCase()}`;
}

function emptyIndex(network: NetworkTier, owner: string): FileIndexState {
  return { version: FILE_INDEX_VERSION, network, owner: owner.toLowerCase(), files: [], folders: [] };
}

/** Parses stored JSON, dropping anything from another network or owner, or not shaped like a record. */
export function parseFileIndex(raw: string | null, network: NetworkTier, owner: string): FileIndexState {
  const empty = emptyIndex(network, owner);
  if (!raw) return empty;
  try {
    const parsed = JSON.parse(raw) as Partial<FileIndexState>;
    if (parsed.version !== FILE_INDEX_VERSION || parsed.network !== network) return empty;
    if (parsed.owner?.toLowerCase() !== owner.toLowerCase()) return empty;
    const files = (Array.isArray(parsed.files) ? parsed.files : []).filter(
      (file): file is ArciveFileRecord =>
        Boolean(file) &&
        typeof file.id === "string" &&
        typeof file.morseFileId === "string" &&
        file.network === network &&
        file.provider === "morse" &&
        (file.encryption === "seal" || file.encryption === "none"),
    );
    const folders = (Array.isArray(parsed.folders) ? parsed.folders : []).filter(
      (folder): folder is ArciveFolder => Boolean(folder) && typeof folder.id === "string" && typeof folder.name === "string",
    );
    return { ...empty, files, folders };
  } catch {
    return empty;
  }
}

type Listener = () => void;
const listeners = new Map<string, Set<Listener>>();
const snapshots = new Map<string, FileIndexState>();

function storage(): Storage | null {
  return typeof window === "undefined" ? null : window.localStorage;
}

export function readFileIndex(network: NetworkTier, owner: string): FileIndexState {
  const key = fileIndexKey(network, owner);
  const cached = snapshots.get(key);
  if (cached) return cached;
  const state = parseFileIndex(storage()?.getItem(key) ?? null, network, owner);
  snapshots.set(key, state);
  return state;
}

function writeFileIndex(state: FileIndexState) {
  const key = fileIndexKey(state.network, state.owner);
  snapshots.set(key, state);
  try {
    storage()?.setItem(key, JSON.stringify(state));
  } catch {
    // Quota or private mode: the in-memory copy still serves this session.
  }
  listeners.get(key)?.forEach((listener) => listener());
}

export function updateFileIndex(
  network: NetworkTier,
  owner: string,
  update: (state: FileIndexState) => FileIndexState,
) {
  writeFileIndex(update(readFileIndex(network, owner)));
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (!event.key?.startsWith("arcive:index:")) return;
    snapshots.delete(event.key);
    listeners.get(event.key)?.forEach((listener) => listener());
  });
}

const EMPTY: FileIndexState = { version: FILE_INDEX_VERSION, network: "testnet", owner: "", files: [], folders: [] };

export function useFileIndex(network: NetworkTier, owner: string | null): FileIndexState {
  return useSyncExternalStore(
    (listener) => {
      if (!owner) return () => undefined;
      const key = fileIndexKey(network, owner);
      const set = listeners.get(key) ?? new Set();
      set.add(listener);
      listeners.set(key, set);
      return () => set.delete(listener);
    },
    () => (owner ? readFileIndex(network, owner) : EMPTY),
    () => EMPTY,
  );
}

// Pure operations, unit-tested without a browser.

export function upsertFile(state: FileIndexState, record: ArciveFileRecord): FileIndexState {
  const others = state.files.filter((file) => file.morseFileId !== record.morseFileId);
  return { ...state, files: [record, ...others] };
}

export function patchFile(state: FileIndexState, id: string, patch: Partial<ArciveFileRecord>): FileIndexState {
  return { ...state, files: state.files.map((file) => (file.id === id ? { ...file, ...patch, id: file.id } : file)) };
}

export function removeFile(state: FileIndexState, id: string): FileIndexState {
  return { ...state, files: state.files.filter((file) => file.id !== id) };
}

export function setAvailability(state: FileIndexState, id: string, availability: FileAvailability): FileIndexState {
  return patchFile(state, id, { availability });
}

export function addFolder(state: FileIndexState, name: string, parentId: string | null): FileIndexState {
  const trimmed = name.trim();
  if (!trimmed) return state;
  const folder: ArciveFolder = { id: crypto.randomUUID(), name: trimmed.slice(0, 120), parentId, createdAt: Date.now() };
  return { ...state, folders: [...state.folders, folder] };
}

export function renameFolder(state: FileIndexState, id: string, name: string): FileIndexState {
  const trimmed = name.trim();
  if (!trimmed) return state;
  return { ...state, folders: state.folders.map((folder) => (folder.id === id ? { ...folder, name: trimmed.slice(0, 120) } : folder)) };
}

/** Deletes a folder and its sub-folders; their files move to the deleted folder's parent. */
export function deleteFolder(state: FileIndexState, id: string): FileIndexState {
  const target = state.folders.find((folder) => folder.id === id);
  if (!target) return state;
  const doomed = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const folder of state.folders) {
      if (folder.parentId && doomed.has(folder.parentId) && !doomed.has(folder.id)) {
        doomed.add(folder.id);
        grew = true;
      }
    }
  }
  return {
    ...state,
    folders: state.folders.filter((folder) => !doomed.has(folder.id)),
    files: state.files.map((file) => (file.folderId && doomed.has(file.folderId) ? { ...file, folderId: target.parentId } : file)),
  };
}

/**
 * Merges files recovered from chain. Existing local records win for private fields (name, folder);
 * chain data wins for what the chain is authoritative on (blob, recipients).
 */
export function mergeRecovered(state: FileIndexState, recovered: ArciveFileRecord[]): FileIndexState {
  const byMorseId = new Map(state.files.map((file) => [file.morseFileId, file]));
  const files = [...state.files];
  for (const record of recovered) {
    const existing = byMorseId.get(record.morseFileId);
    if (!existing) {
      files.push(record);
      continue;
    }
    const index = files.indexOf(existing);
    files[index] = {
      ...existing,
      walrusBlobId: record.walrusBlobId,
      walrusBlobObjectId: record.walrusBlobObjectId,
      recipients: record.recipients,
      storageEndEpoch: record.storageEndEpoch ?? existing.storageEndEpoch,
      storageExpiresAtMs: record.storageExpiresAtMs ?? existing.storageExpiresAtMs,
    };
  }
  return { ...state, files };
}
