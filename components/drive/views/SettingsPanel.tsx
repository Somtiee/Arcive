"use client";

import { useCurrentAccount, useDisconnectWallet } from "@mysten/dapp-kit";
import { useNetworkSummary } from "@/components/network/use-network-summary";
import { Copy, LogOut, Monitor, Moon, Sun } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { useTheme, type Theme } from "@/components/theme/theme-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArciveKeyCard } from "@/components/wallet/arcive-key-card";
import { EmptyState } from "@/components/ui/empty-state";

type Preference = Theme | "system";


export function SettingsPanel() {
  const { preference, setPreference } = useTheme();
  const account = useCurrentAccount();
  const { mutate: disconnect, isPending } = useDisconnectWallet();
  const network = useNetworkSummary();

  const copyAddress = async () => {
    if (!account?.address) return;
    try {
      await navigator.clipboard.writeText(account.address);
      toast.success("Wallet address copied.");
    } catch {
      toast.error("Could not copy address.");
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Appearance</CardTitle>
          <CardDescription>Pick a theme. Your choice is remembered locally.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 sm:grid-cols-3">
            <ThemeOption
              label="Light"
              value="light"
              current={preference}
              onSelect={setPreference}
              icon={<Sun className="h-4 w-4" />}
            />
            <ThemeOption
              label="Dark"
              value="dark"
              current={preference}
              onSelect={setPreference}
              icon={<Moon className="h-4 w-4" />}
            />
            <ThemeOption
              label="System"
              value="system"
              current={preference}
              onSelect={setPreference}
              icon={<Monitor className="h-4 w-4" />}
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Network</CardTitle>
          <CardDescription>
            Active chains for this ARCIVE build. Configured via environment and read live by the app.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {network.data ? (
            <div className="grid grid-cols-1 gap-3 text-sm md:grid-cols-3">
              <NetworkStat label="Arc" tier={network.data.arc.tier} detail={`Chain ${network.data.arc.chainId}`} />
              <NetworkStat label="Sui" tier={network.data.sui.tier} detail={network.data.sui.grpcUrl} />
              <NetworkStat
                label="Walrus"
                tier={network.data.walrus.tier}
                detail={network.data.walrus.aggregatorUrl}
              />
              {network.data.isMixed ? (
                <div className="md:col-span-3">
                  <div className="rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning">
                    Mixed network tiers are active. ARCIVE never presents Arc and Sui/Walrus activity as the
                    same chain.
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Loading…</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Wallet</CardTitle>
          <CardDescription>Your Sui wallet identifies you on ARCIVE.</CardDescription>
        </CardHeader>
        <CardContent>
          {account ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="truncate rounded-md border border-border bg-surface px-3 py-2 font-mono text-xs text-foreground">
                  {account.address}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={() => void copyAddress()}>
                  <Copy className="h-4 w-4" /> Copy address
                </Button>
                <Button variant="outline" size="sm" onClick={() => disconnect()} disabled={isPending}>
                  <LogOut className="h-4 w-4" /> Disconnect
                </Button>
              </div>
            </div>
          ) : (
            <EmptyState
              variant="compact"
              title="No wallet connected"
              description="Use the Connect wallet button in the top bar."
            />
          )}
        </CardContent>
      </Card>

      <ArciveKeyCard />
    </div>
  );
}

function ThemeOption({
  label,
  value,
  current,
  onSelect,
  icon,
}: {
  label: string;
  value: Preference;
  current: Preference;
  onSelect: (v: Preference) => void;
  icon: React.ReactNode;
}) {
  const active = current === value;
  return (
    <button
      type="button"
      onClick={() => onSelect(value)}
      className={`flex items-center justify-between gap-2 rounded-md border px-3 py-3 text-sm transition-colors ${
        active
          ? "border-primary bg-primary/10 text-foreground"
          : "border-border bg-surface text-muted-foreground hover:border-border-strong hover:text-foreground"
      }`}
    >
      <span className="flex items-center gap-2">
        {icon}
        {label}
      </span>
      {active ? <Badge variant="primary">Active</Badge> : null}
    </button>
  );
}

function NetworkStat({ label, tier, detail }: { label: string; tier: string; detail: string }) {
  return (
    <div className="min-w-0 rounded-md border border-border bg-surface p-3">
      <div className="flex items-center justify-between">
        <span className="text-xs uppercase tracking-wider text-muted-foreground">{label}</span>
        <Badge variant={tier === "mainnet" ? "success" : tier === "testnet" ? "warning" : "muted"}>
          {tier[0]!.toUpperCase() + tier.slice(1)}
        </Badge>
      </div>
      <div className="mt-1 truncate font-mono text-[11px] text-muted-foreground" title={detail}>
        {detail}
      </div>
    </div>
  );
}
