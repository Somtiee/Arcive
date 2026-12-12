import { NextRequest, NextResponse } from "next/server";
import { isValidSuiAddress } from "@mysten/sui/utils";

import { getNetworkConfig } from "@/lib/config/networks";
import { withRequestNetwork } from "@/lib/config/request-network";
import { toWalrusBlobId } from "@/lib/sui/blob-id";
import { parseVecMapMetadata } from "@/lib/sui/parse-metadata";
import { getDynamicFieldObjectRows, listAllOwnedObjectRows } from "@/lib/sui/queries";
import { fetchWalrusEpochInfo, parseWalrusBlobStorage } from "@/lib/sui/walrus-storage";

/**
 * Read-only listing of files written by the old DecenDrive contract, so owners can see what was exposed
 * and decide what to re-upload or delete. The legacy encryption key was published on chain
 * (docs/SECURITY-FINDINGS.md), so these files are treated as public. ARCIVE no longer decrypts them and
 * this route never returns key material: only whether a legacy key value was recorded.
 */

export const dynamic = "force-dynamic";

export type LegacyFile = {
  /** Walrus Blob object ID when the owner still holds it; otherwise the DecenDrive File object ID. */
  objectId: string;
  blobObjectId: string | null;
  blobId: string;
  name: string;
  size: number;
  mimeType: string | null;
  uploadedAt: number | null;
  /** True when a DecenDrive key value was published for this file: anyone can decrypt it. */
  legacyKeyPublished: boolean;
  deletable: boolean;
  storageEndEpoch: number | null;
  storageExpired: boolean | null;
};

const DECENDRIVE_ATTRIBUTES = ["encryptionKeyHash", "filename", "purpose"];

function isLegacyFileType(type: string, packages: readonly string[]) {
  return type.includes("::decendrive::File") && packages.some((pkg) => type.startsWith(pkg));
}

async function blobAttributes(objectId: string) {
  try {
    const [field] = await getDynamicFieldObjectRows(objectId, "::metadata::Metadata");
    const value = field?.data?.content.fields.value as Record<string, unknown> | undefined;
    return parseVecMapMetadata(value?.metadata);
  } catch {
    return {};
  }
}

async function handle(request: NextRequest) {
  const owner = request.nextUrl.searchParams.get("owner")?.trim() ?? "";
  const config = getNetworkConfig();
  const packages = [...config.contract.legacyPackageIds, config.contract.packageId].filter(Boolean);
  if (packages.length === 0) {
    return NextResponse.json({ supported: false, files: [] });
  }
  if (!isValidSuiAddress(owner)) {
    return NextResponse.json({ error: "A valid Sui address is required." }, { status: 400 });
  }

  try {
    const rows = await listAllOwnedObjectRows(owner, { maxPages: 25 });
    const files = new Map<string, LegacyFile>();

    for (const row of rows) {
      const objectId = row.data?.objectId;
      const content = row.data?.content;
      const fields = content?.fields as Record<string, unknown> | undefined;
      if (!objectId || !content || !fields) continue;
      const type = String(content.type ?? "");
      const rawBlobId = String(fields["blob_id"] ?? fields["blobId"] ?? "");
      if (!rawBlobId) continue;
      const blobId = toWalrusBlobId(rawBlobId);

      if (type.endsWith("::blob::Blob")) {
        const attributes = await blobAttributes(objectId);
        if (!DECENDRIVE_ATTRIBUTES.some((key) => key in attributes)) continue; // not a DecenDrive upload
        if (attributes["purpose"]) continue; // DecenDrive system blobs (drive manifest)
        const storage = parseWalrusBlobStorage(fields);
        const existing = files.get(blobId);
        files.set(blobId, {
          objectId,
          blobObjectId: objectId,
          blobId,
          name: attributes["filename"] || existing?.name || `Legacy file ${blobId.slice(0, 8)}`,
          size: Number(attributes["size"] ?? fields["size"] ?? existing?.size ?? 0),
          mimeType: attributes["mimeType"] || existing?.mimeType || null,
          uploadedAt: Number(attributes["uploadedAt"]) || existing?.uploadedAt || null,
          legacyKeyPublished: Boolean(attributes["encryptionKeyHash"]) || Boolean(existing?.legacyKeyPublished),
          deletable: Boolean(fields["deletable"]),
          storageEndEpoch: storage?.endEpoch ?? null,
          storageExpired: null,
        });
      } else if (isLegacyFileType(type, packages)) {
        const existing = files.get(blobId);
        const metadata = parseVecMapMetadata(fields["metadata"]);
        const keyValue = String(fields["encryption_key_hash"] ?? "");
        files.set(blobId, {
          objectId: existing?.objectId ?? objectId,
          blobObjectId: existing?.blobObjectId ?? null,
          blobId,
          name: existing?.name ?? (metadata["display_name"] || String(fields["name"] ?? `Legacy file ${blobId.slice(0, 8)}`)),
          size: existing?.size || Number(fields["size"] ?? 0),
          mimeType: existing?.mimeType ?? null,
          uploadedAt: existing?.uploadedAt ?? (Number(fields["uploaded_at"]) || null),
          legacyKeyPublished: Boolean(existing?.legacyKeyPublished) || keyValue.length > 0,
          deletable: existing?.deletable ?? false,
          storageEndEpoch: existing?.storageEndEpoch ?? null,
          storageExpired: null,
        });
      }
    }

    const list = [...files.values()];
    try {
      const epoch = await fetchWalrusEpochInfo();
      for (const file of list) {
        if (file.storageEndEpoch !== null) file.storageExpired = file.storageEndEpoch <= epoch.currentEpoch;
      }
    } catch {
      // Expiry is informational here.
    }
    list.sort((a, b) => (b.uploadedAt ?? 0) - (a.uploadedAt ?? 0));
    return NextResponse.json({ supported: true, files: list }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Sui is not responding right now." }, { status: 503 });
  }
}

/** Runs on the network the requesting user chose (see lib/config/request-network.ts). */
export function GET(request: NextRequest) {
  return withRequestNetwork(request, () => handle(request));
}
