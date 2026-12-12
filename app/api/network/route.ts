import { NextResponse, type NextRequest } from "next/server";

import { getNetworkConfig } from "@/lib/config/networks";
import { withRequestNetwork } from "@/lib/config/request-network";

/**
 * Public network profile summary. Safe: everything returned is already in the client bundle through
 * NEXT_PUBLIC_* resolution; this route exists so client code can read a stable, typed shape.
 */
async function handle() {
  const config = getNetworkConfig();
  return NextResponse.json({
    label: config.label,
    isMixed: config.isMixed,
    arc: {
      tier: config.arc.tier,
      name: config.arc.name,
      chainId: config.arc.chainId,
      rpcUrl: config.arc.rpcUrl,
      explorerUrl: config.arc.explorerUrl,
    },
    sui: {
      tier: config.sui.tier,
      grpcUrl: config.sui.grpcUrl,
      graphqlUrl: config.sui.graphqlUrl,
      explorerUrl: config.sui.explorerUrl,
    },
    walrus: {
      tier: config.walrus.tier,
      aggregatorUrl: config.walrus.aggregatorUrl,
    },
    contract: {
      packageId: config.contract.packageId,
    },
  });
}

/** Runs on the network the requesting user chose (see lib/config/request-network.ts). */
export function GET(request: NextRequest) {
  return withRequestNetwork(request, () => handle());
}
