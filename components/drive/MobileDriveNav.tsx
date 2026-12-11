"use client";

import { Menu } from "lucide-react";
import * as React from "react";

import { ArciveLogomark } from "@/components/brand/Logo";
import { DriveNavList, type DriveView } from "@/components/drive/sidebar";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

type MobileDriveNavProps = {
  currentView: DriveView;
  expiredRentCount?: number;
  onViewChange: (view: DriveView) => void;
};

export function MobileDriveNav({ currentView, expiredRentCount = 0, onViewChange }: MobileDriveNavProps) {
  const [open, setOpen] = React.useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon" aria-label="Open navigation" className="lg:hidden">
          <Menu className="h-4 w-4" />
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="p-0">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <ArciveLogomark size={22} /> ARCIVE
          </SheetTitle>
        </SheetHeader>
        <div className="arc-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-3 py-3">
          <DriveNavList
            currentView={currentView}
            expiredRentCount={expiredRentCount}
            onViewChange={onViewChange}
            onNavigate={() => setOpen(false)}
            variant="drawer"
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}
