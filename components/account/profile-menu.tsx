"use client";

import { useCurrentAccount, useDisconnectWallet } from "@mysten/dapp-kit";
import {
  AlertTriangle,
  Check,
  Copy,
  LogOut,
  Pencil,
  ShieldCheck,
  ShieldOff,
  User,
  UserCircle,
  Wallet,
  Repeat,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { useAccount, useChainId, useDisconnect, useSwitchChain } from "wagmi";

import { ArcConnectDialog } from "@/components/wallet/arc-connect-dialog";
import { EditProfileDialog } from "@/components/account/edit-profile-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { ARC_SUPPORTED_CHAIN_IDS, getConfiguredArcChain } from "@/lib/arc/wagmi";
import { getNetworkConfig } from "@/lib/config/networks";
import { useProfileStore } from "@/lib/profile/store";
import { useActiveProfile } from "@/lib/profile/use-profile";
import { identiconDataUri } from "@/lib/profile/identicon";
import { shortenAddress } from "@/lib/utils";

/**
 * Unified account button and menu.
 *   - Not connected on Arc: shows the Arc Connect dialog trigger (primary identity).
 *   - Connected on Arc: shows a dropdown with Arc + Sui identities, network info and actions.
 *
 * The Sui wallet is a secondary linked identity; it is shown whenever the user has one, and
 * actions for linking, switching and unlinking are kept distinct from the Arc ones.
 */
export function ProfileMenu() {
  const { address: arcAddress, status: arcStatus } = useAccount();
  const arcChainId = useChainId();
  const expected = getConfiguredArcChain();

  const sui = useCurrentAccount();
  const profile = useActiveProfile();

  const { disconnect: disconnectArc } = useDisconnect();
  const { mutate: disconnectSui } = useDisconnectWallet();
  const { switchChainAsync } = useSwitchChain();
  const setLinkedSui = useProfileStore((s) => s.setLinkedSui);

  const [connectOpen, setConnectOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const copy = useCallback((label: string, value: string) => {
    void navigator.clipboard
      .writeText(value)
      .then(() => toast.success(`${label} copied.`))
      .catch(() => toast.error(`Could not copy ${label.toLowerCase()}.`));
  }, []);

  if (arcStatus !== "connected" || !arcAddress) {
    return (
      <>
        <Button type="button" size="sm" className="shrink-0" onClick={() => setConnectOpen(true)}>
          <Wallet className="h-4 w-4" />
          <span className="hidden sm:inline">Connect Arc wallet</span>
          <span className="sm:hidden">Connect</span>
        </Button>
        <ArcConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
      </>
    );
  }

  const onExpected = arcChainId === expected.id;
  const supported = ARC_SUPPORTED_CHAIN_IDS.has(arcChainId);
  const avatar = profile?.avatar || identiconDataUri(arcAddress);
  const displayName = profile?.displayName?.trim() || shortenAddress(arcAddress);
  const network = getNetworkConfig();
  const suiLinked = profile?.linkedSui;
  const currentSuiMatchesLinked = sui && suiLinked && sui.address === suiLinked.address;

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="group inline-flex max-w-full items-center gap-2 rounded-md border border-border bg-surface px-2 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={`Account menu for ${displayName}`}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={avatar} alt="" className="h-6 w-6 shrink-0 rounded-full" />
            <span className="hidden min-w-0 truncate pr-1 sm:inline">{displayName}</span>
            {!onExpected ? (
              <AlertTriangle className="h-3.5 w-3.5 text-warning" aria-label="Wrong network" />
            ) : null}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-80">
          <div className="flex items-center gap-3 px-2 py-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={avatar} alt="" className="h-10 w-10 rounded-full" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-foreground">{displayName}</div>
              <div className="truncate font-mono text-[11px] text-muted-foreground">{arcAddress}</div>
            </div>
          </div>
          <DropdownMenuSeparator />

          <DropdownMenuLabel className="flex items-center justify-between">
            <span>Arc identity</span>
            <span
              className={
                "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider " +
                (onExpected
                  ? "bg-success/15 text-success"
                  : supported
                  ? "bg-warning/15 text-warning"
                  : "bg-destructive/15 text-destructive")
              }
            >
              {onExpected ? expected.name : supported ? "Wrong Arc network" : "Unsupported"}
            </span>
          </DropdownMenuLabel>
          <div className="px-2 pb-1 text-[11px] text-muted-foreground">
            <div className="font-mono break-all">{arcAddress}</div>
            <div className="mt-1">
              Chain {arcChainId}
              {onExpected ? " · active" : ` · expected ${expected.id}`}
            </div>
          </div>
          <DropdownMenuItem onSelect={() => copy("Arc address", arcAddress)}>
            <Copy className="mr-2 h-4 w-4" /> Copy Arc address
          </DropdownMenuItem>
          {!onExpected ? (
            <DropdownMenuItem
              onSelect={async () => {
                try {
                  await switchChainAsync({ chainId: expected.id });
                } catch (error) {
                  toast.error(error instanceof Error ? error.message : "Chain switch rejected.");
                }
              }}
            >
              <Repeat className="mr-2 h-4 w-4" /> Switch to {expected.name}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={() => setConnectOpen(true)}>
            <Wallet className="mr-2 h-4 w-4" /> Change Arc wallet
          </DropdownMenuItem>

          <DropdownMenuSeparator />
          <DropdownMenuLabel className="flex items-center justify-between">
            <span>Sui identity</span>
            {suiLinked?.verified && currentSuiMatchesLinked ? (
              <span className="rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-success">
                Linked
              </span>
            ) : suiLinked ? (
              <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-warning">
                Reconnect
              </span>
            ) : (
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                Not linked
              </span>
            )}
          </DropdownMenuLabel>
          <div className="px-2 pb-1 text-[11px] text-muted-foreground">
            {suiLinked ? (
              <>
                <div className="font-mono break-all">{suiLinked.address}</div>
                <div className="mt-1 capitalize">Sui {suiLinked.tier} · {network.sui.tier}</div>
              </>
            ) : (
              <div>
                Required for Walrus storage, Morse operations, and Seal encryption/decryption.
              </div>
            )}
          </div>
          {suiLinked ? (
            <DropdownMenuItem onSelect={() => copy("Sui address", suiLinked.address)}>
              <Copy className="mr-2 h-4 w-4" /> Copy Sui address
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem asChild>
            <Link href="/onboarding?step=sui">
              {suiLinked ? (
                <>
                  <Repeat className="mr-2 h-4 w-4" /> Change Sui wallet
                </>
              ) : (
                <>
                  <ShieldCheck className="mr-2 h-4 w-4" /> Link Sui wallet
                </>
              )}
            </Link>
          </DropdownMenuItem>
          {sui ? (
            <DropdownMenuItem
              onSelect={() => {
                disconnectSui();
                if (suiLinked) setLinkedSui(null);
              }}
            >
              <ShieldOff className="mr-2 h-4 w-4" /> Disconnect Sui wallet
            </DropdownMenuItem>
          ) : null}

          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setEditOpen(true)}>
            <Pencil className="mr-2 h-4 w-4" /> Edit profile
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/dashboard?view=settings">
              <UserCircle className="mr-2 h-4 w-4" /> View profile &amp; settings
            </Link>
          </DropdownMenuItem>

          <DropdownMenuSeparator />
          <DropdownMenuItem
            destructive
            onSelect={() => {
              if (sui) disconnectSui();
              disconnectArc();
              toast.success("Disconnected.");
            }}
          >
            <LogOut className="mr-2 h-4 w-4" /> Disconnect wallets
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <ArcConnectDialog open={connectOpen} onOpenChange={setConnectOpen} />
      <EditProfileDialog key={editOpen ? "open" : "closed"} open={editOpen} onOpenChange={setEditOpen} />
    </>
  );
}

export function _MenuIcons() {
  // Keeps lucide import list tree-shakeable without unused warnings.
  return <Check className="hidden" aria-hidden />;
}

export function _ProfileMenuAvatarFallback() {
  return <User className="h-4 w-4" />;
}
