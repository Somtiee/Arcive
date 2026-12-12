"use client";

import { useCurrentAccount } from "@mysten/dapp-kit";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";

import { OnboardingBanner } from "@/components/account/onboarding-banner";
import { DRIVE_VIEW_LABEL, DRIVE_VIEWS, Sidebar, type DriveView } from "@/components/drive/sidebar";
import { TopNavbar } from "@/components/drive/top-navbar";
import { SettingsPanel } from "@/components/drive/views/SettingsPanel";
import { WalletView } from "@/components/wallet/wallet-view";
import { MarketplaceView } from "@/components/marketplace/marketplace-view";
import { PurchasesView } from "@/components/marketplace/purchases-view";
import { SalesView } from "@/components/marketplace/sales-view";
import { FilesView } from "@/components/storage/files-view";
import { LegacyView } from "@/components/storage/legacy-view";
import { NetworkPanel } from "@/components/storage/network-status";
import { SharedView } from "@/components/storage/shared-view";
import { TrashView } from "@/components/storage/trash-view";
import { Badge } from "@/components/ui/badge";
import { clearSealSessions } from "@/lib/storage/seal-session";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";
import { shortenAddress } from "@/lib/utils";

const VIEW_DESCRIPTIONS: Record<DriveView, string> = {
  files: "Files you uploaded through Morse to Walrus. Open, share, renew or delete them here.",
  shared: "Files other Sui wallets shared with you. Access is checked on chain every time you open one.",
  marketplace: "Paid access to encrypted files published by other creators. Buyers pay USDC on Arc; sellers grant access on Morse.",
  purchases: "Access listings you have paid for. Each row shows whether the Sui authorisation has landed yet.",
  sales: "Access listings you have published, pending access requests, and your completed sales.",
  trash: "Files hidden from My files. They stay stored until you delete them permanently.",
  network: "The active network profile and which storage capabilities passed their live checks.",
  legacy: "Files from the old DecenDrive scheme. They are exposed and are shown read-only.",
  wallet: "Your ARCIVE key: receive and send SUI and WAL, export it, unlink it or replace it.",
  settings: "Appearance, network and wallet settings.",
};

function isView(value: string | null): value is DriveView {
  return value !== null && (DRIVE_VIEWS as readonly string[]).includes(value);
}

let capturedClaim: string | null | undefined;
/** Reads `#claim=…` once per page load and keeps it, so removing it from the URL does not lose it. */
function readClaimFragmentOnce(): string | null {
  if (capturedClaim === undefined) {
    const match = window.location.hash.match(/^#claim=([^&]+)/);
    capturedClaim = match ? decodeURIComponent(match[1]) : null;
  }
  return capturedClaim;
}
const noopSubscribe = () => () => undefined;

export default function DashboardPage() {
  const account = useCurrentAccount();
  const engine = useStorageEngine();
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const requested = params.get("view");
  const currentView: DriveView = isView(requested) ? requested : "files";

  const setView = React.useCallback(
    (view: DriveView) => {
      const next = new URLSearchParams(params.toString());
      next.set("view", view);
      if (view !== "shared") next.delete("file");
      router.replace(`${pathname}?${next.toString()}`, { scroll: false });
    },
    [params, pathname, router],
  );

  // Access claims arrive in the fragment (#claim=…), which never reaches the server. Read it once,
  // then drop it from the address bar so it is not kept in history or shared by accident.
  const pendingClaim = React.useSyncExternalStore(noopSubscribe, readClaimFragmentOnce, () => null);
  React.useEffect(() => {
    if (pendingClaim && window.location.hash.startsWith("#claim=")) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
  }, [pendingClaim]);

  // Seal sessions belong to one wallet: forget them whenever the Sui account changes.
  const address = account?.address ?? null;
  React.useEffect(() => clearSealSessions, [address]);

  const requestUpload = () => {
    if (currentView !== "files") setView("files");
    // The files view owns the upload dialog; let it mount before asking.
    setTimeout(() => window.dispatchEvent(new Event("arcive:open-upload")), 0);
  };

  return (
    <div className="min-h-screen bg-background">
      <TopNavbar currentView={currentView} onViewChange={setView} onRequestUpload={requestUpload} canUpload={engine.readiness.ready} />
      <div className="flex min-h-[calc(100vh-3.5rem)]">
        <Sidebar currentView={currentView} onViewChange={setView} />
        <main className="min-w-0 flex-1 space-y-4 px-3 py-4 sm:px-5 md:px-8 md:py-6">
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{DRIVE_VIEW_LABEL[currentView]}</h1>
              <Badge variant={engine.profile.tier === "testnet" ? "warning" : "success"}>{engine.profile.label}</Badge>
              <Badge variant="muted">{account ? `Sui · ${shortenAddress(account.address)}` : "Sui wallet not connected"}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{VIEW_DESCRIPTIONS[currentView]}</p>
            <OnboardingBanner />
          </div>

          {currentView === "files" ? <FilesView /> : null}
          {currentView === "shared" ? <SharedView /> : null}
          {currentView === "marketplace" ? <MarketplaceView /> : null}
          {currentView === "purchases" ? <PurchasesView /> : null}
          {currentView === "sales" ? <SalesView pendingClaim={pendingClaim ?? params.get("claim")} /> : null}
          {currentView === "trash" ? <TrashView /> : null}
          {currentView === "network" ? <NetworkPanel /> : null}
          {currentView === "legacy" ? <LegacyView /> : null}
          {currentView === "wallet" ? <WalletView /> : null}
          {currentView === "settings" ? <SettingsPanel /> : null}
        </main>
      </div>
    </div>
  );
}
