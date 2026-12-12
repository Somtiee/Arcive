import { MAINNET_SEAL_COMMITTEE } from "@arcadiasystems/morse-sdk";
import { NextResponse, type NextRequest } from "next/server";

import { getNetworkConfig } from "@/lib/config/networks";
import { withRequestNetwork } from "@/lib/config/request-network";

/**
 * Server-side status of Mainnet Seal. The commercial key-server credential, if one is ever issued, is
 * read from SEAL_MAINNET_API_KEY here only: never a NEXT_PUBLIC variable, never returned, never logged.
 *
 * This route reports whether the credential is present and whether the Mainnet Seal committee accepts
 * it. It does NOT enable private Mainnet storage: that also needs a server-side key-fetch proxy (so the
 * credential never reaches the browser) and a verified end-to-end encrypt/decrypt test on Mainnet.
 */

export const dynamic = "force-dynamic";

const SEAL_SDK_VERSION = "1.5.4";
const PROBE_TIMEOUT_MS = 8_000;
const CACHE_MS = 10 * 60 * 1000;

type ProbeResult = "not-run" | "unauthorized" | "authorized" | "unreachable";

let cache: { at: number; probe: ProbeResult } | null = null;

async function probeCommittee(apiKey: string | undefined): Promise<ProbeResult> {
  const server = MAINNET_SEAL_COMMITTEE[0];
  if (!server?.aggregatorUrl) return "unreachable";
  const headers: Record<string, string> = {
    "Client-Sdk-Type": "typescript",
    "Client-Sdk-Version": SEAL_SDK_VERSION,
  };
  if (apiKey) headers["x-api-key"] = apiKey;
  try {
    const response = await fetch(
      `${server.aggregatorUrl}/v1/service?service_id=${encodeURIComponent(server.objectId)}`,
      { headers, cache: "no-store", signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) },
    );
    if (response.status === 401 || response.status === 403) return "unauthorized";
    return response.ok ? "authorized" : "unreachable";
  } catch {
    return "unreachable";
  }
}

async function handle() {
  const tier = getNetworkConfig().sui.tier;
  const apiKey = process.env.SEAL_MAINNET_API_KEY?.trim() || undefined;
  const credentialConfigured = Boolean(apiKey);

  let probe: ProbeResult = "not-run";
  if (tier === "mainnet") {
    if (cache && Date.now() - cache.at < CACHE_MS) {
      probe = cache.probe;
    } else {
      probe = await probeCommittee(apiKey);
      cache = { at: Date.now(), probe };
    }
  }

  const reason = !credentialConfigured
    ? "No Mainnet Seal key-server credential is configured."
    : probe === "authorized"
      ? "The credential is accepted, but private Mainnet storage stays off until a server-side key proxy and an end-to-end Mainnet encrypt/decrypt test are in place."
      : "The Mainnet Seal committee did not accept the configured credential.";

  return NextResponse.json(
    {
      tier,
      mainnetSeal: {
        credentialConfigured,
        committeeProbe: probe,
        privateStorageEnabled: false,
        reason,
      },
    },
    { headers: { "cache-control": "no-store" } },
  );
}

/** Runs on the network the requesting user chose (see lib/config/request-network.ts). */
export function GET(request: NextRequest) {
  return withRequestNetwork(request, () => handle());
}
