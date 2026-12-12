"use client";

import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { ArciveLogomark } from "@/components/brand/Logo";
import { ActivityDownloadHint, ActivityView } from "@/components/activity/activity-view";
import { getNetworkConfig } from "@/lib/config/networks";

export default function ActivityPage() {
  const network = getNetworkConfig();
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-screen-2xl items-center justify-between gap-3 px-4 py-3 md:px-8">
          <Link href="/dashboard" className="flex min-w-0 items-center gap-2">
            <ArciveLogomark size={24} />
            <span className="text-sm font-semibold tracking-wider">ARCIVE · Activity</span>
          </Link>
          <Badge variant={network.arc.tier === "testnet" ? "warning" : "success"}>{network.label}</Badge>
        </div>
      </header>
      <main className="mx-auto max-w-screen-2xl px-4 py-6 md:px-8">
        <div className="mb-6 flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Activity</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Your listings and payments read from Arc, alongside the records ARCIVE keeps in this
            browser. Every row names its source; records from this browser are never presented as
            blockchain transactions.
          </p>
          <ActivityDownloadHint />
        </div>
        <ActivityView />
      </main>
    </div>
  );
}
