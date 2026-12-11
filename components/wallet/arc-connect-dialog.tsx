"use client";

import { AlertTriangle, Wallet } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { useAccount, useChainId, useConnect, useConnectors, useSwitchChain } from "wagmi";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ARC_SUPPORTED_CHAIN_IDS, getConfiguredArcChain } from "@/lib/arc/wagmi";
import { getNetworkConfig } from "@/lib/config/networks";
import { cn } from "@/lib/utils";

/**
 * Arc wallet connect dialog. Lists every injected EIP-1193 wallet the browser exposes
 * (MetaMask, Rabby, and any other compatible wallet), and surfaces wrong-network and
 * unsupported-network states honestly — chain switching is explicit and never silent.
 */
export function ArcConnectDialog({
  open,
  onOpenChange,
  onConnected,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConnected?: () => void;
}) {
  const connectors = useConnectors();
  const { connect, isPending, variables } = useConnect({
    mutation: {
      onSuccess: () => {
        toast.success("Arc wallet connected.");
        onConnected?.();
        onOpenChange(false);
      },
      onError: (error) => {
        toast.error(error.message || "Could not connect Arc wallet.");
      },
    },
  });

  // Prefer visible, unique entries. The injected() factory itself adds a generic "Injected" entry,
  // and metaMask() adds a MetaMask-specific one; some browsers expose both. We show every entry so
  // the user can pick the exact wallet (useful when Rabby and MetaMask are both installed).
  const items = useMemo(() => {
    const seen = new Set<string>();
    return connectors.filter((c) => {
      const key = `${c.id}:${c.name}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [connectors]);

  const pendingId = isPending ? (variables?.connector as { id?: string } | undefined)?.id : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Connect your Arc wallet</DialogTitle>
          <DialogDescription>
            ARCIVE uses your Arc EVM wallet as its primary identity. We never store seed phrases
            or private keys.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          {items.length === 0 ? (
            <div className="rounded-md border border-border bg-background p-4 text-sm text-muted-foreground">
              No EVM wallet detected. Install MetaMask or Rabby and refresh the page.
            </div>
          ) : (
            items.map((c) => {
              const icon = (c as { icon?: string }).icon;
              const isBusy = pendingId === c.id;
              return (
                <button
                  type="button"
                  key={`${c.id}-${c.name}`}
                  onClick={() => connect({ connector: c })}
                  disabled={isPending}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-md border border-border bg-background px-3 py-3 text-left text-sm transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60",
                  )}
                >
                  {icon ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={icon} alt="" className="h-7 w-7 rounded" />
                  ) : (
                    <span className="flex h-7 w-7 items-center justify-center rounded bg-primary/15 text-primary">
                      <Wallet className="h-4 w-4" />
                    </span>
                  )}
                  <span className="flex-1 font-medium text-foreground">{c.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {isBusy ? "Waiting…" : "Connect"}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <ArcNetworkNotice />
      </DialogContent>
    </Dialog>
  );
}

/**
 * Inline notice that appears inside the Arc connect dialog: shows the network the app expects,
 * and if the wallet is on an unsupported or wrong chain, offers an explicit switch button.
 */
export function ArcNetworkNotice({ className }: { className?: string }) {
  const { address, status } = useAccount();
  const chainId = useChainId();
  const { chains, switchChainAsync, isPending } = useSwitchChain();
  const expected = getConfiguredArcChain();
  const [busy, setBusy] = useState(false);

  if (status !== "connected" || !address) return null;

  const supported = ARC_SUPPORTED_CHAIN_IDS.has(chainId);
  const onExpected = chainId === expected.id;

  if (onExpected) {
    return (
      <div
        className={cn(
          "rounded-md border border-border bg-background p-3 text-xs text-muted-foreground",
          className,
        )}
      >
        Connected on <span className="font-medium text-foreground">{expected.name}</span>.
      </div>
    );
  }

  const unsupported = !supported;
  const chainName = chains.find((c) => c.id === chainId)?.name ?? `Chain ${chainId}`;

  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs text-warning",
        className,
      )}
    >
      <div className="flex items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="space-y-1">
          <div className="font-medium">
            {unsupported ? "Unsupported network" : "Wrong network"}
          </div>
          <div className="text-warning/90">
            Your wallet is on {chainName}. ARCIVE is configured for {expected.name}.
          </div>
        </div>
      </div>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="self-start border-warning/40 text-warning hover:bg-warning/15"
        disabled={busy || isPending}
        onClick={async () => {
          setBusy(true);
          try {
            await switchChainAsync({ chainId: expected.id });
          } catch (error) {
            const message = error instanceof Error ? error.message : "Chain switch rejected.";
            toast.error(message);
          } finally {
            setBusy(false);
          }
        }}
      >
        Switch to {expected.name}
      </Button>
      <p className="text-[11px] text-warning/80">
        ARCIVE never switches networks silently. Confirm the change in your wallet.
      </p>
    </div>
  );
}

export function UnsupportedNetworkBanner() {
  const { status } = useAccount();
  const chainId = useChainId();
  const expected = getConfiguredArcChain();
  if (status !== "connected") return null;
  if (chainId === expected.id) return null;
  const supported = ARC_SUPPORTED_CHAIN_IDS.has(chainId);
  const networkConfig = getNetworkConfig();
  return (
    <div className="flex items-center gap-2 border-b border-warning/30 bg-warning/10 px-4 py-2 text-xs text-warning">
      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
      <span>
        {supported
          ? `Arc wallet is on a different Arc network than ARCIVE (${networkConfig.label}). Switch to ${expected.name} to continue.`
          : `Arc wallet is on an unsupported chain. Switch to ${expected.name} to continue.`}
      </span>
    </div>
  );
}

/** The small Dialog footer is intentionally omitted; the caller manages the modal lifecycle. */
export function _DialogFooterPlaceholder() {
  return <DialogFooter />;
}
