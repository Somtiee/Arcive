import { describe, expect, it } from "vitest";

import {
  addFolder,
  deleteFolder,
  fileIndexKey,
  mergeRecovered,
  parseFileIndex,
  patchFile,
  removeFile,
  upsertFile,
  type FileIndexState,
} from "@/lib/storage/file-index";
import type { ArciveFileRecord } from "@/lib/storage/types";

const OWNER = "0x" + "11".repeat(32);

function record(patch: Partial<ArciveFileRecord> = {}): ArciveFileRecord {
  return {
    id: "a",
    network: "testnet",
    provider: "morse",
    ownerSuiAddress: OWNER,
    ownerArcAddress: null,
    name: "secret-plan.docx",
    mimeType: "application/msword",
    size: 10,
    morseFileId: "0xfile",
    walrusBlobId: "blob",
    walrusBlobObjectId: "0xblob",
    contentDigest: "c",
    storedDigest: "s",
    txDigest: "tx",
    uploadedAt: 1,
    epochs: 5,
    storageEndEpoch: 10,
    storageExpiresAtMs: 2,
    encryption: "seal",
    seal: { prefixHex: "aa", nonceHex: "bb", packageId: "0xpkg" },
    onChainName: "arcive-0123456789abcdef0123",
    folderId: null,
    recipients: [],
    trashedAt: null,
    availability: "available",
    verifiedAt: 1,
    ...patch,
  };
}

const empty = (): FileIndexState => parseFileIndex(null, "testnet", OWNER);

describe("file index", () => {
  it("keeps Testnet and Mainnet indexes under separate keys", () => {
    expect(fileIndexKey("testnet", OWNER)).not.toBe(fileIndexKey("mainnet", OWNER));
  });

  it("refuses an index from another network or owner", () => {
    const stored = JSON.stringify({ ...empty(), files: [record()] });
    expect(parseFileIndex(stored, "testnet", OWNER).files).toHaveLength(1);
    expect(parseFileIndex(stored, "mainnet", OWNER).files).toHaveLength(0);
    expect(parseFileIndex(stored, "testnet", "0x" + "22".repeat(32)).files).toHaveLength(0);
  });

  it("drops records from the other network or the legacy provider", () => {
    const stored = JSON.stringify({
      ...empty(),
      files: [record(), record({ id: "b", morseFileId: "0x2", network: "mainnet" }), { ...record({ id: "c" }), provider: "decendrive-legacy" }],
    });
    expect(parseFileIndex(stored, "testnet", OWNER).files.map((file) => file.id)).toEqual(["a"]);
  });

  it("survives corrupt storage", () => {
    expect(parseFileIndex("{not json", "testnet", OWNER).files).toEqual([]);
  });

  it("upserts by Morse file ID, patches and removes", () => {
    let state = upsertFile(empty(), record());
    state = upsertFile(state, record({ name: "renamed" }));
    expect(state.files).toHaveLength(1);
    state = patchFile(state, "a", { trashedAt: 5, id: "ignored" });
    expect(state.files[0]).toMatchObject({ id: "a", trashedAt: 5 });
    expect(removeFile(state, "a").files).toEqual([]);
  });

  it("keeps private names when merging records recovered from chain", () => {
    const local = upsertFile(empty(), record({ recipients: [] }));
    const recovered = record({ id: "recovered-x", name: "Encrypted file 0xfile", nameIsPlaceholder: true, recipients: ["0xr"] });
    const merged = mergeRecovered(local, [recovered, record({ id: "recovered-y", morseFileId: "0xnew", nameIsPlaceholder: true })]);
    expect(merged.files).toHaveLength(2);
    expect(merged.files.find((file) => file.morseFileId === "0xfile")).toMatchObject({ name: "secret-plan.docx", recipients: ["0xr"] });
  });

  it("deleting a folder deletes sub-folders and moves files up", () => {
    let state = addFolder(empty(), "Work", null);
    const work = state.folders[0]!;
    state = addFolder(state, "Q3", work.id);
    const q3 = state.folders[1]!;
    state = upsertFile(state, record({ folderId: q3.id }));
    state = deleteFolder(state, work.id);
    expect(state.folders).toEqual([]);
    expect(state.files[0]!.folderId).toBeNull();
  });
});
