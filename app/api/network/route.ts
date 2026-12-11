import { NextResponse } from "next/server";

import { getNetworkConfig } from "@/lib/config/networks";

/**
 * Public network profile summary. Safe: everything returned is already in the client bundle through
 * NEXT_PUBLIC_* resolution; this route exists so client code can read a stable, typed shape.
 */
export async function GET() {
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
    seal: {
      keyServerObjectIds: config.seal.keyServerObjectIds,
    },
    contract: {
      packageId: config.contract.packageId,
    },
  });
}
