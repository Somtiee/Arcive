import { NextResponse } from "next/server";

import { getNetworkConfig } from "@/lib/config/networks";
import { checkSuiConnection } from "@/lib/sui/client";

export async function GET() {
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
