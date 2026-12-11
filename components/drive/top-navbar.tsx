"use client";

import { ChevronRight, Upload } from "lucide-react";
import Link from "next/link";
import * as React from "react";
import { useAccount } from "wagmi";

import { ProfileMenu } from "@/components/account/profile-menu";
import { ArciveLogomark } from "@/components/brand/Logo";
import { MobileDriveNav } from "@/components/drive/MobileDriveNav";
import { DriveSearchBox } from "@/components/drive/DriveSearchBox";
import type { DriveView } from "@/components/drive/sidebar";
import { NetworkIndicator } from "@/components/network/NetworkIndicator";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { Button } from "@/components/ui/button";
import { UnsupportedNetworkBanner } from "@/components/wallet/arc-connect-dialog";
import { cn } from "@/lib/utils";

const VIEW_LABEL: Record<DriveView, string> = {
  overview: "Overview",
  "my-drive": "My Drive",
  shared: "Shared by Me",
  received: "Shared With Me",
  marketplace: "Access Marketplace",
  activity: "Activity",
  verification: "Verification",
  settings: "Settings",
  trash: "Trash",
  "storage-rent": "Storage rent",
};

export function TopNavbar({
  currentView,
  expiredRentCount,
  onViewChange,
  onRequestUpload,
}: {
  currentView: DriveView;
  expiredRentCount: number;
  onViewChange: (view: DriveView) => void;
  onRequestUpload?: () => void;
}) {
  const arc = useAccount();
  const canUpload = arc.status === "connected";
  return (
    <>
    <UnsupportedNetworkBanner />
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-background/95 px-3 backdrop-blur sm:px-5">
      <MobileDriveNav
        currentView={currentView}
        expiredRentCount={expiredRentCount}
        onViewChange={onViewChange}
      />

      <Link href="/" className="flex items-center gap-2 lg:hidden" aria-label="ARCIVE home">
        <ArciveLogomark size={22} />
        <span className="text-sm font-semibold tracking-[0.18em]">ARCIVE</span>
      </Link>

      <Breadcrumbs currentView={currentView} />

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <div className="hidden min-w-[18rem] md:block">
          <DriveSearchBox />
        </div>
        <Button
          type="button"
          size="sm"
          className="hidden sm:inline-flex"
          disabled={!canUpload}
          onClick={() => {
            onRequestUpload?.();
            onViewChange("my-drive");
          }}
          title={canUpload ? "Upload a file" : "Connect your Arc wallet to upload"}
        >
          <Upload className="h-4 w-4" /> Upload
        </Button>
        <NetworkIndicator className="hidden sm:inline-flex" />
        <ThemeSwitcher />
        <ProfileMenu />
      </div>
    </header>
    </>
  );
}

function Breadcrumbs({ currentView }: { currentView: DriveView }) {
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 text-sm text-muted-foreground lg:flex">
      <Link href="/" className="transition-colors hover:text-foreground">
        ARCIVE
      </Link>
      <ChevronRight className="h-3.5 w-3.5 shrink-0" />
      <span className={cn("truncate font-medium text-foreground")}>{VIEW_LABEL[currentView]}</span>
    </nav>
  );
}
