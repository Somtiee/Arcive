"use client";

import type { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";
import { fromBase64 } from "@mysten/sui/utils";
import type { Address, Hex } from "viem";

import { getNetworkConfig } from "@/lib/config/networks";
import {
  ARCIVE_KEY_WALLET_NAME,
  ArciveKeyError,
  MAX_KEY_NUMBER,
  arciveKeyMessage,
  deriveArciveKey,
  keypairFromSignature,
} from "@/lib/sui/arcive-key";
import { getSuiClient } from "@/lib/sui/client";
import { listOwnedObjectRows, querySentTransactionEvents } from "@/lib/sui/queries";

/**
 * The ARCIVE key as a Wallet Standard Sui wallet, so dapp-kit lists it beside Slush and Backpack and every
 * existing signing path (uploads, sharing, access claims, the Sui link) works unchanged.
 *
 * The key belongs to the Arc account, not to a browser: any browser where the same Arc wallet signs the
 * ARCIVE key message gets the same keys. Nothing secret is stored permanently. The signature is kept in
 * this tab's sessionStorage so a reload does not ask again; closing the tab forgets it.
 *
 * Keys are numbered. Replacing a key (see arcive-key-rotation.ts) moves everything to the next number. The
 * current number is found on chain (the highest-numbered key that has ever held or sent anything) and
 * also remembered in this browser, so a retired key is never picked up again by mistake.
 */

type ArcSigner = { address: Address; signMessage: (message: string) => Promise<Hex> };

export type ArciveKeyState = {
  /** Arc account the loaded key belongs to. */
  arcAddress: Address | null;
  /** The ARCIVE key's Sui address, when loaded. */
  suiAddress: string | null;
  /** Number of the loaded key (1 for the first key). */
  keyNumber: number | null;
  /** Connected as the active Sui wallet. */
  connected: boolean;
  /** An Arc wallet is available to create the key. */
  arcReady: boolean;
  /** The connected Arc account chose the ARCIVE key before (in this browser). */
  remembered: boolean;
};

const SIGNATURE_PREFIX = "arcive:key:signature:";
const ADDRESS_PREFIX = "arcive:key:address:";
const NUMBER_PREFIX = "arcive:key:number:";
const USE_PREFIX = "arcive:key:use:";

let arcSigner: ArcSigner | null = null;
let signature: Hex | null = null;
let keypair: Ed25519Keypair | null = null;
let keyNumber: number | null = null;
let keyOwner: Address | null = null;
let connected = false;
const SERVER_STATE: ArciveKeyState = {
  arcAddress: null,
  suiAddress: null,
  keyNumber: null,
  connected: false,
  arcReady: false,
  remembered: false,
};
let state: ArciveKeyState = SERVER_STATE;
const stateListeners = new Set<() => void>();
const walletListeners = new Set<(event: { accounts: readonly unknown[] }) => void>();

const lower = (address: string) => address.toLowerCase();
const local = () => (typeof window === "undefined" ? null : window.localStorage);
const session = () => (typeof window === "undefined" ? null : window.sessionStorage);

function publish() {
  state = {
    arcAddress: keyOwner,
    suiAddress: keypair ? keypair.toSuiAddress() : null,
    keyNumber,
    connected,
    arcReady: !!arcSigner,
    remembered: !!arcSigner && local()?.getItem(USE_PREFIX + lower(arcSigner.address)) === "1",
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

export function getArciveKeyServerState(): ArciveKeyState {
  return SERVER_STATE;
}

function clearLoaded() {
  signature = null;
  keypair = null;
  keyNumber = null;
  keyOwner = null;
  connected = false;
}

/** Called by the Arc bridge whenever the connected Arc account changes. */
export function setArcSigner(signer: ArcSigner | null) {
  const changed = (signer ? lower(signer.address) : null) !== (keyOwner ? lower(keyOwner) : null);
  arcSigner = signer;
  // A key belongs to one Arc account: never sign for another account with it.
  if (keypair && changed) clearLoaded();
  publish();
}

/** The loaded key as a Sui private key string (suiprivkey1…), for import into another Sui wallet. */
export function exportArciveKey(): string | null {
  return keypair ? keypair.getSecretKey() : null;
}

/** The loaded key and the next key, for replacing a key. Null when no key is loaded. */
export function getKeysForReplacement(): {
  current: Ed25519Keypair;
  currentNumber: number;
  next: Ed25519Keypair;
  nextNumber: number;
} | null {
  if (!signature || !keypair || !keyNumber) return null;
  if (keyNumber >= MAX_KEY_NUMBER) throw new ArciveKeyError("This Arc account has used every ARCIVE key number.");
  return { current: keypair, currentNumber: keyNumber, next: keypairFromSignature(signature, keyNumber + 1), nextNumber: keyNumber + 1 };
}

/** Addresses of the ARCIVE keys before the loaded one, when `suiAddress` is the loaded key. */
export function earlierArciveKeyAddresses(suiAddress: string): string[] {
  if (!signature || !keypair || !keyNumber || lower(keypair.toSuiAddress()) !== lower(suiAddress)) return [];
  const sig = signature;
  return Array.from({ length: keyNumber - 1 }, (_, i) => keypairFromSignature(sig, i + 1).toSuiAddress());
}

/** Switches the wallet to key `number` (after a replacement) and remembers it in this browser. */
export function activateKeyNumber(number: number) {
  if (!signature || !keyOwner) throw new ArciveKeyError("The ARCIVE key is not loaded.");
  keypair = keypairFromSignature(signature, number);
  keyNumber = number;
  rememberNumber(keyOwner, number);
  publish();
}

/**
 * Unlinks the ARCIVE key in this browser: disconnects it, forgets the signature and stops reconnecting it
 * automatically. The Arc wallet can always recreate the same key, so this does not destroy it. To stop a
 * compromised key from being used again, replace it instead.
 */
export function unlinkArciveKey() {
  const owner = keyOwner ?? arcSigner?.address ?? null;
  if (owner) {
    session()?.removeItem(SIGNATURE_PREFIX + lower(owner));
    local()?.removeItem(USE_PREFIX + lower(owner));
  }
  clearLoaded();
  publish();
}

function rememberNumber(owner: Address, number: number) {
  const key = NUMBER_PREFIX + lower(owner);
  const known = Number(local()?.getItem(key) ?? "1") || 1;
  if (number > known) local()?.setItem(key, String(number));
}

/** Has this address ever held an object or sent a transaction on the active network? */
async function hasFootprint(address: string): Promise<boolean> {
  const [owned, sent] = await Promise.all([
    listOwnedObjectRows(address, { limit: 1 }),
    querySentTransactionEvents(address, { limit: 1 }),
  ]);
  return owned.data.length > 0 || sent.data.length > 0;
}

/** The current key number: the highest one in use on chain, and never lower than this browser last used. */
async function findCurrentNumber(owner: Address, sig: Hex): Promise<number> {
  const remembered = Number(local()?.getItem(NUMBER_PREFIX + lower(owner)) ?? "1") || 1;
  let number = Math.max(1, Math.min(MAX_KEY_NUMBER, remembered));
  try {
    while (number < MAX_KEY_NUMBER && (await hasFootprint(keypairFromSignature(sig, number + 1).toSuiAddress()))) {
      number += 1;
    }
  } catch {
    // Chain lookup failed: keep the number this browser knows. Replacing a key always records it here.
  }
  return number;
}

async function loadKey(): Promise<Ed25519Keypair> {
  if (!arcSigner) throw new ArciveKeyError("Connect your Arc wallet first: the ARCIVE key is created from it.");
  const owner = arcSigner.address;
  if (keypair && keyOwner && lower(keyOwner) === lower(owner)) return keypair;

  let sig = (session()?.getItem(SIGNATURE_PREFIX + lower(owner)) as Hex | null) ?? null;
  if (!sig) {
    sig = await arcSigner.signMessage(arciveKeyMessage(owner));
    const first = await deriveArciveKey(owner, sig);
    // The same Arc account must always give the same keys. If a wallet ever signs differently, stop rather
    // than silently switching the user to new, empty Sui addresses.
    const known = local()?.getItem(ADDRESS_PREFIX + lower(owner));
    if (known && known !== first.toSuiAddress()) {
      throw new ArciveKeyError(
        `Your Arc wallet signed differently than before, so these are not your usual ARCIVE keys (${known.slice(0, 10)}…). Nothing was changed.`,
      );
    }
    local()?.setItem(ADDRESS_PREFIX + lower(owner), first.toSuiAddress());
    session()?.setItem(SIGNATURE_PREFIX + lower(owner), sig);
  }
  const number = await findCurrentNumber(owner, sig);
  signature = sig;
  keyNumber = number;
  keypair = keypairFromSignature(sig, number);
  keyOwner = owner;
  rememberNumber(owner, number);
  local()?.setItem(USE_PREFIX + lower(owner), "1");
  return keypair;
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
    label: keyNumber && keyNumber > 1 ? `ARCIVE key #${keyNumber}` : "ARCIVE key",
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
