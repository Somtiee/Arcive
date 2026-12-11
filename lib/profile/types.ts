import type { NetworkTier } from "@/lib/config/networks";

/**
 * ARCIVE user profile. The Arc EVM address is the canonical account identifier (CAIP-10 form:
 * `eip155:<chainId>:<address>`). All fields are persisted locally in the browser, keyed by the
 * normalized (lowercased) Arc address. There is no server-authenticated identity claim — the
 * local store is honest about being client-side state, and signed-message verification is a
 * separate opt-in step for the linked Sui wallet.
 */

export type ThemePreference = "system" | "light" | "dark";

export type StoragePreferences = {
  /** Default storage epochs when registering files on Walrus. */
  defaultEpochs: number;
  /** Warn the user before uploads over this many MB. 0 disables the warning. */
  largeUploadWarnMb: number;
};

export type AccountSettings = {
  /** Whether the dashboard should hide addresses that haven't signed in yet. */
  requireSuiLink: boolean;
  /** Whether the user has acknowledged the Walrus Mainnet public storage warning. */
  acknowledgedPublicStorage: boolean;
};

export type LinkedSuiIdentity = {
  /** Sui address (0x-prefixed, 32 bytes). */
  address: string;
  /** Tier the link was verified against. */
  tier: NetworkTier;
  /** Unix millis when the link was last verified by signature. */
  linkedAt: number;
  /** If true, a nonce-based signature challenge was completed. False means address-only (not proof of ownership). */
  verified: boolean;
};

export type ArciveProfile = {
  /** Lowercase Arc address. This is the profile's primary key. */
  arcAddress: string;
  /** Last Arc chain ID this profile was connected on. */
  arcChainId: number;
  /** CAIP-10 account identifier derived from arcChainId + arcAddress. */
  arcCaip10: string;
  displayName: string;
  /** Avatar URL/data URI; when empty, the generated identicon is used. */
  avatar: string;
  /** Unix millis. */
  createdAt: number;
  /** Unix millis. */
  updatedAt: number;
  linkedSui: LinkedSuiIdentity | null;
  theme: ThemePreference;
  storage: StoragePreferences;
  settings: AccountSettings;
  /** Onboarding completion flag — set when step 5 of the onboarding flow has been reached. */
  onboardingCompleted: boolean;
};

export const DEFAULT_STORAGE_PREFERENCES: StoragePreferences = {
  defaultEpochs: 5,
  largeUploadWarnMb: 250,
};

export const DEFAULT_ACCOUNT_SETTINGS: AccountSettings = {
  requireSuiLink: false,
  acknowledgedPublicStorage: false,
};

export function toCaip10(chainId: number, address: string): string {
  return `eip155:${chainId}:${address.toLowerCase()}`;
}

export function normalizeArcAddress(address: string): string {
  return address.trim().toLowerCase();
}

export function createInitialProfile(arcAddress: string, arcChainId: number): ArciveProfile {
  const now = Date.now();
  const lower = normalizeArcAddress(arcAddress);
  return {
    arcAddress: lower,
    arcChainId,
    arcCaip10: toCaip10(arcChainId, lower),
    displayName: "",
    avatar: "",
    createdAt: now,
    updatedAt: now,
    linkedSui: null,
    theme: "system",
    storage: { ...DEFAULT_STORAGE_PREFERENCES },
    settings: { ...DEFAULT_ACCOUNT_SETTINGS },
    onboardingCompleted: false,
  };
}
