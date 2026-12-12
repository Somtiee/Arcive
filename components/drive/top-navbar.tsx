"use client";

import { Activity, ChevronRight, ShieldCheck, Upload } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { ProfileMenu } from "@/components/account/profile-menu";
import { ArciveLogomark } from "@/components/brand/Logo";
import { MobileDriveNav } from "@/components/drive/MobileDriveNav";
import { DRIVE_VIEW_LABEL, type DriveView } from "@/components/drive/sidebar";
import { NetworkStatusChip } from "@/components/storage/network-status";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { Button } from "@/components/ui/button";
import { UnsupportedNetworkBanner } from "@/components/wallet/arc-connect-dialog";
import { cn } from "@/lib/utils";

export function TopNavbar({
  currentView,
  onViewChange,
  onRequestUpload,
  canUpload,
}: {
  currentView: DriveView;
  onViewChange: (view: DriveView) => void;
  onRequestUpload: () => void;
  canUpload: boolean;
}) {
  return (
    <>
    <UnsupportedNetworkBanner />
    <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-background/95 px-3 backdrop-blur sm:px-5">
      <MobileDriveNav currentView={currentView} onViewChange={onViewChange} />

      <Link href="/" className="flex min-h-10 items-center gap-2 lg:hidden" aria-label="ARCIVE home">
        <ArciveLogomark size={22} />
        <span className="text-sm font-semibold tracking-[0.18em]">ARCIVE</span>
      </Link>

      <Breadcrumbs currentView={currentView} />

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        <Link
          href="/verification"
          className="hidden items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground md:inline-flex"
          title="Verification Centre"
        >
          <ShieldCheck className="h-4 w-4" /> Verify
        </Link>
        <Link
          href="/activity"
          className="hidden items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground md:inline-flex"
          title="Unified activity"
        >
          <Activity className="h-4 w-4" /> Activity
        </Link>
        <Button
          type="button"
          size="sm"
          className="hidden sm:inline-flex"
          disabled={!canUpload}
          onClick={onRequestUpload}
          title={canUpload ? "Upload a file" : "Connect and link your wallets on this network to upload"}
        >
          <Upload className="h-4 w-4" /> Upload
        </Button>
        <NetworkStatusChip className="hidden sm:inline-flex" />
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
      <Link href="/" className="inline-flex min-h-8 items-center transition-colors hover:text-foreground">
        ARCIVE
      </Link>
      <ChevronRight className="h-3.5 w-3.5 shrink-0" />
      <span className={cn("truncate font-medium text-foreground")}>{DRIVE_VIEW_LABEL[currentView]}</span>
    </nav>
  );
}
