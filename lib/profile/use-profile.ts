"use client";

import { useEffect, useMemo } from "react";
import { useAccount, useChainId } from "wagmi";

import { useProfileStore, getActiveProfile } from "./store";
import { normalizeArcAddress } from "./types";

/**
 * Binds the Zustand profile store to the connected Arc wallet. When the Arc account changes,
 * the active profile is switched; when nothing is connected, no profile is active.
 */
export function useArcProfileBinding() {
  const { address, status, chainId: accountChainId } = useAccount();
  const walletChainId = useChainId();
  const chainId = accountChainId ?? walletChainId;
  const setActive = useProfileStore((s) => s.setActive);
  const ensureProfile = useProfileStore((s) => s.ensureProfile);

  useEffect(() => {
    if (status === "connected" && address) {
      ensureProfile(address, chainId);
      setActive(address, chainId);
    } else if (status === "disconnected") {
      setActive(null);
    }
  }, [address, status, chainId, ensureProfile, setActive]);
}

export function useActiveProfile() {
  return useProfileStore(getActiveProfile);
}

export function useProfileByAddress(address: string | undefined) {
  const key = address ? normalizeArcAddress(address) : null;
  return useProfileStore((s) => (key ? s.profiles[key] ?? null : null));
}

export function useRequiresOnboarding(): boolean {
  const profile = useActiveProfile();
  return useMemo(() => {
    if (!profile) return false;
    return !profile.onboardingCompleted;
  }, [profile]);
}
