"use client";

import { FlaskConical, Store } from "lucide-react";
import * as React from "react";

import { NetworkSwitchDialog } from "@/components/network/network-switch";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getNetworkConfig, type NetworkTier } from "@/lib/config/networks";

/** Shown in place of marketplace screens on a network where the marketplace contract is not live. */
export function MarketplaceUnavailable() {
  const tier = getNetworkConfig().arc.tier;
  const [target, setTarget] = React.useState<NetworkTier | null>(null);
  const other: NetworkTier = tier === "mainnet" ? "testnet" : "mainnet";
  return (
    <>
      <EmptyState
        icon={<Store className="h-5 w-5" />}
        title={tier === "mainnet" ? "Access Marketplace is coming to Mainnet" : "Access Marketplace is not live on Testnet"}
        description={
          tier === "mainnet"
            ? "Selling access for USDC on Arc Mainnet opens together with private Mainnet files. It works today on Testnet with test USDC."
            : "The marketplace contract is not configured for Arc Testnet on this deployment."
        }
        action={
          <Button variant="outline" onClick={() => setTarget(other)}>
            <FlaskConical className="h-4 w-4" />
            Use the marketplace on {other === "testnet" ? "Testnet" : "Mainnet"}
          </Button>
        }
      />
      <NetworkSwitchDialog target={target} onClose={() => setTarget(null)} />
    </>
  );
}
