import { toHex } from "@mysten/bcs";
import { isValidSuiAddress } from "@mysten/sui/utils";

import { fetchEncryptedBlob } from "./walrus-read";

/**
 * Client-side file encryption (the scheme inherited from DecenDrive).
 *
 * Every file is AES-256-GCM encrypted in the browser with a single key per wallet:
 * key = SHA-256(wallet signature over a fixed message). The payload is `iv(12) || ciphertext`.
 *
 * SECURITY: this scheme is NOT safe for private storage, and must be replaced before ARCIVE ships.
 * See docs/SECURITY-FINDINGS.md. In short:
 *   1. `keyHashHex` is the hex of the key itself, not a hash, and it is written on-chain (File object,
 *      ShareInvitation object and Walrus blob attributes), so anyone can decrypt any file.
 *   2. Share key-wrapping derives its wrapping key from public values (owner, recipient, blob ID).
 *   3. One key per wallet means a single leak exposes every file the wallet ever uploaded.
 * This module keeps the existing behaviour so current files stay readable until a migration exists.
 *
 * Seal is NOT used. DecenDrive contained an unfinished Seal branch (package 0x1, and no Seal decrypt
 * path); it was removed because enabling it would have produced files the app could not decrypt.
 */

export type WalletEncryptionSigner = (message: Uint8Array) => Promise<Uint8Array>;

export type EncryptedFilePayload = {
  encryptedBlob: Uint8Array;
  /** Hex of the AES key (see SECURITY above). Kept for compatibility with existing on-chain records. */
  keyHashHex: string;
  mode: "wallet-key";
};

type DerivedWalletEncryptionKey = {
  keyBytes: Uint8Array<ArrayBuffer>;
  keyHashHex: string;
};

const IV_LENGTH = 12;
const GCM_TAG_LENGTH = 16;

/** Bytes the encrypted payload adds to a file: the IV prefix plus the AES-GCM tag. */
export const ENCRYPTED_PAYLOAD_OVERHEAD_BYTES = IV_LENGTH + GCM_TAG_LENGTH;

const derivedEncryptionKeyCache = new Map<string, Promise<DerivedWalletEncryptionKey>>();

export function clearWalletEncryptionKeyCache(ownerAddress?: string) {
  if (ownerAddress) {
    derivedEncryptionKeyCache.delete(ownerAddress.toLowerCase());
    return;
  }
  derivedEncryptionKeyCache.clear();
}

async function deriveWalletEncryptionKeyOnce(
  ownerAddress: string,
  signer: WalletEncryptionSigner,
): Promise<DerivedWalletEncryptionKey> {
  // The message must stay byte-identical, or existing files become undecryptable.
  const message = new TextEncoder().encode(`DecenDrive::SealFallback::${ownerAddress.toLowerCase()}::Mainnet`);

  const signatureBytes = await signer(message);
  const hashBuffer = await crypto.subtle.digest("SHA-256", Uint8Array.from(signatureBytes));
  const keyBytes = Uint8Array.from(new Uint8Array(hashBuffer)) as Uint8Array<ArrayBuffer>;

  return {
    keyBytes,
    keyHashHex: toHex(keyBytes),
  };
}

/** Derives the wallet encryption key. Signs at most once per wallet per browser session. */
export async function deriveWalletEncryptionKey(ownerAddress: string, signer: WalletEncryptionSigner) {
  const cacheKey = ownerAddress.toLowerCase();
  let pending = derivedEncryptionKeyCache.get(cacheKey);
  if (!pending) {
    pending = deriveWalletEncryptionKeyOnce(ownerAddress, signer).catch((error) => {
      derivedEncryptionKeyCache.delete(cacheKey);
      throw error;
    });
    derivedEncryptionKeyCache.set(cacheKey, pending);
  }
  return pending;
}

async function aesGcmEncrypt(keyBytes: Uint8Array<ArrayBuffer>, plain: Uint8Array) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const cryptoKey = await crypto.subtle.importKey("raw", keyBytes, "AES-GCM", false, ["encrypt"]);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, Uint8Array.from(plain)));
  const payload = new Uint8Array(iv.length + cipher.length);
  payload.set(iv, 0);
  payload.set(cipher, iv.length);
  return payload;
}

