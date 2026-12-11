"use client";

import { useQuery } from "@tanstack/react-query";

import { getSuiClient } from "@/lib/sui/client";
import { checkCapabilities, initialCapabilities, type StorageCapabilities } from "@/lib/storage/capabilities";
import { getStorageProfile } from "@/lib/storage/profile";

export type MainnetSealStatus = {
  credentialConfigured: boolean;
  committeeProbe: "not-run" | "unauthorized" | "authorized" | "unreachable";
  privateStorageEnabled: false;
  reason: string;
};

/** Live capability checks for this network, refreshed every 5 minutes. */
export function useStorageCapabilities() {
  const profile = getStorageProfile();
  const query = useQuery<StorageCapabilities>({
    queryKey: ["storage-capabilities", profile.tier],
    queryFn: () => checkCapabilities(profile, getSuiClient()),
    staleTime: 5 * 60 * 1000,
    refetchInterval: 5 * 60 * 1000,
  });
  return { ...query, capabilities: query.data ?? initialCapabilities(profile), profile };
}

export function useMainnetSealStatus(enabled: boolean) {
  return useQuery<MainnetSealStatus>({
    queryKey: ["mainnet-seal-status"],
    enabled,
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const response = await fetch("/api/storage/capabilities", { cache: "no-store" });
      if (!response.ok) throw new Error("Status unavailable");
      const body = (await response.json()) as { mainnetSeal: MainnetSealStatus };
      return body.mainnetSeal;
    },
  });
}
