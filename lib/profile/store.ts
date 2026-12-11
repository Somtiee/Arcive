"use client";

/**
 * Local-only profile store. Keyed by the normalized Arc address. Persisted to localStorage.
 *
 * This is explicitly client-side state. The app never presents it as server-authenticated
 * identity. A future server profile layer would use a nonce-based signed-message flow — this
 * module intentionally leaves that boundary clean.
 */

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

import {
  ArciveProfile,
  AccountSettings,
  DEFAULT_ACCOUNT_SETTINGS,
  DEFAULT_STORAGE_PREFERENCES,
  LinkedSuiIdentity,
  StoragePreferences,
  ThemePreference,
  createInitialProfile,
  normalizeArcAddress,
  toCaip10,
} from "./types";

type ProfileState = {
  /** Map of normalized Arc address → profile. */
  profiles: Record<string, ArciveProfile>;
  /** The Arc address currently in use (lowercase). Null when disconnected. */
  activeArcAddress: string | null;

  ensureProfile(arcAddress: string, chainId: number): ArciveProfile;
  setActive(arcAddress: string | null, chainId?: number): void;
  updateActive(partial: Partial<ArciveProfile>): void;
  updateProfile(arcAddress: string, partial: Partial<ArciveProfile>): void;
  setDisplayName(name: string): void;
  setAvatar(avatar: string): void;
  setTheme(theme: ThemePreference): void;
  setStorage(patch: Partial<StoragePreferences>): void;
  setSettings(patch: Partial<AccountSettings>): void;
  setLinkedSui(linked: LinkedSuiIdentity | null): void;
  completeOnboarding(): void;
  resetOnboarding(): void;
  deleteProfile(arcAddress: string): void;
};

const STORAGE_KEY = "arcive:profiles:v1";

function withTimestamps(partial: Partial<ArciveProfile>): Partial<ArciveProfile> {
  return { ...partial, updatedAt: Date.now() };
}

export const useProfileStore = create<ProfileState>()(
  persist(
    (set, get) => ({
      profiles: {},
      activeArcAddress: null,

      ensureProfile(arcAddress, chainId) {
        const key = normalizeArcAddress(arcAddress);
        const current = get().profiles[key];
        if (current) {
          if (current.arcChainId !== chainId) {
            const updated: ArciveProfile = {
              ...current,
              arcChainId: chainId,
              arcCaip10: toCaip10(chainId, key),
              updatedAt: Date.now(),
            };
            set((state) => ({ profiles: { ...state.profiles, [key]: updated } }));
            return updated;
          }
          return current;
        }
        const fresh = createInitialProfile(key, chainId);
        set((state) => ({ profiles: { ...state.profiles, [key]: fresh } }));
        return fresh;
      },

      setActive(arcAddress, chainId) {
        if (arcAddress === null) {
          set({ activeArcAddress: null });
          return;
        }
        const key = normalizeArcAddress(arcAddress);
        if (chainId !== undefined) {
          get().ensureProfile(key, chainId);
        } else if (!get().profiles[key]) {
          // Should not normally happen — callers must supply chainId at first connect.
          return;
        }
        set({ activeArcAddress: key });
      },

      updateActive(partial) {
        const key = get().activeArcAddress;
        if (!key) return;
        get().updateProfile(key, partial);
      },

      updateProfile(arcAddress, partial) {
        const key = normalizeArcAddress(arcAddress);
        set((state) => {
          const current = state.profiles[key];
          if (!current) return state;
          const next: ArciveProfile = { ...current, ...withTimestamps(partial) };
          return { profiles: { ...state.profiles, [key]: next } };
        });
      },

      setDisplayName(name) {
        get().updateActive({ displayName: name });
      },
      setAvatar(avatar) {
        get().updateActive({ avatar });
      },
      setTheme(theme) {
        get().updateActive({ theme });
      },
      setStorage(patch) {
        const key = get().activeArcAddress;
        if (!key) return;
        const current = get().profiles[key];
        if (!current) return;
        get().updateProfile(key, { storage: { ...DEFAULT_STORAGE_PREFERENCES, ...current.storage, ...patch } });
      },
      setSettings(patch) {
        const key = get().activeArcAddress;
        if (!key) return;
        const current = get().profiles[key];
        if (!current) return;
        get().updateProfile(key, { settings: { ...DEFAULT_ACCOUNT_SETTINGS, ...current.settings, ...patch } });
      },
      setLinkedSui(linked) {
        get().updateActive({ linkedSui: linked });
      },
      completeOnboarding() {
        get().updateActive({ onboardingCompleted: true });
      },
      resetOnboarding() {
        get().updateActive({ onboardingCompleted: false });
      },
      deleteProfile(arcAddress) {
        const key = normalizeArcAddress(arcAddress);
        set((state) => {
          const next = { ...state.profiles };
          delete next[key];
          const activeArcAddress = state.activeArcAddress === key ? null : state.activeArcAddress;
          return { profiles: next, activeArcAddress };
        });
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      version: 1,
    },
  ),
);

export function getActiveProfile(state: ProfileState): ArciveProfile | null {
  if (!state.activeArcAddress) return null;
  return state.profiles[state.activeArcAddress] ?? null;
}
