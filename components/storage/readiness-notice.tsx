"use client";

import { ConnectModal } from "@mysten/dapp-kit";
import { AlertTriangle, Wallet } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { Readiness } from "@/lib/storage/readiness";

export function ReadinessNotice({ readiness }: { readiness: Readiness }) {
  if (readiness.ready) return null;
  const disconnected = readiness.issues.some((issue) => issue.code === "sui-disconnected");
  return (
    <div role="status" className="rounded-md border border-warning/40 bg-warning/10 p-3 text-sm">
      <p className="flex items-center gap-2 font-medium text-warning">
        <AlertTriangle className="h-4 w-4" aria-hidden /> Not ready to store files
      </p>
      <ul className="mt-1.5 list-disc space-y-0.5 pl-6 text-xs text-foreground/90">
        {readiness.issues.map((issue) => (
          <li key={issue.code}>{issue.message}</li>
        ))}
      </ul>
      {disconnected ? (
        // The wallet does not auto-connect, so after a reload the user reconnects here. Readiness still
        // checks that the connected account is the linked, verified one before anything is signed.
        <div className="mt-2">
          <ConnectModal
            trigger={
              <Button type="button" size="sm" variant="outline">
                <Wallet className="h-4 w-4" /> Connect Sui wallet
              </Button>
            }
          />
        </div>
      ) : null}
      {readiness.issues.some((issue) => issue.code.startsWith("sui-") && issue.code !== "sui-disconnected" && issue.code !== "sui-wrong-network") ? (
        <Link href="/onboarding" className="mt-2 inline-flex min-h-9 items-center text-xs text-primary underline-offset-2 hover:underline">
          Finish account setup
        </Link>
      ) : null}
    </div>
  );
}
