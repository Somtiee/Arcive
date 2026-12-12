"use client";

import { CheckCircle2, CircleDashed, Loader2, ShieldCheck, XCircle } from "lucide-react";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NetworkOptions, NetworkSwitch, NetworkSwitchDialog } from "@/components/network/network-switch";
import type { NetworkTier } from "@/lib/config/networks";
import { getNetworkConfig } from "@/lib/config/networks";
import type { Capability } from "@/lib/storage/capabilities";
import { formatDateTime } from "@/lib/storage/format";
import { cn } from "@/lib/utils";

import { useMainnetSealStatus, useStorageCapabilities } from "./use-capabilities";

function StateIcon({ state }: { state: Capability["state"] }) {
  if (state === "available") return <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label="Available" />;
  if (state === "checking") return <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" aria-label="Checking" />;
  return <XCircle className="h-4 w-4 shrink-0 text-muted-foreground" aria-label="Unavailable" />;
}

function CapabilityRow({ title, capability }: { title: string; capability: Capability }) {
  return (
    <div className="flex items-start gap-2.5 py-2">
      <StateIcon state={capability.state} />
      <div className="min-w-0">
        <p className="text-sm font-medium">
          {title}{" "}
          <span className="text-xs font-normal text-muted-foreground">
            {capability.state === "available" ? "available" : capability.state === "checking" ? "checking" : "unavailable"}
          </span>
        </p>
        <p className="text-xs text-muted-foreground">{capability.detail}</p>
      </div>
    </div>
  );
}

/** Top-bar chip: which network profile is live and what it can do right now. */
export function NetworkStatusChip({ className }: { className?: string }) {
  const { capabilities, profile } = useStorageCapabilities();
  const config = getNetworkConfig();
  const testnet = profile.tier === "testnet";
  const [menuOpen, setMenuOpen] = React.useState(false);
  const [target, setTarget] = React.useState<NetworkTier | null>(null);
  return (
    <>
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            testnet
              ? "border-warning/40 bg-warning/10 text-warning hover:bg-warning/15"
              : "border-success/40 bg-success/10 text-success hover:bg-success/15",
            className,
          )}
          aria-label="Network and storage capabilities"
        >
          <span className={cn("h-2 w-2 rounded-full", testnet ? "bg-warning" : "bg-success")} />
          {profile.label}
          {capabilities.privateUpload.state === "available" ? <ShieldCheck className="h-3.5 w-3.5" aria-label="Private storage available" /> : null}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-96 p-3">
        <DropdownMenuLabel className="px-0">{config.label}</DropdownMenuLabel>
        <p className="mb-2 text-xs text-muted-foreground">
          {testnet
            ? "Testnet profile: test tokens only, nothing here has real value."
            : "Mainnet profile: uploads spend real SUI and WAL and every transaction needs your confirmation."}
        </p>
        <CapabilityRow title="Public upload" capability={capabilities.publicUpload} />
        <CapabilityRow title="Private (Seal) upload" capability={capabilities.privateUpload} />
        <CapabilityRow title="Recipient sharing" capability={capabilities.recipientSharing} />
        <DropdownMenuSeparator className="my-2" />
        <p className="mb-2 text-xs font-medium text-muted-foreground">Switch network</p>
        <NetworkOptions
          compact
          onPick={(tier) => {
            setMenuOpen(false);
            setTarget(tier);
          }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
    <NetworkSwitchDialog target={target} onClose={() => setTarget(null)} />
    </>
  );
}

const FEATURES: { label: string; testnet: string; mainnet: string }[] = [
  { label: "Arc account and profile", testnet: "Arc Testnet (5042002)", mainnet: "Arc Mainnet (5042)" },
  { label: "Sui / Walrus network", testnet: "Sui Testnet, Walrus Testnet", mainnet: "Sui Mainnet, Walrus Mainnet" },
  { label: "Upload path", testnet: "Morse RecipientFile + Walrus upload relay", mainnet: "Morse RecipientFile + Walrus upload relay" },
  { label: "Private files", testnet: "Seal encryption, Morse recipient policy", mainnet: "Coming soon: Seal encryption on Mainnet" },
  { label: "Sharing", testnet: "Add or remove recipients; Seal enforces it", mainnet: "Public files for now: anyone with the blob ID can read them" },
  { label: "Confirmation", testnet: "Wallet approval per transaction", mainnet: "Explicit in-app confirmation, then wallet approval" },
];

/** Full network and capability page. */
export function NetworkPanel() {
  const { capabilities, profile, refetch, isFetching } = useStorageCapabilities();
  const mainnet = useMainnetSealStatus(profile.tier === "mainnet");
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Network</CardTitle>
          <CardDescription>
            Run ARCIVE on Testnet or Mainnet. Both chains always move together, and Testnet and Mainnet data never mix.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <NetworkSwitch />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            {profile.label}
            <Badge variant={profile.tier === "testnet" ? "warning" : "success"}>{profile.shortLabel}</Badge>
          </CardTitle>
          <CardDescription>
            Live checks run against this network&apos;s services. A capability is only shown as available after its check
            passes.
          </CardDescription>
        </CardHeader>
        <CardContent className="divide-y divide-border/60">
          <CapabilityRow title="Public upload" capability={capabilities.publicUpload} />
          <CapabilityRow title="Private (Seal) upload" capability={capabilities.privateUpload} />
          <CapabilityRow title="Recipient sharing" capability={capabilities.recipientSharing} />
          <div className="flex items-center justify-between pt-3 text-xs text-muted-foreground">
            <span>Last checked: {formatDateTime(capabilities.checkedAt)}</span>
            <button type="button" className="inline-flex min-h-8 items-center px-1 text-primary hover:underline disabled:opacity-50" disabled={isFetching} onClick={() => refetch()}>
              {isFetching ? "Checking..." : "Check again"}
            </button>
          </div>
        </CardContent>
      </Card>

      {profile.tier === "mainnet" ? (
        <Card>
          <CardHeader>
            <CardTitle>Mainnet Seal</CardTitle>
            <CardDescription>Server-side status. The credential itself is never sent to the browser.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {mainnet.data ? (
              <>
                <p>Credential configured: {mainnet.data.credentialConfigured ? "yes" : "no"}</p>
                <p>Committee check: {mainnet.data.committeeProbe}</p>
                <p>Private storage: off</p>
                <p className="text-xs text-muted-foreground">{mainnet.data.reason}</p>
              </>
            ) : (
              <p className="flex items-center gap-2 text-muted-foreground">
                <CircleDashed className="h-4 w-4" /> {mainnet.isError ? "Status unavailable." : "Checking..."}
              </p>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Network profiles</CardTitle>
          <CardDescription>
            What each network supports today. Testnet and Mainnet data, wallets and file indexes never mix.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-2 pr-4 font-medium" />
                <th className={cn("py-2 pr-4 font-medium", profile.tier === "testnet" && "text-foreground")}>Testnet</th>
                <th className={cn("py-2 font-medium", profile.tier === "mainnet" && "text-foreground")}>Mainnet</th>
              </tr>
            </thead>
            <tbody>
              {FEATURES.map((feature) => (
                <tr key={feature.label} className="border-t border-border/60 align-top">
                  <td className="py-2 pr-4 text-xs text-muted-foreground">{feature.label}</td>
                  <td className="py-2 pr-4">{feature.testnet}</td>
                  <td className="py-2">{feature.mainnet}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
