import { getDecendrivePackageIdsForQuery } from "@/lib/sui/contract";
import { listOwnedObjectRows } from "@/lib/sui/queries";

export type DriveProfileRecord = {
  objectId: string;
  owner: string;
  stateBlobId: string;
  stateVersion: number;
  updatedAt: number;
};

function parseDriveProfile(
  content: Record<string, unknown>,
  objectId: string,
): DriveProfileRecord | null {
  const fields = content.fields as Record<string, unknown> | undefined;
  if (!fields) {
    return null;
  }
  return {
    objectId,
    owner: String(fields.owner ?? ""),
    stateBlobId: String(fields.state_blob_id ?? ""),
    stateVersion: Number(fields.state_version ?? 0),
    updatedAt: Number(fields.updated_at ?? 0),
  };
}

export function isDriveProfileType(typeName: string, packageId: string) {
  return typeName.includes(`${packageId}::decendrive::DriveProfile`);
}

export async function findDriveProfileForOwner(owner: string): Promise<DriveProfileRecord | null> {
  // Object types carry the package that first defined the struct, so try every known DecenDrive package.
  for (const packageId of getDecendrivePackageIdsForQuery()) {
    const owned = await listOwnedObjectRows(owner, { type: `${packageId}::decendrive::DriveProfile`, limit: 1 });
    for (const item of owned.data) {
      if (!item.data) {
        continue;
      }
      const parsed = parseDriveProfile(item.data.content, item.data.objectId);
      if (parsed) {
        return parsed;
      }
    }
  }

  return null;
}
