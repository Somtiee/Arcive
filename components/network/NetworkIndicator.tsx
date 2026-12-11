"use client";

import { AlertTriangle, CircleDot, Globe, Server } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useNetworkSummary } from "@/components/network/use-network-summary";
import { cn } from "@/lib/utils";

function tierDot(tier: string) {
  if (tier === "mainnet") return "bg-success";
  if (tier === "testnet") return "bg-warning";
  return "bg-muted-foreground";
}

function capitalise(tier: string) {
  return tier.length > 0 ? tier[0]!.toUpperCase() + tier.slice(1) : tier;
}

/**
 * Chip in the top navigation. Shows the Arc / Sui / Walrus tiers; the dot and ring reflect whether
 * the mix is consistent. Never conflates tiers.
 */
export function NetworkIndicator({ className }: { className?: string }) {
  const query = useNetworkSummary();
  const data = query.data;

  const label = data?.label ?? "Network";
  const dot = data ? tierDot(data.sui.tier) : "bg-muted-foreground";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex items-center gap-2 rounded-md border border-border bg-surface px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-border-strong hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            className,
          )}
          aria-label="Network details"
        >
          <span className={cn("h-2 w-2 rounded-full", dot, "arc-pulse")} />
          <span className="hidden max-w-[12rem] truncate sm:inline">{label}</span>
          <span className="sm:hidden">Network</span>
          {data?.isMixed ? <AlertTriangle className="h-3 w-3 text-warning" aria-label="Mixed networks" /> : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>Active networks</DropdownMenuLabel>
        {data ? (
          <div className="p-2 pt-0">
            <NetworkRow
              icon={<Globe className="h-3.5 w-3.5" />}
              name="Arc"
              tier={data.arc.tier}
              detail={`Chain ${data.arc.chainId} · ${data.arc.name}`}
            />
            <NetworkRow
              icon={<Server className="h-3.5 w-3.5" />}
              name="Sui"
              tier={data.sui.tier}
              detail={capitalise(data.sui.tier)}
            />
            <NetworkRow
              icon={<CircleDot className="h-3.5 w-3.5" />}
              name="Walrus"
              tier={data.walrus.tier}
              detail={capitalise(data.walrus.tier)}
            />
            <DropdownMenuSeparator />
            <CapabilityRow
              suiTier={data.sui.tier}
              sealConfigured={data.seal.keyServerObjectIds.length > 0}
              contract={data.contract.packageId}
            />
            {data.isMixed ? (
              <div className="mt-2 rounded-md border border-warning/40 bg-warning/10 p-2 text-xs text-warning">
                Mixed network tiers. Arc and Sui/Walrus actions happen on different networks; results are
                never presented as if they happened on the same chain.
              </div>
            ) : null}
          </div>
        ) : query.isLoading ? (
          <div className="px-3 py-4 text-xs text-muted-foreground">Checking network…</div>
        ) : (
          <div className="px-3 py-4 text-xs text-destructive">Could not read network configuration.</div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NetworkRow({
  icon,
  name,
  tier,
  detail,
}: {
  icon: React.ReactNode;
  name: string;
  tier: string;
  detail: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-sm px-2 py-1.5">
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground">
          {icon}
        </span>
        <span className="min-w-0">
          <span className="block text-sm font-medium text-foreground">{name}</span>
          <span className="block truncate text-[11px] text-muted-foreground">{detail}</span>
        </span>
      </div>
      <Badge variant={tier === "mainnet" ? "success" : tier === "testnet" ? "warning" : "muted"}>
        {capitalise(tier)}
      </Badge>
    </div>
  );
}

function CapabilityRow({
  suiTier,
  sealConfigured,
  contract,
}: {
  suiTier: string;
  sealConfigured: boolean;
  contract: string;
}) {
  // Honest capability states. Private storage requires real Seal/Morse configuration; none is claimed
  // unless the config is present.
  if (suiTier === "mainnet") {
    return (
      <div className="rounded-md border border-border bg-background p-2 text-xs">
        <div className="mb-1 font-medium text-foreground">Mainnet storage</div>
        {sealConfigured ? (
          <p className="text-muted-foreground">
            Seal key servers are configured. Private encrypted sharing can be enabled once decryption is
            verified end to end.
          </p>
        ) : (
          <p className="text-muted-foreground">
            Public storage only. Private encrypted sharing needs Mainnet Seal credentials, which are not
            configured. Walrus blobs on Mainnet are publicly retrievable by blob ID.
          </p>
        )}
        {contract ? null : (
          <p className="mt-1 text-warning">File contract not configured for this network.</p>
        )}
      </div>
    );
  }
  if (suiTier === "testnet") {
    return (
      <div className="rounded-md border border-border bg-background p-2 text-xs">
        <div className="mb-1 font-medium text-foreground">Testnet storage</div>
        <p className="text-muted-foreground">
          Encrypted storage and recipient sharing become available once the Testnet Morse/Seal integration
          lands. Current ARCIVE encryption is not fit for private data yet.
        </p>
      </div>
    );
  }
  return null;
}
