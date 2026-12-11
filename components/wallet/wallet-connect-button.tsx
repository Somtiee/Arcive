"use client";

import { ConnectModal, useCurrentAccount, useDisconnectWallet } from "@mysten/dapp-kit";
import { Copy, LogOut, User, Wallet } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { shortenAddress } from "@/lib/utils";

export function WalletConnectButton() {
  const account = useCurrentAccount();
  const { mutate: disconnect, isPending } = useDisconnectWallet();
  const [copying, setCopying] = useState(false);

  const address = account?.address;
  const copyAddress = useCallback(async () => {
    if (!address || copying) return;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(address);
      toast.success("Wallet address copied.");
    } catch {
      toast.error("Could not copy address.");
    } finally {
      setCopying(false);
    }
  }, [address, copying]);

  if (!account) {
    return (
      <ConnectModal
        trigger={
          <Button type="button" size="sm" className="shrink-0">
            <Wallet className="h-4 w-4" />
            <span className="hidden sm:inline">Connect wallet</span>
            <span className="sm:hidden">Connect</span>
          </Button>
        }
      />
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex max-w-full items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 text-sm font-medium text-foreground transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Wallet ${account.address}`}
          title={account.address}
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
            <User className="h-3.5 w-3.5" />
          </span>
          <span className="truncate font-mono text-xs">{shortenAddress(account.address)}</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Connected wallet</DropdownMenuLabel>
        <div className="px-2 pb-2 text-[11px] text-muted-foreground font-mono break-all">{account.address}</div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void copyAddress()} disabled={copying}>
          <Copy className="mr-2 h-4 w-4" /> Copy address
        </DropdownMenuItem>
        <DropdownMenuItem destructive disabled={isPending} onSelect={() => disconnect()}>
          <LogOut className="mr-2 h-4 w-4" /> Disconnect
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