async function aesGcmDecrypt(keyBytes: Uint8Array, payload: Uint8Array) {
  if (payload.length <= IV_LENGTH) {
    throw new Error("Encrypted blob payload is invalid.");
  }
  const iv = payload.slice(0, IV_LENGTH);
  const ciphertext = payload.slice(IV_LENGTH);
  const cryptoKey = await crypto.subtle.importKey("raw", Uint8Array.from(keyBytes), "AES-GCM", false, ["decrypt"]);
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, ciphertext));
}

/** Encrypts a file for its owner with the wallet-derived key. */
export async function encryptFileForOwner(
  file: File,
  ownerAddress: string,
  signer: WalletEncryptionSigner,
): Promise<EncryptedFilePayload> {
  if (!isValidSuiAddress(ownerAddress)) {
    throw new Error("Owner address must be a valid Sui address.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { keyBytes, keyHashHex } = await deriveWalletEncryptionKey(ownerAddress, signer);
  return {
    encryptedBlob: await aesGcmEncrypt(keyBytes, bytes),
    keyHashHex,
    mode: "wallet-key",
  };
}

/** Encrypts arbitrary bytes (e.g. the drive layout manifest) with the owner's wallet key. */
export async function encryptBytesForOwner(bytes: Uint8Array, ownerAddress: string, signer: WalletEncryptionSigner) {
  const { keyBytes } = await deriveWalletEncryptionKey(ownerAddress, signer);
  return aesGcmEncrypt(keyBytes, bytes);
}

/** Decrypts bytes encrypted with {@link encryptBytesForOwner}. */
export async function decryptBytesForOwner(payload: Uint8Array, ownerAddress: string, signer: WalletEncryptionSigner) {
  const { keyBytes } = await deriveWalletEncryptionKey(ownerAddress, signer);
  return aesGcmDecrypt(keyBytes, payload);
}

type DecryptBlobInput = {
  blobId: string;
  owner: string;
  encryptionKeyHash: string;
  signer: WalletEncryptionSigner;
};

type DecryptSharedBlobInput = {
  blobId: string;
  /** Wallet address of the file owner who shared the blob. */
  owner: string;
  recipient: string;
  keyWrapper: string;
  encryptionKeyHash?: string;
};

export async function decryptSharedBlobToBytes(input: DecryptSharedBlobInput): Promise<Uint8Array> {
  const { unwrapOwnerKeyAsRecipient, keyBytesToHashHex } = await import("./share-crypto");
  const encryptedBlob = await fetchEncryptedBlob(input.blobId, {
    notFoundMessage:
      "This file's data is no longer available on Walrus. Ask the sender to re-share after re-uploading.",
  });

  const keyBytes = await unwrapOwnerKeyAsRecipient({
    owner: input.owner,
    recipient: input.recipient,
    blobId: input.blobId,
    keyWrapper: input.keyWrapper,
  });

  if (input.encryptionKeyHash) {
    const hash = keyBytesToHashHex(keyBytes);
    if (hash.toLowerCase() !== input.encryptionKeyHash.toLowerCase()) {
      throw new Error("Share key does not match this file's encryption record.");
    }
  }

  return aesGcmDecrypt(keyBytes, encryptedBlob);
}

export async function decryptBlobToBytes(input: DecryptBlobInput): Promise<Uint8Array> {
  const encryptedBlob = await fetchEncryptedBlob(input.blobId, {
    notFoundMessage:
      "This file's data is no longer available on Walrus. The original upload likely didn't finish storing. Please re-upload it.",
  });

  const { keyBytes, keyHashHex } = await deriveWalletEncryptionKey(input.owner, input.signer);
  if (input.encryptionKeyHash && keyHashHex.toLowerCase() !== input.encryptionKeyHash.toLowerCase()) {
    throw new Error("Wallet key does not match this file's encryption hash.");
  }

  return aesGcmDecrypt(keyBytes, encryptedBlob);
}

export async function downloadAndDecryptFile(input: DecryptBlobInput & { filename: string }) {
  const plainBytes = await decryptBlobToBytes(input);
  const arrayBuffer = plainBytes.buffer.slice(
    plainBytes.byteOffset,
    plainBytes.byteOffset + plainBytes.byteLength,
  ) as ArrayBuffer;

  const blob = new Blob([arrayBuffer], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = input.filename;
  link.click();
  URL.revokeObjectURL(url);
}
