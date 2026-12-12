"use client";

import Link from "next/link";

import { ArciveLogomark } from "@/components/brand/Logo";
import { DeployMarketplace } from "@/components/deploy/deploy-marketplace";
import { Badge } from "@/components/ui/badge";
import { getNetworkConfig } from "@/lib/config/networks";

/** Unlisted operator page: deploys the Access Marketplace contract from the operator's own Arc wallet. */
export default function DeployPage() {
  const network = getNetworkConfig();
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-4 py-3 md:px-8">
          <Link href="/dashboard" className="flex items-center gap-2">
            <ArciveLogomark size={24} />
            <span className="text-sm font-semibold tracking-wider">ARCIVE · Deploy</span>
          </Link>
          <Badge variant={network.arc.tier === "testnet" ? "warning" : "success"}>{network.arc.name}</Badge>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 md:px-8">
        <div className="mb-6 flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Deploy the Access Marketplace</h1>
          <p className="text-sm text-muted-foreground">
            The marketplace is the Arc contract buyers pay USDC to. Deploy it once per network, from your own wallet.
          </p>
        </div>
        <DeployMarketplace />
      </main>
    </div>
  );
}
