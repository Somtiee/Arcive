"use client";

import { useQuery } from "@tanstack/react-query";

export type NetworkSummary = {
  label: string;
  isMixed: boolean;
  arc: { tier: string; name: string; chainId: number; rpcUrl: string; explorerUrl: string };
  sui: { tier: string; grpcUrl: string; graphqlUrl: string; explorerUrl: string };
  walrus: { tier: string; aggregatorUrl: string };
  seal: { keyServerObjectIds: readonly string[] };
  contract: { packageId: string };
};

async function fetchNetworkSummary(): Promise<NetworkSummary> {
  const response = await fetch("/api/network", { cache: "no-store" });
  if (!response.ok) {
    throw new Error("Network status unavailable");
  }
  return response.json();
}

export function useNetworkSummary() {
  return useQuery({ queryKey: ["network-summary"], queryFn: fetchNetworkSummary, staleTime: 60_000 });
}
