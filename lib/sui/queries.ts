import { getSuiClient, getSuiGraphQLClient } from "@/lib/sui/client";

/**
 * Sui read access for ARCIVE: objects over gRPC, events and transaction history over GraphQL.
 *
 * Object rows keep the `{ data: { objectId, type, content: { dataType, type, fields } } }` shape the
 * DecenDrive parsers were written against, so parsing code did not have to change with the transport.
 * One difference remains: gRPC returns nested Move structs flat (`{ key, value }`), where JSON-RPC
 * wrapped each one in `{ fields: { ... } }`. Parsers accept both forms.
 *
 * Every call retries transient failures (rate limits, timeouts, 5xx) with exponential backoff, since
 * the public Sui endpoints are rate-limited.
 */

export type MoveObjectContent = {
  dataType: "moveObject";
  type: string;
  fields: Record<string, unknown>;
};

export type SuiObjectRow = {
  data: {
    objectId: string;
    type: string;
    owner: unknown;
    content: MoveObjectContent;
  } | null;
};

export type SuiObjectPage = {
  data: SuiObjectRow[];
  hasNextPage: boolean;
  nextCursor: string | null;
};

export type SuiEventRow = {
  type: string;
  id: { txDigest?: string };
  sender?: string;
  timestampMs?: number;
  parsedJson?: Record<string, unknown>;
};

export type SuiEventPage = {
  data: SuiEventRow[];
  hasNextPage: boolean;
  nextCursor: string | null;
};

export type SuiTransactionEventsRow = {
  digest: string;
  events: Array<{ type: string; parsedJson?: Record<string, unknown> }>;
};

export type SuiTransactionEventsPage = {
  data: SuiTransactionEventsRow[];
  hasNextPage: boolean;
  nextCursor: string | null;
};

/** gRPC and GraphQL both cap a page at 50 items. */
export const MAX_PAGE_SIZE = 50;

const MAX_ATTEMPTS = 4;
const BASE_DELAY_MS = 400;
const MAX_DELAY_MS = 6000;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTransient(error: unknown) {
  const text = `${(error as { code?: unknown })?.code ?? ""} ${error instanceof Error ? error.message : String(error)}`.toLowerCase();
  return (
    text.includes("unavailable") ||
    text.includes("resource_exhausted") ||
    text.includes("deadline") ||
    text.includes("429") ||
    text.includes("rate") ||
    text.includes("timeout") ||
    text.includes("timed out") ||
    text.includes("fetch failed") ||
    text.includes("failed to fetch") ||
    text.includes("network") ||
    text.includes("502") ||
    text.includes("503") ||
    text.includes("504")
  );
}

export class SuiNetworkBusyError extends Error {
  constructor(cause: unknown) {
    super("The Sui network is busy right now. Your files are still on-chain. Please wait a few seconds and try again.");
    this.name = "SuiNetworkBusyError";
    this.cause = cause;
  }
}

async function withRetry<T>(operation: () => Promise<T>): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (!isTransient(error) || attempt === MAX_ATTEMPTS - 1) {
        break;
      }
      const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt) + Math.floor(Math.random() * 250);
      await sleep(delay);
    }
  }
  throw isTransient(lastError) ? new SuiNetworkBusyError(lastError) : lastError;
}

type CoreObject = {
  objectId: string;
  type: string;
  owner: unknown;
  json?: Record<string, unknown> | null;
};

function toRow(object: CoreObject | Error | null | undefined): SuiObjectRow {
  if (!object || object instanceof Error) {
    return { data: null };
  }
  return {
    data: {
      objectId: object.objectId,
      type: object.type,
      owner: object.owner,
      content: { dataType: "moveObject", type: object.type, fields: object.json ?? {} },
    },
  };
}

/** Fetches objects by ID, in input order. Missing or deleted objects come back as `{ data: null }`. */
export async function getObjectRows(objectIds: string[]): Promise<SuiObjectRow[]> {
  const rows: SuiObjectRow[] = [];
  for (let offset = 0; offset < objectIds.length; offset += MAX_PAGE_SIZE) {
    const chunk = objectIds.slice(offset, offset + MAX_PAGE_SIZE);
    const response = await withRetry(() =>
      getSuiClient().core.getObjects({ objectIds: chunk, include: { json: true } }),
    );
    rows.push(...response.objects.map((object) => toRow(object as CoreObject | Error)));
  }
  return rows;
}

export async function getObjectRow(objectId: string): Promise<SuiObjectRow> {
  const [row] = await getObjectRows([objectId]);
  return row ?? { data: null };
}

/** One page of objects owned by an address, optionally filtered by exact Move struct type. */
export async function listOwnedObjectRows(
  owner: string,
  options: { type?: string; cursor?: string | null; limit?: number } = {},
): Promise<SuiObjectPage> {
  const response = await withRetry(() =>
    getSuiClient().core.listOwnedObjects({
      owner,
      type: options.type,
      cursor: options.cursor ?? null,
      limit: Math.min(options.limit ?? MAX_PAGE_SIZE, MAX_PAGE_SIZE),
      include: { json: true },
    }),
  );
  return {
    data: response.objects.map((object) => toRow(object as CoreObject)),
    hasNextPage: response.hasNextPage,
    nextCursor: response.cursor ?? null,
  };
}

