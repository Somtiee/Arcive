"use client";

import { Store } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function MarketplacePanel() {
  // Honest about the state: the payment marketplace is not implemented yet. No fake listings.
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-surface text-primary">
              <Store className="h-4 w-4" />
            </span>
            <CardTitle>Access Marketplace</CardTitle>
            <Badge variant="muted">Coming soon</Badge>
          </div>
          <CardDescription className="mt-2">
            Programmable, paid access to files and folders. Buyers will unlock access with Arc payments; sellers
            will see verifiable revenue and refunds on-chain.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2">
          <FeatureRow title="Paid access">
            Lists ARCIVE files or folders you own and sets a price. Buyers pay with Arc; the contract records
            the sale on-chain.
          </FeatureRow>
          <FeatureRow title="Verifiable payments">
            Each sale ships with a transaction digest on Arc, and (where applicable) a Sui share invitation.
          </FeatureRow>
          <FeatureRow title="Programmable rules">
            Expiry, revocation and per-recipient terms carry over from Phase 01&apos;s on-chain sharing model.
          </FeatureRow>
          <FeatureRow title="No private data yet">
            The marketplace will ship when private encrypted storage is supported. Until then, only public
            content is listable.
          </FeatureRow>
        </CardContent>
      </Card>
    </div>
  );
}

function FeatureRow({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-md border border-border bg-surface p-4">
      <div className="text-sm font-medium text-foreground">{title}</div>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
