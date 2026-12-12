"use client";

import "@mysten/dapp-kit/dist/index.css";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SuiClientProvider, WalletProvider } from "@mysten/dapp-kit";
import { getJsonRpcFullnodeUrl } from "@mysten/sui/jsonRpc";
import { TooltipProvider } from "@radix-ui/react-tooltip";
import { ReactNode, useState, useSyncExternalStore } from "react";
import { Toaster } from "sonner";
import { WagmiProvider } from "wagmi";

import { ArcProfileBinding } from "@/components/account/arc-profile-binding";
import { ArcAutoSwitch } from "@/components/wallet/arc-auto-switch";
import { ArciveKeyBridge } from "@/components/wallet/arcive-key-bridge";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { getWagmiConfig } from "@/lib/arc/wagmi";
import { getNetworkConfig } from "@/lib/config/networks";
import { ARCIVE_KEY_WALLET_NAME } from "@/lib/sui/arcive-key";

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

const noopSubscribe = () => () => undefined;

export function Providers({ children, clientOnly = false }: { children: ReactNode; clientOnly?: boolean }) {
  // True only after hydration. With clientOnly (the user chose a network other than the server default), the app
  // waits for it, so every component reads the chosen network from its very first render.
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { refetchOnWindowFocus: false, retry: 1, staleTime: 30_000 },
        },
      }),
  );
  const [wagmiConfig] = useState(() => getWagmiConfig());

  return (
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <WagmiProvider config={wagmiConfig} reconnectOnMount>
          <SuiClientProvider networks={networks} defaultNetwork={suiTier}>
            <WalletProvider autoConnect={false} preferredWallets={[ARCIVE_KEY_WALLET_NAME, "Slush"]}>
              <TooltipProvider delayDuration={200} skipDelayDuration={100}>
                <ArcProfileBinding />
                <ArcAutoSwitch />
                <ArciveKeyBridge />
                {clientOnly && !mounted ? <div className="min-h-screen bg-background" aria-busy="true" /> : children}
              </TooltipProvider>
            </WalletProvider>
          </SuiClientProvider>
        </WagmiProvider>
        <Toaster
          richColors
          position="top-right"
          toastOptions={{
            classNames: {
              toast:
                "border border-border bg-popover text-popover-foreground shadow-lg rounded-md",
            },
          }}
        />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
