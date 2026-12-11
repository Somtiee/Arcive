import { NextRequest, NextResponse } from "next/server";

import { findDecenDriveFileForBlob } from "@/lib/sui/find-decendrive-file";
import { getObjectRow } from "@/lib/sui/queries";

export async function GET(request: NextRequest) {
  const owner = request.nextUrl.searchParams.get("owner")?.trim();
  const blobId = request.nextUrl.searchParams.get("blobId")?.trim();

  if (!owner || !blobId) {
    return NextResponse.json({ error: "owner and blobId are required." }, { status: 400 });
  }

  try {
    const match = await findDecenDriveFileForBlob(owner, blobId);
    if (!match?.objectId) {
      return NextResponse.json({
        fileObjectId: null,
        error: "No sender-owned File object found for this blob.",
      });
    }

    const object = await getObjectRow(match.objectId);
    const ownerField = object.data?.owner;
    const objectOwner =
      ownerField && typeof ownerField === "object" && "AddressOwner" in ownerField
        ? String((ownerField as { AddressOwner: string }).AddressOwner)
        : null;

    return NextResponse.json({
      fileObjectId: match.objectId,
      objectOwner,
      ownerMatches: objectOwner?.toLowerCase() === owner.toLowerCase(),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Lookup failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
