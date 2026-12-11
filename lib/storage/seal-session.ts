import { SessionKey } from "@mysten/seal";
import type { SuiGrpcClient } from "@mysten/sui/grpc";

import type { StorageProfile } from "./profile";

/**
 * Seal session keys, held in memory only. A session key is an ephemeral keypair the wallet certifies
 * by signing a personal message; key servers release decryption keys to it for files the wallet may
 * read. It is never written to localStorage, IndexedDB or a server, and is dropped on reload, on
 * wallet change and when its TTL ends.
 */

export const SEAL_SESSION_TTL_MIN = 30;

export type SignPersonalMessage = (message: Uint8Array) => Promise<{ signature: string }>;

const sessions = new Map<string, SessionKey>();
const pending = new Map<string, Promise<SessionKey>>();

function keyOf(profile: StorageProfile, address: string) {
  return `${profile.tier}:${address.toLowerCase()}`;
}

export function sealPolicyPackageId(profile: StorageProfile) {
  return profile.morse.originalPackageId ?? profile.morse.packageId;
}

/** A live session for this wallet, or null if the wallet has not signed one (or it expired). */
export function peekSealSession(profile: StorageProfile, address: string): SessionKey | null {
  const session = sessions.get(keyOf(profile, address));
  if (session && !session.isExpired()) return session;
  sessions.delete(keyOf(profile, address));
  return null;
}

/** Returns a live session, asking the wallet to sign one if needed (one wallet prompt). */
export async function getSealSession(options: {
  profile: StorageProfile;
  address: string;
  suiClient: SuiGrpcClient;
  signPersonalMessage: SignPersonalMessage;
}): Promise<SessionKey> {
  const existing = peekSealSession(options.profile, options.address);
  if (existing) return existing;
  const key = keyOf(options.profile, options.address);
  const inflight = pending.get(key);
  if (inflight) return inflight;

  const created = (async () => {
    const session = await SessionKey.create({
      address: options.address,
      packageId: sealPolicyPackageId(options.profile),
      ttlMin: SEAL_SESSION_TTL_MIN,
      suiClient: options.suiClient,
    });
    const { signature } = await options.signPersonalMessage(session.getPersonalMessage());
    await session.setPersonalMessageSignature(signature);
    sessions.set(key, session);
    return session;
  })();
  pending.set(key, created);
  try {
    return await created;
  } finally {
    pending.delete(key);
  }
}

/** Forget every session (wallet disconnect or switch). */
export function clearSealSessions() {
  sessions.clear();
  pending.clear();
}
