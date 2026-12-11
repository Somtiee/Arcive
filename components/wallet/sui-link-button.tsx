"use client";

import { ConnectModal, useCurrentAccount, useDisconnectWallet, useSignPersonalMessage } from "@mysten/dapp-kit";
import { ShieldCheck, ShieldOff, Wallet } from "lucide-react";
import { useCallback, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useActiveProfile } from "@/lib/profile/use-profile";
import { useProfileStore } from "@/lib/profile/store";
import { getNetworkConfig } from "@/lib/config/networks";
import { buildLinkChallenge, verifyLinkChallenge, SuiLinkVerificationError } from "@/lib/sui/link-identity";

/**
 * Link-or-verify button for the Sui wallet. Builds a nonce challenge, asks the connected Sui
 * wallet to sign it, verifies the signature, then persists the linked identity on the active
 * Arc profile. Knowing an address is never treated as proof of control.
 */
export function SuiLinkButton({ onLinked }: { onLinked?: () => void }) {
  const current = useCurrentAccount();
  const profile = useActiveProfile();
  const setLinkedSui = useProfileStore((s) => s.setLinkedSui);
  const { mutateAsync: signPersonalMessage } = useSignPersonalMessage();
  const [busy, setBusy] = useState(false);

  const sameAsLinked = profile?.linkedSui?.address === current?.address;

  const link = useCallback(async () => {
    if (!profile || !current) return;
    setBusy(true);
    try {
      const challenge = buildLinkChallenge(profile.arcCaip10, current.address);
      const result = await signPersonalMessage({ message: challenge.bytes });
      await verifyLinkChallenge(challenge, result.signature, current.address);
      setLinkedSui({
        address: current.address,
        tier: getNetworkConfig().sui.tier,
        linkedAt: Date.now(),
        verified: true,
      });
      toast.success("Sui wallet linked and verified.");
      onLinked?.();
    } catch (error) {
      if (error instanceof SuiLinkVerificationError) {
        toast.error(error.message);
      } else if (error instanceof Error && /reject|denied|cancel/i.test(error.message)) {
        toast.error("Sui wallet signature was cancelled.");
      } else {
        toast.error(error instanceof Error ? error.message : "Could not link Sui wallet.");
      }
    } finally {
      setBusy(false);
    }
  }, [current, profile, signPersonalMessage, setLinkedSui, onLinked]);

  if (!profile) return null;
  if (!current) {
    return (
      <ConnectModal
        trigger={
          <Button type="button" variant="outline">
            <Wallet className="h-4 w-4" /> Connect Sui wallet
          </Button>
        }
      />
    );
  }

  if (sameAsLinked && profile.linkedSui?.verified) {
    return (
      <div className="flex flex-wrap items-center gap-3 rounded-md border border-success/30 bg-success/10 p-3 text-sm text-success">
        <ShieldCheck className="h-4 w-4" />
        <span>
          Sui wallet linked and verified. Storage, Walrus and Seal operations can authorize
          against this address.
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <Button type="button" onClick={() => void link()} disabled={busy}>
        <ShieldCheck className="h-4 w-4" />
        {busy ? "Waiting for signature…" : "Verify and link Sui wallet"}
      </Button>
      <p className="text-xs text-muted-foreground">
        Signing proves you control this Sui address. No transaction is submitted.
      </p>
    </div>
  );
}

export function SuiDisconnectAndUnlink({ onUnlinked }: { onUnlinked?: () => void }) {
  const current = useCurrentAccount();
  const { mutate: disconnect } = useDisconnectWallet();
  const setLinkedSui = useProfileStore((s) => s.setLinkedSui);
  if (!current) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      onClick={() => {
        disconnect();
        setLinkedSui(null);
        onUnlinked?.();
      }}
    >
      <ShieldOff className="h-4 w-4" /> Unlink Sui wallet
    </Button>
  );
}
