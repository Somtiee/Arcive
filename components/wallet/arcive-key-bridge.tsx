"use client";

import { useConnectWallet, useCurrentWallet, useWallets } from "@mysten/dapp-kit";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useAccount, useSignMessage } from "wagmi";

import { ARCIVE_KEY_WALLET_NAME } from "@/lib/sui/arcive-key";
import {
  getArciveKeyServerState,
  getArciveKeyState,
  registerArciveKeyWallet,
  setArcSigner,
  subscribeArciveKey,
} from "@/lib/sui/arcive-key-wallet";

registerArciveKeyWallet();

/**
 * Hands the connected Arc wallet to the ARCIVE key, and reconnects the ARCIVE key whenever an Arc account
 * that chose it is connected: the key follows the Arc wallet, not the browser. Reconnecting asks the Arc
 * wallet for the key signature once per tab.
 */
export function ArciveKeyBridge() {
  const { address, status } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const key = useSyncExternalStore(subscribeArciveKey, getArciveKeyState, getArciveKeyServerState);
  const { isDisconnected } = useCurrentWallet();
  const wallets = useWallets();
  const { mutate: connect } = useConnectWallet();
  const attempted = useRef<string | null>(null);

  useEffect(() => {
    setArcSigner(
      status === "connected" && address ? { address, signMessage: (message) => signMessageAsync({ message, account: address }) } : null,
    );
  }, [address, status, signMessageAsync]);

  useEffect(() => {
    if (!address || !key.arcReady || !key.remembered || !isDisconnected) return;
    if (attempted.current === address.toLowerCase()) return;
    const arciveWallet = wallets.find((w) => w.name === ARCIVE_KEY_WALLET_NAME);
    if (!arciveWallet) return;
    attempted.current = address.toLowerCase();
    connect(
      { wallet: arciveWallet },
      { onError: (error) => toast.error(`ARCIVE key not unlocked: ${error instanceof Error ? error.message : String(error)}`) },
    );
  }, [address, key.arcReady, key.remembered, isDisconnected, wallets, connect]);

  return null;
}
