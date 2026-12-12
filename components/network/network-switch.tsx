"use client";

import { Check, FlaskConical, Globe2, Loader2 } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getNetworkConfig, type NetworkTier } from "@/lib/config/networks";
import { switchNetwork } from "@/lib/config/network-switch";
import { cn } from "@/lib/utils";

const OPTIONS: { tier: NetworkTier; title: string; detail: string; icon: typeof Globe2 }[] = [
  { tier: "testnet", title: "Testnet", detail: "Test tokens. Private files, sharing and payments.", icon: FlaskConical },
  { tier: "mainnet", title: "Mainnet", detail: "Real assets. Public files; private files coming soon.", icon: Globe2 },
];

const CONSEQUENCES: Record<NetworkTier, string[]> = {
  mainnet: [
    "Uploads spend real SUI and WAL, and Arc transactions use real USDC. Every one needs your wallet's approval.",
    "Files you upload on Mainnet are public: anyone with the blob ID can read them. Private, encrypted files on Mainnet are coming soon.",
    "Your Testnet files, listings and purchases stay on Testnet. You can switch back at any time.",
  ],
  testnet: [
    "Test tokens only: nothing on Testnet has real value.",
    "Private (Seal-encrypted) files, recipient sharing and USDC access listings are all available.",
    "Your Mainnet files stay on Mainnet. You can switch back at any time.",
  ],
};

/** The two network options. `onPick` receives the network the user wants to move to. */
export function NetworkOptions({
  onPick,
  className,
  compact = false,
}: {
  onPick: (tier: NetworkTier) => void;
  className?: string;
  compact?: boolean;
}) {
  const current = getNetworkConfig().sui.tier;
  return (
    <div role="radiogroup" aria-label="Network" className={cn("grid grid-cols-2 gap-2", className)}>
      {OPTIONS.map(({ tier, title, detail, icon: Icon }) => {
        const active = tier === current;
        return (
          <button
            key={tier}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => (active ? undefined : onPick(tier))}
            className={cn(
              "flex items-start gap-2.5 rounded-md border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? tier === "testnet"
                  ? "border-warning/50 bg-warning/10"
                  : "border-success/50 bg-success/10"
                : "border-border hover:border-border-strong hover:bg-secondary/50",
            )}
          >
            <Icon
              className={cn(
                "mt-0.5 h-4 w-4 shrink-0",
                active ? (tier === "testnet" ? "text-warning" : "text-success") : "text-muted-foreground",
              )}
              aria-hidden
            />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-medium">
                {title}
                {active ? <Check className="h-3.5 w-3.5" aria-label="Current network" /> : null}
              </span>
              {compact ? null : <span className="mt-0.5 block text-xs text-muted-foreground">{detail}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Confirms a network switch, then reloads the app onto that network. */
export function NetworkSwitchDialog({ target, onClose }: { target: NetworkTier | null; onClose: () => void }) {
  const [switching, setSwitching] = React.useState(false);
  return (
    <Dialog open={target !== null} onOpenChange={(open) => (open || switching ? undefined : onClose())}>
      <DialogContent className="sm:max-w-md">
        {target ? (
          <>
            <DialogHeader>
              <DialogTitle>Switch to {target === "mainnet" ? "Mainnet" : "Testnet"}?</DialogTitle>
              <DialogDescription>
                ARCIVE moves to {target === "mainnet" ? "Arc Mainnet and Sui / Walrus Mainnet" : "Arc Testnet and Sui / Walrus Testnet"}.
                The page reloads and you reconnect your wallets on that network.
              </DialogDescription>
            </DialogHeader>
            <ul className="space-y-2 text-sm">
              {CONSEQUENCES[target].map((line) => (
                <li key={line} className="flex gap-2">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-muted-foreground" aria-hidden />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button variant="ghost" disabled={switching} onClick={onClose}>
                Cancel
              </Button>
              <Button
                disabled={switching}
                onClick={() => {
                  setSwitching(true);
                  switchNetwork(target);
                }}
              >
                {switching ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Switch to {target === "mainnet" ? "Mainnet" : "Testnet"}
              </Button>
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Options plus their confirmation dialog, for places that are not inside a menu. */
export function NetworkSwitch({ className, compact = false }: { className?: string; compact?: boolean }) {
  const [target, setTarget] = React.useState<NetworkTier | null>(null);
  return (
    <>
      <NetworkOptions onPick={setTarget} className={className} compact={compact} />
      <NetworkSwitchDialog target={target} onClose={() => setTarget(null)} />
    </>
  );
}
