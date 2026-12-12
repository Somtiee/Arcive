"use client";

import { useEffect, useRef } from "react";
import { useAccount, useChainId, useSwitchChain } from "wagmi";
import { toast } from "sonner";

import { getConfiguredArcChain } from "@/lib/arc/wagmi";

/**
 * Transparent component. When the user's Arc wallet connects on a chain other than the one
 * ARCIVE is configured for, this fires `switchChainAsync` automatically so the user does not
 * have to hunt for the Switch button. Behaviour:
 *
 * - Fires once per (address + wrong-chain) pair. If the user rejects or the chain is already
 *   added but wrong, the explicit Switch buttons in the UI still work.
 * - Fires only after wagmi has settled into `connected`.
 * - Shows a quiet toast while the wallet prompt is up, so the user knows what triggered it.
 *
 * The wallet prompt is always surfaced to the user by the wallet itself — this is a shortcut,
 * not a bypass.
 */
export function ArcAutoSwitch() {
  const { address, status } = useAccount();
  const chainId = useChainId();
  const { switchChainAsync } = useSwitchChain();
  const expected = getConfiguredArcChain();

  // One attempt per (address + wrong chain) combination.
  const triedRef = useRef<string | null>(null);

  useEffect(() => {
    if (status !== "connected" || !address) return;
    if (chainId === expected.id) return;

    const key = `${address.toLowerCase()}:${chainId}`;
    if (triedRef.current === key) return;
    triedRef.current = key;

    const toastId = toast.message(`Switching to ${expected.name}`, {
      description: "Approve the network change in your wallet.",
    });

    switchChainAsync({ chainId: expected.id })
      .then(() => {
        toast.dismiss(toastId);
      })
      .catch(() => {
        // The user rejected, or the wallet errored. The explicit Switch button is still visible.
        toast.dismiss(toastId);
      });
  }, [address, chainId, expected.id, expected.name, status, switchChainAsync]);

  return null;
}
