"use client";

import type { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";
import { fromBase64 } from "@mysten/sui/utils";
import type { Address, Hex } from "viem";

import { getNetworkConfig } from "@/lib/config/networks";
import { ARCIVE_KEY_WALLET_NAME, ArciveKeyError, arciveKeyMessage, deriveArciveKey } from "@/lib/sui/arcive-key";
import { getSuiClient } from "@/lib/sui/client";

/**
 * The ARCIVE key as a Wallet Standard Sui wallet, so dapp-kit lists it beside Slush and Backpack and every
 * existing signing path (uploads, sharing, access claims, the Sui link) works unchanged.
 *
 * Connecting asks the connected Arc wallet to sign the ARCIVE key message (see lib/sui/arcive-key.ts). The
 * derived key is kept in memory and in this tab's sessionStorage only, so a reload in the same tab does not
 * ask again, and closing the tab forgets it.
 */

type ArcSigner = { address: Address; signMessage: (message: string) => Promise<Hex> };

export type ArciveKeyState = {
  /** Arc account the key belongs to, when one is loaded. */
  arcAddress: Address | null;
  /** The ARCIVE key's Sui address, when loaded. */
  suiAddress: string | null;
  /** Connected as the active Sui wallet. */
  connected: boolean;
  /** An Arc wallet is available to create the key. */
  arcReady: boolean;
};

const SESSION_PREFIX = "arcive:key:session:";
const ADDRESS_PREFIX = "arcive:key:address:";

let arcSigner: ArcSigner | null = null;
let keypair: Ed25519Keypair | null = null;
let keyOwner: Address | null = null;
let connected = false;
let state: ArciveKeyState = { arcAddress: null, suiAddress: null, connected: false, arcReady: false };
const stateListeners = new Set<() => void>();
const walletListeners = new Set<(event: { accounts: readonly unknown[] }) => void>();

function publish() {
  state = {
    arcAddress: keyOwner,
    suiAddress: keypair ? keypair.toSuiAddress() : null,
    connected,
    arcReady: !!arcSigner,
  };
  for (const fn of stateListeners) fn();
  for (const fn of walletListeners) fn({ accounts: wallet.accounts });
}

export function subscribeArciveKey(fn: () => void) {
  stateListeners.add(fn);
  return () => stateListeners.delete(fn);
}

export function getArciveKeyState(): ArciveKeyState {
  return state;
}

const SERVER_STATE: ArciveKeyState = { arcAddress: null, suiAddress: null, connected: false, arcReady: false };
export function getArciveKeyServerState(): ArciveKeyState {
  return SERVER_STATE;
}

/** Called by the Arc bridge whenever the connected Arc account changes. */
export function setArcSigner(signer: ArcSigner | null) {
  const changed = (signer?.address.toLowerCase() ?? null) !== (keyOwner?.toLowerCase() ?? null);
  arcSigner = signer;
  if (keypair && changed) {
    // The key belongs to another Arc account: never sign for the new one with it.
    keypair = null;
    keyOwner = null;
    connected = false;
  }
  publish();
}

/** The key as a Sui private key string (suiprivkey1…), for import into another Sui wallet. */
export function exportArciveKey(): string | null {
  return keypair ? keypair.getSecretKey() : null;
}

/** Forgets the key in this tab. The same Arc account can recreate it at any time. */
export function forgetArciveKey() {
  if (keyOwner) sessionStorage.removeItem(SESSION_PREFIX + keyOwner.toLowerCase());
  keypair = null;
  keyOwner = null;
  connected = false;
  publish();
}

async function loadKey(): Promise<Ed25519Keypair> {
  if (!arcSigner) throw new ArciveKeyError("Connect your Arc wallet first: the ARCIVE key is created from it.");
  const owner = arcSigner.address;
  if (keypair && keyOwner?.toLowerCase() === owner.toLowerCase()) return keypair;

  const { Ed25519Keypair } = await import("@mysten/sui/keypairs/ed25519");
  const cached = sessionStorage.getItem(SESSION_PREFIX + owner.toLowerCase());
  let next: Ed25519Keypair;
  if (cached) {
    next = Ed25519Keypair.fromSecretKey(cached);
  } else {
    const signature = await arcSigner.signMessage(arciveKeyMessage(owner));
    next = await deriveArciveKey(owner, signature);
    // The same Arc account must always give the same key. If a wallet ever signs differently, stop rather
    // than silently switching the user to a new, empty Sui address.
    const known = localStorage.getItem(ADDRESS_PREFIX + owner.toLowerCase());
    if (known && known !== next.toSuiAddress()) {
      throw new ArciveKeyError(
        `Your Arc wallet signed differently than before, so this is not your usual ARCIVE key (${known.slice(0, 10)}…). Nothing was changed.`,
      );
    }
    localStorage.setItem(ADDRESS_PREFIX + owner.toLowerCase(), next.toSuiAddress());
    sessionStorage.setItem(SESSION_PREFIX + owner.toLowerCase(), next.getSecretKey());
  }
  keypair = next;
  keyOwner = owner;
  return next;
}

function activeChain() {
  return getNetworkConfig().sui.walletChain;
}

function account() {
  if (!keypair) return null;
  return Object.freeze({
    address: keypair.toSuiAddress(),
    publicKey: keypair.getPublicKey().toRawBytes(),
    chains: ["sui:mainnet", "sui:testnet"] as const,
    features: ["sui:signTransaction", "sui:signPersonalMessage"] as const,
    label: "ARCIVE key",
    icon: ICON,
  });
}

function requireKey(): Ed25519Keypair {
  if (!connected || !keypair) throw new ArciveKeyError("The ARCIVE key is not connected.");
  return keypair;
}

const ICON =
  "data:image/svg+xml;base64," +
  (typeof btoa === "function"
    ? btoa(
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#141824"/><circle cx="13" cy="16" r="5.2" fill="none" stroke="#8b7cf6" stroke-width="2.6"/><path d="M18 16h8m-3 0v4m-3-4v3" fill="none" stroke="#8b7cf6" stroke-width="2.6" stroke-linecap="round"/></svg>',
      )
    : "");

const wallet = {
  version: "1.0.0" as const,
  name: ARCIVE_KEY_WALLET_NAME,
  icon: ICON as `data:image/svg+xml;base64,${string}`,
  chains: ["sui:mainnet", "sui:testnet"] as const,
  get accounts() {
    const a = connected ? account() : null;
    return a ? [a] : [];
  },
  features: {
    "standard:connect": {
      version: "1.0.0",
      connect: async () => {
        await loadKey();
        connected = true;
        publish();
        return { accounts: wallet.accounts };
      },
    },
    "standard:disconnect": {
      version: "1.0.0",
      disconnect: async () => {
        connected = false;
        publish();
      },
    },
    "standard:events": {
      version: "1.0.0",
      on: (_event: "change", listener: (event: { accounts: readonly unknown[] }) => void) => {
        walletListeners.add(listener);
        return () => walletListeners.delete(listener);
      },
    },
    "sui:signTransaction": {
      version: "2.0.0",
      signTransaction: async ({ transaction, chain }: { transaction: { toJSON(): Promise<string> }; chain?: string }) => {
        const key = requireKey();
        if (chain && chain !== activeChain()) throw new ArciveKeyError(`ARCIVE is on ${activeChain()}, not ${chain}.`);
        const json = await transaction.toJSON();
        let bytes: Uint8Array;
        try {
          bytes = fromBase64(json);
          Transaction.from(bytes); // finished TransactionData bytes, as the app sends them
        } catch {
          const tx = Transaction.from(json);
          tx.setSenderIfNotSet(key.toSuiAddress());
          bytes = await tx.build({ client: getSuiClient() });
        }
        return key.signTransaction(bytes);
      },
    },
    "sui:signPersonalMessage": {
      version: "1.1.0",
      signPersonalMessage: async ({ message }: { message: Uint8Array }) => requireKey().signPersonalMessage(message),
    },
  },
};

let registered = false;

/** Registers the ARCIVE key with the Wallet Standard registry (browser only, once). */
export function registerArciveKeyWallet() {
  if (registered || typeof window === "undefined") return;
  registered = true;
  const register = (api: { register: (w: typeof wallet) => unknown }) => api.register(wallet);
  try {
    window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: register }));
  } catch {
    /* registry not present yet: handled by app-ready below */
  }
  window.addEventListener("wallet-standard:app-ready", ((event: CustomEvent) => register(event.detail)) as EventListener);
}
