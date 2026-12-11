import { getDecendrivePackageIdsForQuery } from "@/lib/sui/contract";
import {
  getObjectRows,
  listOwnedObjectRows,
  queryEvents,
  type SuiObjectRow,
} from "@/lib/sui/queries";
import {
  coerceSuiAddress,
  isAnyShareInvitationType,
  packageIdFromStructType,
  parseShareInvitation,
  type ShareInvitationRecord,
} from "@/lib/sui/share-invitations";

/** Cap wallet scan — recipient wallets often hold hundreds of unrelated objects. */
const MAX_OWNED_SCAN_PAGES = 8;
const MAX_STRUCT_TYPE_PAGES = 12;
/** ShareSentEvent rows scanned per package (two pages of 50). */
const SHARE_EVENT_PAGES = 2;

function parseInvitationRow(
  row: SuiObjectRow,
  owner: string,
): { invite: ShareInvitationRecord; packageId: string | null } | null {
  const objectId = row.data?.objectId;
  const content = row.data?.content;
  if (!objectId || !content) {
    return null;
  }
  const typeName = row.data?.type ?? content.type;
  if (!isAnyShareInvitationType(typeName)) {
    return null;
  }
  const parsed = parseShareInvitation(content, objectId);
  if (!parsed) {
    return null;
  }
  return {
    invite: {
      ...parsed,
      recipient: parsed.recipient || owner,
    },
    packageId: packageIdFromStructType(typeName),
  };
}

/** Direct struct-type query — finds ShareInvitation objects without scanning unrelated wallet clutter. */
async function loadOwnedInvitationsByStructType(
  owner: string,
  packageIds: string[],
): Promise<ShareInvitationRecord[]> {
  const invitations: ShareInvitationRecord[] = [];
  const seen = new Set<string>();

  for (const packageId of packageIds) {
    const type = `${packageId}::decendrive::ShareInvitation`;
    let cursor: string | null = null;
    try {
      for (let page = 0; page < MAX_STRUCT_TYPE_PAGES; page += 1) {
        const batch = await listOwnedObjectRows(owner, { type, cursor });
        for (const row of batch.data) {
          const parsed = parseInvitationRow(row, owner);
          if (!parsed || seen.has(parsed.invite.objectId)) {
            continue;
          }
          seen.add(parsed.invite.objectId);
          invitations.push(parsed.invite);
        }
        if (!batch.hasNextPage || !batch.nextCursor) {
          break;
        }
        cursor = batch.nextCursor;
      }
    } catch {
      // Try the next package ID; the caller falls back to a wallet scan.
    }
  }

  return invitations;
}

/** Limited wallet scan — matches ShareInvitation from any DecenDrive package publish. */
async function loadOwnedInvitations(owner: string): Promise<{
  invitations: ShareInvitationRecord[];
  packageIds: string[];
}> {
  const invitations: ShareInvitationRecord[] = [];
  const packageIds = new Set<string>();
  const seen = new Set<string>();
  let cursor: string | null = null;

  try {
    for (let page = 0; page < MAX_OWNED_SCAN_PAGES; page += 1) {
      const batch = await listOwnedObjectRows(owner, { cursor });
      for (const row of batch.data) {
        const parsed = parseInvitationRow(row, owner);
        if (!parsed || seen.has(parsed.invite.objectId)) {
          continue;
        }
        seen.add(parsed.invite.objectId);
        invitations.push(parsed.invite);
        if (parsed.packageId) {
          packageIds.add(parsed.packageId);
        }
      }
      if (!batch.hasNextPage || !batch.nextCursor) {
        break;
      }
      cursor = batch.nextCursor;
    }
  } catch {
    // Return what was found before the failure.
  }

  return { invitations, packageIds: [...packageIds] };
}

