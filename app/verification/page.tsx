"use client";

import { Badge } from "@/components/ui/badge";
import { ArciveLogomark } from "@/components/brand/Logo";
import { VerificationView } from "@/components/verification/verification-view";
import { getNetworkConfig } from "@/lib/config/networks";
import Link from "next/link";

export default function VerificationPage() {
  const network = getNetworkConfig();
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-screen-2xl items-center justify-between px-4 py-3 md:px-8">
          <Link href="/dashboard" className="flex items-center gap-2">
            <ArciveLogomark size={24} />
            <span className="text-sm font-semibold tracking-wider">ARCIVE · Verification</span>
          </Link>
          <Badge variant={network.arc.tier === "testnet" ? "warning" : "success"}>{network.label}</Badge>
        </div>
      </header>
      <main className="mx-auto max-w-screen-2xl px-4 py-6 md:px-8">
        <div className="mb-6 flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Verification Centre</h1>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Independently check what the chain says. Every row is labelled with its source: Arc, Sui,
            Morse, Walrus, Local compute or ARCIVE&apos;s own index. A result is reported as{" "}
            <strong>Verified</strong> only when its underlying check passed — not because a local
            record mentions it.
          </p>
        </div>
        <VerificationView />
      </main>
    </div>
  );
}
