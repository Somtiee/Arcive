"use client";

import "@mysten/dapp-kit/dist/index.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SuiClientProvider, WalletProvider } from "@mysten/dapp-kit";
import { getJsonRpcFullnodeUrl } from "@mysten/sui/jsonRpc";
import { ReactNode, useState } from "react";
import { Toaster } from "sonner";

import { getNetworkConfig } from "@/lib/config/networks";

/**
 * dapp-kit 1.x only accepts JSON-RPC network configs. ARCIVE does not read or execute through it
 * (see lib/sui/use-transaction-executor.ts, which builds and executes over gRPC), so this only tells
 * dapp-kit which network the wallet should be on. Features of dapp-kit that read through it, such as
 * SuiNS names in its connect button, fall back to the plain address on fullnodes without JSON-RPC.
 */
const suiTier = getNetworkConfig().sui.tier;
const networks = {
  [suiTier]: { url: getJsonRpcFullnodeUrl(suiTier), network: suiTier },
};

type ProvidersProps = {
  children: ReactNode;
};

export function Providers({ children }: ProvidersProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            retry: 1,
            staleTime: 30_000,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <SuiClientProvider networks={networks} defaultNetwork={suiTier}>
        <WalletProvider autoConnect={false}>{children}</WalletProvider>
      </SuiClientProvider>
      <Toaster richColors position="top-right" />
    </QueryClientProvider>
  );
}
