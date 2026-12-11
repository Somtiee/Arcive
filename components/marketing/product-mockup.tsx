import {
  ArrowUpRight,
  Check,
  FileText,
  FolderClosed,
  Image as ImageIcon,
  LayoutGrid,
  Search,
  Share2,
  ShieldCheck,
  Upload,
} from "lucide-react";

import { ArciveLogomark } from "@/components/brand/Logo";
import { cn } from "@/lib/utils";

/*
  Static illustration of the ARCIVE drive for the marketing page. Every value in here is sample
  content and the frame is labelled as an interface preview, so nothing reads as real usage data.
*/

const FILES = [
  { name: "Brand guidelines.pdf", size: "4.2 MB", icon: FileText, ends: "Epoch 412", active: true },
  { name: "Product shots", size: "12 items", icon: FolderClosed, ends: "Epoch 398" },
  { name: "Launch keynote.key", size: "86 MB", icon: FileText, ends: "Epoch 405" },
  { name: "Cover artwork.png", size: "2.8 MB", icon: ImageIcon, ends: "Epoch 420" },
];

export function ProductMockup({ className }: { className?: string }) {
  return (
    <div className={cn("relative", className)}>
      <div
        aria-hidden
        className="pointer-events-none absolute -inset-x-10 -top-16 bottom-0 bg-[radial-gradient(60%_50%_at_50%_0%,hsl(var(--primary)/0.28),transparent_70%)] blur-2xl"
      />
      <div className="relative overflow-hidden rounded-2xl border border-border-strong bg-surface shadow-lg ring-1 ring-black/5">
        <div className="flex items-center gap-2 border-b border-border bg-surface-sunken px-4 py-3">
          <span className="h-2.5 w-2.5 rounded-full bg-foreground/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-foreground/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-foreground/15" />
          <span className="ml-3 hidden text-[11px] font-medium text-muted-foreground sm:inline">
            Interface preview
          </span>
          <div className="ml-auto flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[10px] font-medium text-muted-foreground">
            <span className="h-1.5 w-1.5 rounded-full bg-primary" /> Sample data
          </div>
        </div>

        <div className="grid md:grid-cols-[200px_1fr] lg:grid-cols-[200px_1fr_280px]">
          <aside className="hidden flex-col gap-1 border-r border-border bg-surface-sunken/60 p-3 md:flex">
            <div className="mb-3 flex items-center gap-2 px-2">
              <ArciveLogomark size={20} />
              <span className="text-xs font-semibold tracking-[0.18em]">ARCIVE</span>
            </div>
            {["Overview", "My Drive", "Shared by Me", "Shared With Me", "Activity", "Verification"].map(
              (item) => (
                <div
                  key={item}
                  className={cn(
                    "rounded-md px-2.5 py-1.5 text-xs",
                    item === "My Drive"
                      ? "bg-primary/12 font-medium text-foreground"
                      : "text-muted-foreground",
                  )}
                >
                  {item}
                </div>
              ),
            )}
          </aside>

          <div className="min-w-0 p-4 sm:p-5">
            <div className="flex items-center gap-2">
              <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-background px-2.5 text-xs text-muted-foreground">
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">Search files</span>
              </div>
              <span className="hidden h-8 w-8 items-center justify-center rounded-md border border-border text-muted-foreground sm:flex">
                <LayoutGrid className="h-3.5 w-3.5" />
              </span>
              <span className="flex h-8 items-center gap-1.5 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground">
                <Upload className="h-3.5 w-3.5" /> Upload
              </span>
            </div>

            <div className="mt-4 overflow-hidden rounded-lg border border-border">
              {FILES.map((file) => {
                const Icon = file.icon;
                return (
                  <div
                    key={file.name}
                    className={cn(
                      "flex items-center gap-3 border-b border-border px-3 py-2.5 text-xs last:border-b-0",
                      file.active && "bg-primary/[0.07]",
                    )}
                  >
                    <span
                      className={cn(
                        "flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background",
                        file.active ? "text-primary" : "text-muted-foreground",
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium text-foreground">{file.name}</span>
                    <span className="hidden w-16 text-right text-muted-foreground sm:block">{file.size}</span>
                    <span className="hidden w-20 text-right font-mono text-[10px] text-muted-foreground md:block">
                      {file.ends}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="hidden border-l border-border bg-surface-sunken/40 p-5 lg:block">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Details
            </div>
            <div className="mt-3 text-sm font-semibold text-foreground">Brand guidelines.pdf</div>
            <dl className="mt-4 space-y-3 text-xs">
              <div>
                <dt className="text-muted-foreground">Blob ID</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-foreground">Xq3f…9LmA</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Storage</dt>
                <dd className="mt-1.5">
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full w-2/3 rounded-full bg-primary" />
                  </div>
                  <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
                    <span>Epoch 388</span>
                    <span>Epoch 412</span>
                  </div>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Shared with</dt>
                <dd className="mt-1 flex items-center gap-1.5 font-mono text-[11px] text-foreground">
                  <Share2 className="h-3 w-3 text-primary" /> 0x8f2c…a91e
                </dd>
              </div>
            </dl>
            <div className="mt-5 flex items-center justify-between rounded-md border border-border bg-background px-3 py-2 text-[11px]">
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <ShieldCheck className="h-3.5 w-3.5 text-success" /> Proof
              </span>
              <span className="flex items-center gap-1 font-mono text-primary">
                4Hk7…s9Qe <ArrowUpRight className="h-3 w-3" />
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="absolute -bottom-5 left-4 hidden items-center gap-2.5 rounded-xl border border-border-strong bg-popover px-3.5 py-2.5 shadow-lg sm:flex md:left-10">
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-success/15 text-success">
          <Check className="h-3.5 w-3.5" />
        </span>
        <div className="text-xs">
          <div className="font-medium text-foreground">Share invitation sent</div>
          <div className="text-muted-foreground">Signed in your wallet</div>
        </div>
      </div>
    </div>
  );
}
