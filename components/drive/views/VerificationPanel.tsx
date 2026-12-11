"use client";

import { useNetworkSummary, type NetworkSummary } from "@/components/network/use-network-summary";
import { CheckCircle2, ExternalLink, FileCheck2, Globe, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { useActivities } from "@/components/drive/use-activities";
import { suiTxExplorerUrl, shortenTxDigest } from "@/lib/sui/explorer";


export function VerificationPanel({ isConnected }: { isConnected: boolean }) {
  const network = useNetworkSummary();
  const activities = useActivities();
  const recent = React.useMemo(
    () => activities.filter((item) => Boolean(item.txDigest)).slice(0, 20),
    [activities],
  );

  const data = network.data;

  return (
    <div className="flex flex-col gap-4">
      {data ? <NetworkCapabilityBanner data={data} /> : null}

      <div className="grid gap-3 md:grid-cols-3">
        <ReadinessCard
          title="Sui chain"
          tier={data?.sui.tier}
          description="File and share records; wallet-to-wallet invitations."
          href={data?.sui.explorerUrl}
        />
        <ReadinessCard
          title="Walrus storage"
          tier={data?.walrus.tier}
          description="Content-addressed blobs, epoch-funded. Mainnet is public today."
        />
        <ReadinessCard
          title="Arc payments"
          tier={data?.arc.tier}
          description="EVM payment rails for the Marketplace when it ships."
          href={data?.arc.explorerUrl}
        />
      </div>

      <Card>
        <CardHeader className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <FileCheck2 className="h-4 w-4 text-primary" /> Recent verifiable actions
          </CardTitle>
          <CardDescription>
            Local record of successful on-chain actions from this browser. Follow the digest to the explorer
            for canonical proof.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {!isConnected ? (
            <EmptyState
              variant="compact"
              className="m-5"
              icon={<Lock className="h-6 w-6" />}
              title="Connect your wallet to see verifiable actions"
              description="ARCIVE records each successful transaction digest locally so you can audit from the UI."
            />
          ) : recent.length === 0 ? (
            <EmptyState
              variant="compact"
              className="m-5"
              icon={<ShieldCheck className="h-6 w-6" />}
              title="No verified actions yet"
              description="Successful uploads and shares will show here with their transaction digests."
            />
          ) : (
            <ul className="divide-y divide-border">
              {recent.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-foreground">{item.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {item.type === "upload"
                        ? "Uploaded"
                        : item.type === "shared"
                          ? "Shared"
                          : "Accepted share"}{" "}
                      · {new Date(item.timestamp).toLocaleString()}
                    </div>
                  </div>
                  {item.txDigest ? (
                    <Link
                      href={suiTxExplorerUrl(item.txDigest)}
                      target="_blank"
                      className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2 py-1 font-mono text-[11px] text-primary hover:border-border-strong"
                    >
                      {shortenTxDigest(item.txDigest)} <ExternalLink className="h-3 w-3" />
                    </Link>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function NetworkCapabilityBanner({ data }: { data: NetworkSummary }) {
  const sealConfigured = data.seal.keyServerObjectIds.length > 0;
  if (data.sui.tier === "mainnet" && !sealConfigured) {
    return (
      <Card className="border-warning/40 bg-warning/5">
        <CardContent className="flex flex-col gap-2 p-4 md:flex-row md:items-start">
          <span className="flex h-9 w-9 items-center justify-center rounded-md border border-warning/40 bg-warning/10 text-warning">
            <ShieldAlert className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-foreground">Public storage on Mainnet</span>
              <Badge variant="warning">Mainnet</Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Walrus Mainnet blobs are publicly retrievable by blob ID. Private encrypted sharing requires a
              supported Seal configuration; none is active on this environment.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }
  if (data.sui.tier === "testnet") {
    return (
      <Card className="border-primary/40 bg-primary/5">
        <CardContent className="flex flex-col gap-2 p-4 md:flex-row md:items-start">
          <span className="flex h-9 w-9 items-center justify-center rounded-md border border-primary/40 bg-primary/10 text-primary">
            <ShieldCheck className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-foreground">Encrypted sharing coming on Testnet</span>
              <Badge variant="primary">Testnet</Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">
              Private encrypted storage and recipient sharing become available when the Morse/Seal
              integration lands. Current uploads should be treated as public.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }
  return null;
}

function ReadinessCard({
  title,
  tier,
  description,
  href,
}: {
  title: string;
  tier?: string;
  description: string;
  href?: string;
}) {
  const tone = tier === "mainnet" ? "success" : tier === "testnet" ? "warning" : "muted";
  return (
    <Card interactive>
      <CardContent className="space-y-2 p-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Globe className="h-4 w-4 text-primary" /> {title}
          </div>
          <Badge variant={tone}>{tier ? tier[0]!.toUpperCase() + tier.slice(1) : "Unknown"}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">{description}</p>
        {href ? (
          <Link
            href={href}
            target="_blank"
            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
          >
            Explorer <ExternalLink className="h-3 w-3" />
          </Link>
        ) : null}
        <div className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
          <CheckCircle2 className="h-3 w-3 text-success" /> Live config
        </div>
      </CardContent>
    </Card>
  );
}
