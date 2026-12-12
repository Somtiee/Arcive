"use client";

import { Archive, FolderKanban, Inbox, Network, Receipt, Settings, ShoppingBag, Store, Trash2, Wallet, type LucideIcon } from "lucide-react";
import * as React from "react";

import { ArciveLogomark } from "@/components/brand/Logo";
import { getStorageProfile } from "@/lib/storage/profile";
import { cn } from "@/lib/utils";
import { useArciveKey } from "@/lib/sui/use-arcive-key";

/** Dashboard sections. */
export type DriveView =
  | "files"
  | "shared"
  | "marketplace"
  | "purchases"
  | "sales"
  | "trash"
  | "network"
  | "legacy"
  | "wallet"
  | "settings";

export const DRIVE_VIEWS: readonly DriveView[] = [
  "files",
  "shared",
  "marketplace",
  "purchases",
  "sales",
  "trash",
  "network",
  "legacy",
  "wallet",
  "settings",
];

export type DriveNavItem = {
  view: DriveView;
  label: string;
  icon: LucideIcon;
  section: "primary" | "market" | "secondary";
};

export const DRIVE_VIEW_LABEL: Record<DriveView, string> = {
  files: "My files",
  shared: "Shared with me",
  marketplace: "Access Marketplace",
  purchases: "My purchases",
  sales: "My sales",
  trash: "Trash",
  network: "Network",
  legacy: "Legacy files",
  wallet: "Wallet",
  settings: "Settings",
};

const NAV_ITEMS: DriveNavItem[] = [
  { view: "files", label: DRIVE_VIEW_LABEL.files, icon: FolderKanban, section: "primary" },
  { view: "shared", label: DRIVE_VIEW_LABEL.shared, icon: Inbox, section: "primary" },
  { view: "trash", label: DRIVE_VIEW_LABEL.trash, icon: Trash2, section: "primary" },
  { view: "marketplace", label: DRIVE_VIEW_LABEL.marketplace, icon: Store, section: "market" },
  { view: "purchases", label: DRIVE_VIEW_LABEL.purchases, icon: ShoppingBag, section: "market" },
  { view: "sales", label: DRIVE_VIEW_LABEL.sales, icon: Receipt, section: "market" },
  { view: "network", label: DRIVE_VIEW_LABEL.network, icon: Network, section: "secondary" },
  { view: "legacy", label: DRIVE_VIEW_LABEL.legacy, icon: Archive, section: "secondary" },
  { view: "wallet", label: DRIVE_VIEW_LABEL.wallet, icon: Wallet, section: "secondary" },
  { view: "settings", label: DRIVE_VIEW_LABEL.settings, icon: Settings, section: "secondary" },
];

type DriveNavListProps = {
  currentView: DriveView;
  onViewChange: (view: DriveView) => void;
  onNavigate?: () => void;
  className?: string;
  variant?: "sidebar" | "drawer";
};

export function DriveNavList({
  currentView,
  onViewChange,
  onNavigate,
  className,
  variant = "sidebar",
}: DriveNavListProps) {
  const arciveKey = useArciveKey();
  // The Wallet tab is for people who use the ARCIVE key instead of a Sui wallet extension.
  const showWallet = arciveKey.connected || arciveKey.remembered || currentView === "wallet";
  const items = showWallet ? NAV_ITEMS : NAV_ITEMS.filter((item) => item.view !== "wallet");
  const primary = items.filter((i) => i.section === "primary");
  const market = items.filter((i) => i.section === "market");
  const secondary = items.filter((i) => i.section === "secondary");
  const render = (item: DriveNavItem) => {
    const Icon = item.icon;
    const isActive = currentView === item.view;
    return (
      <button
        key={item.view}
        type="button"
        aria-current={isActive ? "page" : undefined}
        onClick={() => {
          onViewChange(item.view);
          onNavigate?.();
        }}
        className={cn(
          "group flex w-full items-center gap-2.5 rounded-md text-left text-[13px] font-medium transition-colors",
          variant === "drawer" ? "px-3 py-3" : "px-2.5 py-2",
          isActive
            ? "bg-primary/10 text-foreground"
            : "text-muted-foreground hover:bg-secondary/70 hover:text-foreground",
        )}
      >
        <Icon
          className={cn(
            "h-4 w-4 shrink-0 transition-colors",
            isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
          )}
        />
        <span className="flex-1 truncate">{item.label}</span>
      </button>
    );
  };

  return (
    <nav aria-label="Dashboard sections" className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-col gap-1">{primary.map(render)}</div>
      <div className="flex flex-col gap-1">
        <div
          className={cn(
            "px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/70",
            variant === "drawer" && "px-3",
          )}
        >
          Marketplace
        </div>
        {market.map(render)}
      </div>
      <div className="flex flex-col gap-1">
        <div
          className={cn(
            "px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/70",
            variant === "drawer" && "px-3",
          )}
        >
          Network
        </div>
        {secondary.map(render)}
      </div>
    </nav>
  );
}

export function Sidebar({ currentView, onViewChange }: { currentView: DriveView; onViewChange: (view: DriveView) => void }) {
  return (
    <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-64 shrink-0 flex-col border-r border-border bg-surface-sunken lg:flex">
      <div className="flex items-center gap-2 border-b border-border px-5 py-4">
        <ArciveLogomark size={26} />
        <div className="flex min-w-0 flex-col leading-none">
          <span className="text-[13px] font-semibold tracking-[0.18em] text-foreground">ARCIVE</span>
          <span className="mt-1 text-[10px] text-muted-foreground">Drive</span>
        </div>
      </div>
      <div className="arc-scroll flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
        <DriveNavList currentView={currentView} onViewChange={onViewChange} />
      </div>
      <SidebarFooter />
    </aside>
  );
}

function SidebarFooter() {
  return (
    <div className="border-t border-border px-3 py-3 text-[11px] text-muted-foreground">
      <p>
        {getStorageProfile().privateStorageSupported
          ? "Private files are encrypted with Seal before upload. Public files can be read by anyone with the blob ID."
          : "Mainnet files are public: anyone with the blob ID can read them. Private files on Mainnet are coming soon."}
      </p>
    </div>
  );
}
