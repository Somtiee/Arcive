import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { concat, getAddress, hexToBytes, recoverMessageAddress, sha256, stringToBytes, type Address, type Hex } from "viem";

/**
 * The ARCIVE key: a Sui Ed25519 key created from one signature by the user's Arc (EVM) wallet.
 *
 * Why: some Sui wallets refuse to connect to new dApp domains, so ARCIVE offers a built-in Sui wallet that
 * needs only the Arc wallet the user already connected. The same Arc account always yields the same Sui
 * address, because EVM wallets sign messages deterministically (RFC 6979). This is the same pattern dYdX
 * uses to derive trading keys from an Ethereum signature.
 *
 * Security: whoever holds the signature (or the exported key) controls the Sui key. The message says so in
 * plain words, the key lives only in the browser tab, and the UI asks users to keep small balances on it.
 *
 * DO NOT CHANGE the message text or the derivation: doing so would give every user a different Sui address
 * and strand their files and funds. A new scheme needs a new version number and a migration path.
 */

export const ARCIVE_KEY_VERSION = 1;
export const ARCIVE_KEY_WALLET_NAME = "ARCIVE Key";
const DOMAIN_TAG = "ARCIVE key v1";

/** The exact message the Arc wallet signs. Shown to the user by their wallet. */
export function arciveKeyMessage(arcAddress: Address): string {
  return [
    "ARCIVE key",
    "",
    "Sign this only on ARCIVE. This signature creates your ARCIVE key, the Sui key ARCIVE uses for your storage.",
    "Anyone who has this signature controls that key and any SUI or WAL it holds.",
    "",
    `Arc account: ${getAddress(arcAddress)}`,
    `Key version: ${ARCIVE_KEY_VERSION}`,
  ].join("\n");
}

export class ArciveKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ArciveKeyError";
  }
}

/**
 * Turns the Arc wallet's signature into the Sui keypair. Refuses signatures that do not come from `arcAddress`
 * itself (for example smart-contract accounts, whose signatures are not deterministic).
 */
export async function deriveArciveKey(arcAddress: Address, signature: Hex, keyNumber = 1): Promise<Ed25519Keypair> {
  const message = arciveKeyMessage(arcAddress);
  let signer: Address;
  try {
    signer = await recoverMessageAddress({ message, signature });
  } catch {
    throw new ArciveKeyError("That signature could not be read. Try again with your Arc wallet.");
  }
  if (signer.toLowerCase() !== arcAddress.toLowerCase()) {
    throw new ArciveKeyError(
      "The ARCIVE key needs a regular Arc wallet account. This account's signature cannot recreate the same key every time.",
    );
  }
  return keypairFromSignature(signature, keyNumber);
}

/** Keys are numbered from 1. Replacing a key moves everything to the next number and retires the old one. */
export const MAX_KEY_NUMBER = 32;

/**
 * Key #1 is sha256(domain tag ‖ signature); key #n (n ≥ 2) is sha256(domain tag ‖ signature ‖ "#n").
 * Every number comes from the one signature, so a new browser can find the current key on chain without
 * asking the wallet again.
 */
export function keypairFromSignature(signature: Hex, keyNumber = 1): Ed25519Keypair {
  if (!Number.isInteger(keyNumber) || keyNumber < 1 || keyNumber > MAX_KEY_NUMBER) {
    throw new ArciveKeyError(`Key number must be between 1 and ${MAX_KEY_NUMBER}.`);
  }
  const parts = [stringToBytes(DOMAIN_TAG), hexToBytes(signature)];
  if (keyNumber > 1) parts.push(stringToBytes(`#${keyNumber}`));
  return Ed25519Keypair.fromSecretKey(sha256(concat(parts), "bytes"));
}