async function loadInvitationsByObjectIds(
  invitationIds: string[],
  recipient: string,
  options?: { trustRecipient?: boolean },
): Promise<ShareInvitationRecord[]> {
  const { isValidSuiAddress } = await import("@mysten/sui/utils");
  const unique = [...new Set(invitationIds)].filter((id) => isValidSuiAddress(id));
  if (unique.length === 0) {
    return [];
  }

  const recipientLower = recipient.toLowerCase();
  const trustRecipient = options?.trustRecipient ?? false;
  const invitations: ShareInvitationRecord[] = [];

  let rows: SuiObjectRow[];
  try {
    rows = await getObjectRows(unique);
  } catch {
    return [];
  }

  for (const entry of rows) {
    const objectId = entry.data?.objectId;
    const content = entry.data?.content;
    if (!objectId || !content) {
      continue;
    }
    const parsed = parseShareInvitation(content, objectId);
    if (!parsed) {
      continue;
    }
    const inviteRecipient = parsed.recipient || recipient;
    if (!trustRecipient && inviteRecipient.toLowerCase() !== recipientLower) {
      continue;
    }
    invitations.push({ ...parsed, recipient: inviteRecipient });
  }
  return invitations;
}

async function queryShareSentEvents(packageId: string): Promise<Array<Record<string, unknown>>> {
  const rows: Array<Record<string, unknown>> = [];
  let cursor: string | null = null;
  for (let page = 0; page < SHARE_EVENT_PAGES; page += 1) {
    const result = await queryEvents(
      { type: `${packageId}::decendrive::ShareSentEvent` },
      { cursor, order: "descending" },
    );
    for (const event of result.data) {
      if (event.parsedJson) {
        rows.push(event.parsedJson);
      }
    }
    if (!result.hasNextPage || !result.nextCursor) {
      break;
    }
    cursor = result.nextCursor;
  }
  return rows;
}

async function loadInvitationsFromShareSentEvents(
  recipient: string,
  packageIds: string[],
): Promise<ShareInvitationRecord[]> {
  const invitationIds: string[] = [];
  const recipientLower = recipient.toLowerCase();

  for (const packageId of packageIds) {
    try {
      const events = await queryShareSentEvents(packageId);
      for (const parsed of events) {
        const eventRecipient = coerceSuiAddress(parsed.recipient);
        if (eventRecipient.toLowerCase() !== recipientLower) {
          continue;
        }
        const invitationId = String(parsed.invitation_id ?? "");
        if (invitationId) {
          invitationIds.push(invitationId);
        }
      }
    } catch {
      // Try next package ID.
    }
  }

  return loadInvitationsByObjectIds(invitationIds, recipient, { trustRecipient: true });
}

/**
 * Invitations for a recipient.
 * Fast path: ShareSentEvent index (GraphQL) + object fetch (gRPC).
 * Fallback: limited paginated wallet scan.
 */
export async function fetchShareInvitationsForRecipient(
  recipient: string,
  packageIds: string[],
): Promise<ShareInvitationRecord[]> {
  const configuredIds = packageIds.length > 0 ? packageIds : getDecendrivePackageIdsForQuery();
  const seen = new Set<string>();
  const all: ShareInvitationRecord[] = [];

  const pushUnique = (invite: ShareInvitationRecord) => {
    if (seen.has(invite.objectId)) {
      return;
    }
    seen.add(invite.objectId);
    all.push(invite);
  };

  // 1. Newest shares via on-chain events (fast path right after sender shares).
  const fromEvents = await loadInvitationsFromShareSentEvents(recipient, configuredIds);
  for (const invite of fromEvents) {
    pushUnique(invite);
  }

  // 2. Direct StructType wallet query (does not miss invites buried in a busy wallet).
  const byStructType = await loadOwnedInvitationsByStructType(recipient, configuredIds);
  for (const invite of byStructType) {
    pushUnique(invite);
  }

  // 3. Limited fallback scan, which also discovers package IDs not in the config.
  if (all.length === 0) {
    const owned = await loadOwnedInvitations(recipient);
    const eventPackageIds = [...new Set([...configuredIds, ...owned.packageIds])];
    const fallbackEvents = await loadInvitationsFromShareSentEvents(recipient, eventPackageIds);
    for (const invite of fallbackEvents) {
      pushUnique(invite);
    }
    for (const invite of owned.invitations) {
      pushUnique(invite);
    }
  }

  return all;
}
