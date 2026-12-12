"use client";

import { toBase64 } from "@mysten/bcs";
import { WalletStandardSigner } from "@arcadiasystems/morse-sdk";
import { BrowserStoragePubkeyCache, DefaultSealAdapter } from "@arcadiasystems/morse-sdk";
import { useCurrentAccount, useSignPersonalMessage, useSignTransaction } from "@mysten/dapp-kit";
import { useCallback, useMemo } from "react";
import { useAccount } from "wagmi";

import { useActiveProfile } from "@/lib/profile/use-profile";
import { getSuiClient } from "@/lib/sui/client";

import { MorseStorageAdapter } from "./morse-adapter";
import { getStorageProfile } from "./profile";
import { StorageError } from "./errors";
import { checkReadiness } from "./readiness";
import { getSealSession, peekSealSession } from "./seal-session";
import { BytesSigningWalletAdapter } from "./wallet-adapter";
import { fetchBlobViaProxy } from "./walrus";

export type WalletPrompt = { action: string };

/**
 * Wires the connected wallets into the storage engine. Each wallet request is announced through
 * `onWalletPrompt` before the wallet opens, so the UI can say which approval it is waiting for.
 */
export function useStorageEngine() {
  const profile = getStorageProfile();
  const suiClient = getSuiClient();
  const account = useCurrentAccount();
  const arc = useAccount();
  const arcProfile = useActiveProfile();
  const { mutateAsync: signTransaction } = useSignTransaction();
  const { mutateAsync: signPersonalMessage } = useSignPersonalMessage();

  const readiness = useMemo(
    () =>
      checkReadiness({
        tier: profile.tier,
        walletChain: profile.walletChain,
        arcAddress: arc.address ?? null,
        arcChainId: arc.chainId,
        linkedSui: arcProfile?.linkedSui ?? null,
        suiAddress: account?.address ?? null,
        suiAccountChains: account?.chains ?? [],
      }),
    [profile, arc.address, arc.chainId, arcProfile?.linkedSui, account],
  );

  const createAdapter = useCallback(
    async (onWalletPrompt?: (prompt: WalletPrompt) => void) => {
      if (!account) throw new Error("Connect your Sui wallet first.");
      const chain = profile.walletChain;

      // Reads work for any connected Sui account, but nothing is signed for storage unless the
      // connected wallets pass every readiness check (linked + verified Sui, matching networks).
      const assertReady = () => {
        if (!readiness.ready) throw new StorageError("validation", readiness.issues[0]?.message ?? "Wallets are not ready.");
      };
      const signBuiltBytes = async (bytes: Uint8Array, action: string) => {
        assertReady();
        onWalletPrompt?.({ action });
        return signTransaction({ transaction: toBase64(bytes), account, chain });
      };
      const signPersonal = async (message: Uint8Array, action: string) => {
        assertReady();
        onWalletPrompt?.({ action });
        return signPersonalMessage({ message, account, chain });
      };

      // dapp-kit would build with JSON-RPC, which public fullnodes no longer serve: build over gRPC and
      // ask the wallet to sign the finished bytes only.
      const getWalrusSigner = () => WalletStandardSigner.fromAccountAsync(
        { address: account.address, publicKey: account.publicKey },
        {
          signTransaction: async ({ transaction }) => {
            transaction.setSenderIfNotSet(account.address);
            const bytes = await transaction.build({ client: suiClient });
            const { signature } = await signBuiltBytes(bytes, "Approve the Walrus storage registration");
            return { bytes: toBase64(bytes), signature };
          },
          signPersonalMessage: ({ message }) => signPersonal(message, "Confirm your wallet's public key"),
        },
        { pubkeyCache: new BrowserStoragePubkeyCache() },
      );

      return new MorseStorageAdapter({
        profile,
        suiClient,
        seal: profile.privateStorageSupported ? DefaultSealAdapter.fromMorseConfig(profile.morse, {}, suiClient) : null,
        getWalrusSigner,
        createWallet: ({ onSubmitted }) =>
          new BytesSigningWalletAdapter({
            address: account.address,
            client: suiClient,
            signBytes: (bytes) => signBuiltBytes(bytes, "Approve the Morse registration"),
            onSubmitted,
          }),
        fetchBlob: fetchBlobViaProxy,
      });
    },
    [account, profile, suiClient, readiness, signTransaction, signPersonalMessage],
  );

  /** A Seal session for decrypting, prompting the wallet once if there is none. */
  const sealSession = useCallback(
    async (onWalletPrompt?: (prompt: WalletPrompt) => void) => {
      if (!account) throw new Error("Connect your Sui wallet first.");
      return getSealSession({
        profile,
        address: account.address,
        suiClient,
        signPersonalMessage: (message) => {
          onWalletPrompt?.({ action: "Sign in to Seal to decrypt (no gas, valid 30 minutes)" });
          return signPersonalMessage({ message, account, chain: profile.walletChain });
        },
      });
    },
    [account, profile, suiClient, signPersonalMessage],
  );

  const hasSealSession = account ? peekSealSession(profile, account.address) !== null : false;

  return { profile, suiClient, account, arcAddress: arc.address ?? null, readiness, createAdapter, sealSession, hasSealSession };
}
