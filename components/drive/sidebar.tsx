"use client";

import {
  Activity,
  FolderKanban,
  HardDrive,
  Inbox,
  LayoutGrid,
  Settings,
  Share2,
  ShieldCheck,
  Store,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import * as React from "react";

import { ArciveLogomark } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";

/**
 * All dashboard sections. The internal values of the existing views (`my-drive`, `shared`, `received`,
 * `trash`, `storage-rent`) are preserved so the page logic in `app/dashboard/page.tsx` keeps working.
 * New views (`overview`, `marketplace`, `activity`, `verification`, `settings`) render their own panels.
 */
export type DriveView =
  | "overview"
  | "my-drive"
  | "shared"
  | "received"
  | "marketplace"
  | "activity"
  | "verification"
  | "settings"
  | "trash"
  | "storage-rent";

export type DriveNavItem = {
  view: DriveView;
  label: string;
  icon: LucideIcon;
  badge?: number;
  section: "primary" | "secondary";
  status?: "available" | "preview";
};

const NAV_ITEMS: DriveNavItem[] = [
  { view: "overview", label: "Overview", icon: LayoutGrid, section: "primary" },
  { view: "my-drive", label: "My Drive", icon: FolderKanban, section: "primary" },
  { view: "shared", label: "Shared by Me", icon: Share2, section: "primary" },
  { view: "received", label: "Shared With Me", icon: Inbox, section: "primary" },
  { view: "marketplace", label: "Access Marketplace", icon: Store, section: "primary", status: "preview" },
  { view: "activity", label: "Activity", icon: Activity, section: "secondary" },
  { view: "verification", label: "Verification", icon: ShieldCheck, section: "secondary" },
  { view: "storage-rent", label: "Storage rent", icon: HardDrive, section: "secondary" },
  { view: "trash", label: "Trash", icon: Trash2, section: "secondary" },
  { view: "settings", label: "Settings", icon: Settings, section: "secondary" },
];

export function buildDriveNavItems(expiredRentCount = 0): DriveNavItem[] {
  return NAV_ITEMS.map((item) =>
    item.view === "storage-rent" ? { ...item, badge: expiredRentCount } : item,
  );
}

type DriveNavListProps = {
  currentView: DriveView;
  expiredRentCount?: number;
  onViewChange: (view: DriveView) => void;
  onNavigate?: () => void;
  className?: string;
  variant?: "sidebar" | "drawer";
};

export function DriveNavList({
  currentView,
  expiredRentCount = 0,
  onViewChange,
  onNavigate,
  className,
  variant = "sidebar",
}: DriveNavListProps) {
  const items = buildDriveNavItems(expiredRentCount);
  const primary = items.filter((i) => i.section === "primary");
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
        {item.status === "preview" ? (
          <span className="rounded-full border border-border bg-background px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-muted-foreground">
            Soon
          </span>
        ) : null}
        {item.badge != null && item.badge > 0 ? (
          <span className="rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-warning">
            {item.badge}
          </span>
        ) : null}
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
          Insights
        </div>
        {secondary.map(render)}
      </div>
    </nav>
  );
}

export function Sidebar({
  currentView,
  expiredRentCount = 0,
  onViewChange,
}: {
  currentView: DriveView;
  expiredRentCount?: number;
  onViewChange: (view: DriveView) => void;
}) {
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
        <DriveNavList
          currentView={currentView}
          expiredRentCount={expiredRentCount}
          onViewChange={onViewChange}
        />
      </div>
      <SidebarFooter />
    </aside>
  );
}

function SidebarFooter() {
  return (
    <div className="border-t border-border px-3 py-3 text-[11px] text-muted-foreground">
      <p>Files on Walrus Mainnet are public. Encrypted sharing is in progress.</p>
    </div>
  );
}
