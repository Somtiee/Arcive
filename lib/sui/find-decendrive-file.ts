import { toWalrusBlobId } from "@/lib/sui/blob-id";
import { getDecendrivePackageIdsForQuery, type AccessEntry } from "@/lib/sui/contract";
import { listOwnedObjectRows, type SuiObjectRow } from "@/lib/sui/queries";

export type DecenDriveFileRef = {
  objectId: string;
  blobId: string;
  accessList: AccessEntry[];
};

function parseAccessList(raw: unknown): AccessEntry[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .map((entry) => {
      const value = entry as Record<string, unknown>;
      const fields = (value.fields ?? value) as Record<string, unknown>;
      const address = String(fields.address ?? "");
      const expiresAt = Number(fields.expires_at ?? 0);
      const revoked = Boolean(fields.revoked ?? false);
      if (!address) {
        return null;
      }
      return {
        address,
        expiresAt: Number.isFinite(expiresAt) ? expiresAt : 0,
        revoked,
      };
    })
    .filter((entry): entry is AccessEntry => entry !== null);
}

/** Finds an owned Move `File` object (not Walrus blob) for a Walrus blob id. */
export async function findDecenDriveFileForBlob(
  owner: string,
  blobId: string,
): Promise<DecenDriveFileRef | null> {
  const normalizedBlob = toWalrusBlobId(blobId);
  // Object types carry the package that first defined the struct, so try every known DecenDrive package.
  for (const packageId of getDecendrivePackageIdsForQuery()) {
    const type = `${packageId}::decendrive::File`;
    let cursor: string | null = null;
    for (let page = 0; page < 12; page++) {
      const owned = await listOwnedObjectRows(owner, { type, cursor });
      for (const item of owned.data) {
        const match = matchFileObject(item, normalizedBlob);
        if (match) {
          return match;
        }
      }
      if (!owned.hasNextPage || !owned.nextCursor) {
        break;
      }
      cursor = owned.nextCursor;
    }
  }

  return null;
}

function matchFileObject(item: SuiObjectRow, normalizedBlob: string): DecenDriveFileRef | null {
  if (!item.data) {
    return null;
  }
  const { objectId } = item.data;
  const fields = item.data.content.fields;
  const rawBlob = String(fields.blob_id ?? fields.blobId ?? "");
  if (!rawBlob || toWalrusBlobId(rawBlob) !== normalizedBlob) {
    return null;
  }
  return {
    objectId,
    blobId: normalizedBlob,
    accessList: parseAccessList(fields.access_list),
  };
}

export function recipientHasActiveFileAccess(
  accessList: AccessEntry[],
  recipient: string,
): boolean {
  const target = recipient.toLowerCase();
  return accessList.some(
    (entry) => entry.address.toLowerCase() === target && !entry.revoked,
  );
}