/** Walks owned-object pages up to `maxPages`. */
export async function listAllOwnedObjectRows(
  owner: string,
  options: { type?: string; maxPages?: number } = {},
): Promise<SuiObjectRow[]> {
  const rows: SuiObjectRow[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < (options.maxPages ?? 25); page += 1) {
    const batch: SuiObjectPage = await listOwnedObjectRows(owner, { type: options.type, cursor });
    rows.push(...batch.data);
    if (!batch.hasNextPage || !batch.nextCursor) {
      break;
    }
    cursor = batch.nextCursor;
  }
  return rows;
}

/** Dynamic-field objects of a parent whose value type contains `valueTypeIncludes`. */
export async function getDynamicFieldObjectRows(
  parentId: string,
  valueTypeIncludes: string,
): Promise<SuiObjectRow[]> {
  const response = await withRetry(() =>
    getSuiClient().core.listDynamicFields({ parentId, limit: MAX_PAGE_SIZE }),
  );
  const needle = valueTypeIncludes.toLowerCase();
  const fieldIds = response.dynamicFields
    .filter((field) => String(field.valueType ?? field.type ?? "").toLowerCase().includes(needle))
    .map((field) => field.fieldId);
  return fieldIds.length > 0 ? getObjectRows(fieldIds) : [];
}

type GraphQLPageInfo = { hasPreviousPage?: boolean; hasNextPage?: boolean; startCursor?: string | null; endCursor?: string | null };

async function graphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const result = await withRetry(() => getSuiGraphQLClient().query({ query, variables }));
  if (result.errors?.length) {
    throw new Error(result.errors.map((error) => error.message).join("; "));
  }
  return result.data as T;
}

const EVENTS_QUERY = `
  query ArciveEvents($first: Int, $last: Int, $after: String, $before: String, $filter: EventFilter) {
    events(first: $first, last: $last, after: $after, before: $before, filter: $filter) {
      pageInfo { hasNextPage hasPreviousPage startCursor endCursor }
      nodes {
        timestamp
        sender { address }
        transaction { digest }
        contents { type { repr } json }
      }
    }
  }
`;

type EventNode = {
  timestamp?: string | null;
  sender?: { address?: string } | null;
  transaction?: { digest?: string } | null;
  contents?: { type?: { repr?: string } | null; json?: Record<string, unknown> | null } | null;
};

/**
 * Events filtered by sender address or exact event type (`<package>::<module>::<Struct>`; the package
 * is the one that defined the struct). Descending order returns newest first.
 */
export async function queryEvents(
  filter: { sender?: string; type?: string },
  options: { cursor?: string | null; limit?: number; order?: "ascending" | "descending" } = {},
): Promise<SuiEventPage> {
  const limit = Math.min(options.limit ?? MAX_PAGE_SIZE, MAX_PAGE_SIZE);
  const descending = (options.order ?? "descending") === "descending";
  const data = await graphql<{ events: { pageInfo: GraphQLPageInfo; nodes: EventNode[] } }>(EVENTS_QUERY, {
    filter: { sender: filter.sender, type: filter.type },
    ...(descending ? { last: limit, before: options.cursor ?? null } : { first: limit, after: options.cursor ?? null }),
  });
  const nodes = descending ? [...data.events.nodes].reverse() : data.events.nodes;
  const { pageInfo } = data.events;
  return {
    data: nodes.map((node) => ({
      type: node.contents?.type?.repr ?? "",
      id: { txDigest: node.transaction?.digest },
      sender: node.sender?.address,
      timestampMs: node.timestamp ? Date.parse(node.timestamp) : undefined,
      parsedJson: node.contents?.json ?? undefined,
    })),
    hasNextPage: Boolean(descending ? pageInfo.hasPreviousPage : pageInfo.hasNextPage),
    nextCursor: (descending ? pageInfo.startCursor : pageInfo.endCursor) ?? null,
  };
}

const SENT_TRANSACTIONS_QUERY = `
  query ArciveSentTransactions($sender: SuiAddress!, $last: Int, $before: String) {
    transactions(last: $last, before: $before, filter: { sentAddress: $sender }) {
      pageInfo { hasPreviousPage startCursor }
      nodes {
        digest
        effects { events { nodes { contents { type { repr } json } } } }
      }
    }
  }
`;

type TransactionNode = {
  digest: string;
  effects?: { events?: { nodes?: Array<{ contents?: EventNode["contents"] }> } | null } | null;
};

/** Transactions sent by an address, newest first, with their events. */
export async function querySentTransactionEvents(
  sender: string,
  options: { cursor?: string | null; limit?: number } = {},
): Promise<SuiTransactionEventsPage> {
  const data = await graphql<{
    transactions: { pageInfo: GraphQLPageInfo; nodes: TransactionNode[] };
  }>(SENT_TRANSACTIONS_QUERY, {
    sender,
    last: Math.min(options.limit ?? MAX_PAGE_SIZE, MAX_PAGE_SIZE),
    before: options.cursor ?? null,
  });
  const { pageInfo, nodes } = data.transactions;
  return {
    data: [...nodes].reverse().map((node) => ({
      digest: node.digest,
      events: (node.effects?.events?.nodes ?? []).map((event) => ({
        type: event.contents?.type?.repr ?? "",
        parsedJson: event.contents?.json ?? undefined,
      })),
    })),
    hasNextPage: Boolean(pageInfo.hasPreviousPage),
    nextCursor: pageInfo.startCursor ?? null,
  };
}
