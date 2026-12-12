import { NextRequest, NextResponse } from "next/server";

import { getNetworkConfig } from "@/lib/config/networks";
import { withRequestNetwork } from "@/lib/config/request-network";
import { MAX_UPLOAD_BYTES } from "@/lib/storage/validation";

// Fetching blobs server-side avoids browser CORS limits and lets us fail over between the configured
// Walrus aggregators when one is slow or returns 503. The proxy is not trusted for integrity: the
// client verifies every blob against its recorded SHA-256 digest or its Walrus blob ID.
// Larger blobs (e.g. video) require the aggregator to reconstruct from many
// storage nodes, so we try several known-good aggregators with a generous timeout.
function walrusAggregators(): string[] {
  const { walrus } = getNetworkConfig();
  return [walrus.aggregatorUrl, ...walrus.fallbackAggregatorUrls];
}

const FETCH_TIMEOUT_MS = 45_000;
const MAX_PASSES = 2;
const RETRY_DELAY_MS = 800;
const BLOB_ID_PATTERN = /^[A-Za-z0-9_-]{20,100}$/;
// ARCIVE never stores more than MAX_UPLOAD_BYTES of plaintext; allow room for the envelope header
// and Seal overhead. Anything larger is not an ARCIVE blob and is not relayed.
const MAX_BLOB_BYTES = MAX_UPLOAD_BYTES + 8 * 1024 * 1024;

class TooLargeError extends Error {}

/** Reads a response body, aborting as soon as it exceeds the cap. */
async function readCapped(response: Response, cap: number): Promise<Uint8Array> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > cap) throw new TooLargeError();
  if (!response.body) return new Uint8Array(await response.arrayBuffer());
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > cap) {
      await reader.cancel().catch(() => undefined);
      throw new TooLargeError();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Some aggregators answer with HTTP 200 but a text/JSON error body (e.g. "Internal server error").
// Blob bytes are served as application/octet-stream (ARCIVE sets no content-type attribute), so a
// text or JSON response is treated as a failure and the next aggregator is tried.
function looksLikeErrorBody(contentType: string | null) {
  const type = (contentType ?? "").toLowerCase();
  return type.startsWith("text/") || type.includes("application/json");
}

async function handle(request: NextRequest) {
  const blobId = request.nextUrl.searchParams.get("blobId");
  if (!blobId || !BLOB_ID_PATTERN.test(blobId)) {
    return NextResponse.json({ error: "Missing or invalid blobId" }, { status: 400 });
  }

  let lastStatus = 502;
  let sawNotFound = false;
  const path = `/v1/blobs/${encodeURIComponent(blobId)}`;

  for (let pass = 0; pass < MAX_PASSES; pass += 1) {
    for (const base of walrusAggregators()) {
      try {
        const upstream = await fetch(`${base}${path}`, {
          cache: "no-store",
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });

        if (upstream.ok) {
          if (looksLikeErrorBody(upstream.headers.get("content-type"))) {
            // False-positive 200 from a flaky aggregator: keep trying others.
            await upstream.body?.cancel().catch(() => undefined);
            continue;
          }
          const bytes = await readCapped(upstream, MAX_BLOB_BYTES);
          return new NextResponse(bytes as unknown as BodyInit, {
            status: 200,
            headers: {
              "content-type": "application/octet-stream",
              "cache-control": "private, max-age=300",
            },
          });
        }

        lastStatus = upstream.status;
        if (upstream.status === 404) {
          sawNotFound = true;
        }
      } catch (err) {
        if (err instanceof TooLargeError) {
          return NextResponse.json({ error: "Blob is larger than any ARCIVE file and was not relayed." }, { status: 413 });
        }
        // Network/timeout: try the next aggregator.
      }
    }

    if (pass < MAX_PASSES - 1) {
      await delay(RETRY_DELAY_MS);
    }
  }

  // If every aggregator that answered said 404, the blob data isn't stored —
  // surface that clearly so the UI can tell the user to re-upload.
  return NextResponse.json(
    { error: "Blob could not be retrieved from Walrus aggregators." },
    { status: sawNotFound ? 404 : 503 },
  );
}

/** Runs on the network the requesting user chose (see lib/config/request-network.ts). */
export function GET(request: NextRequest) {
  return withRequestNetwork(request, () => handle(request));
}
