import { NextResponse, type NextRequest } from "next/server";

import { getNetworkConfig } from "@/lib/config/networks";
import { withRequestNetwork } from "@/lib/config/request-network";
import { checkSuiConnection } from "@/lib/sui/client";

async function handle() {
  const config = getNetworkConfig();
  try {
    const { chainIdentifier, checkpoint } = await checkSuiConnection();
    return NextResponse.json(
      {
        ok: true,
        network: config.label,
        sui: { network: config.sui.tier, grpc: config.sui.grpcUrl, graphql: config.sui.graphqlUrl },
        chainId: chainIdentifier,
        checkpoint,
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        network: config.label,
        error: "Unable to reach the Sui network.",
      },
      { status: 503 },
    );
  }
}

/** Runs on the network the requesting user chose (see lib/config/request-network.ts). */
export function GET(request: NextRequest) {
  return withRequestNetwork(request, () => handle());
}
