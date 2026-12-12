"use client";

import { useEffect } from "react";
import { useAccount, useSignMessage } from "wagmi";

import { registerArciveKeyWallet, setArcSigner } from "@/lib/sui/arcive-key-wallet";

registerArciveKeyWallet();

/** Hands the connected Arc wallet to the ARCIVE key, so connecting it can ask for the key signature. */
export function ArciveKeyBridge() {
  const { address, status } = useAccount();
  const { signMessageAsync } = useSignMessage();

  useEffect(() => {
    setArcSigner(
      status === "connected" && address ? { address, signMessage: (message) => signMessageAsync({ message, account: address }) } : null,
    );
  }, [address, status, signMessageAsync]);

  return null;
}
