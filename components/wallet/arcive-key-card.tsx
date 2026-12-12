"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Copy, Eye, KeyRound } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getNetworkConfig } from "@/lib/config/networks";
import {
  exportArciveKey,
  forgetArciveKey,
  getArciveKeyServerState,
  getArciveKeyState,
  subscribeArciveKey,
} from "@/lib/sui/arcive-key-wallet";
import { getSuiBalance, getWALBalance } from "@/lib/sui/wallet";

export function useArciveKey() {
  return React.useSyncExternalStore(subscribeArciveKey, getArciveKeyState, getArciveKeyServerState);
}

const copy = (text: string, what: string) =>
  navigator.clipboard.writeText(text).then(
    () => toast.success(`${what} copied.`),
    () => toast.error("Could not copy."),
  );

/** Explains the ARCIVE key, shows its address and balances, and exports it behind a clear warning. */
export function ArciveKeyCard() {
  const key = useArciveKey();
  const network = getNetworkConfig().sui;
  const [exportOpen, setExportOpen] = React.useState(false);

  const balances = useQuery({
    queryKey: ["arcive-key", "balances", network.tier, key.suiAddress],
    enabled: !!key.suiAddress,
    queryFn: async () => {
      const [sui, wal] = await Promise.all([getSuiBalance(key.suiAddress!), getWALBalance(key.suiAddress!)]);
      return { sui: sui.totalSui, wal: wal.totalWal };
    },
    refetchInterval: 20_000,
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-5 w-5" /> ARCIVE key
          {key.connected ? <Badge variant="success">In use</Badge> : null}
        </CardTitle>
        <CardDescription>
          A Sui key created from your Arc wallet, so you can use ARCIVE without a separate Sui wallet. Choose{" "}
          <strong className="text-foreground">ARCIVE Key</strong> when ARCIVE asks you to connect a Sui wallet; your Arc
          wallet signs one message and the same Arc account always gets the same key.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ul className="flex flex-col gap-1.5 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs">
          <li className="flex gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            Only sign the &ldquo;ARCIVE key&rdquo; message on ARCIVE. Anyone with that signature controls this key.
          </li>
          <li className="flex gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
            It lives in this browser tab, like a hot wallet. Keep only small amounts of SUI and WAL on it.
          </li>
        </ul>

        {key.suiAddress ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <span className="text-xs text-muted-foreground">Sui address</span>
              <div className="flex items-center gap-2">
                <code className="min-w-0 flex-1 break-all rounded-md border border-border bg-surface px-3 py-2 font-mono text-xs">
                  {key.suiAddress}
                </code>
                <Button variant="outline" size="sm" onClick={() => void copy(key.suiAddress!, "Address")}>
                  <Copy className="h-4 w-4" /> Copy
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
              <span>
                <span className="text-muted-foreground">SUI </span>
                {balances.data ? balances.data.sui.toFixed(4) : balances.isLoading ? "…" : "n/a"}
              </span>
              <span>
                <span className="text-muted-foreground">WAL </span>
                {balances.data ? balances.data.wal.toFixed(4) : balances.isLoading ? "…" : "n/a"}
              </span>
              <span className="text-xs text-muted-foreground">
                {network.tier === "mainnet"
                  ? "Uploads need SUI for fees and WAL for storage. Send them to this address from any Sui wallet."
                  : "On Testnet, get SUI from the Sui faucet and WAL from the Walrus faucet."}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setExportOpen(true)}>
                <Eye className="h-4 w-4" /> Export key
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  forgetArciveKey();
                  toast.message("ARCIVE key removed from this tab. Your Arc wallet can recreate it at any time.");
                }}
              >
                Forget in this tab
              </Button>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {key.arcReady
              ? "Not created in this tab yet. Connect a Sui wallet and pick ARCIVE Key."
              : "Connect your Arc wallet first; the ARCIVE key is created from it."}
          </p>
        )}
      </CardContent>
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} />
    </Card>
  );
}

function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [understood, setUnderstood] = React.useState(false);
  const [secret, setSecret] = React.useState<string | null>(null);
  const close = () => {
    setUnderstood(false);
    setSecret(null);
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : close())}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-warning" /> Export your ARCIVE key
          </DialogTitle>
          <DialogDescription>
            This shows the private key itself. You can import it into a Sui wallet such as Slush (Add account, Import
            private key) to manage the same address there.
          </DialogDescription>
        </DialogHeader>
        <ul className="list-disc space-y-1.5 pl-5 text-sm">
          <li>Anyone who sees this key can take every coin and file it controls. ARCIVE cannot undo that.</li>
          <li>Never paste it into a website, a chat or a form. No one from ARCIVE will ever ask for it.</li>
          <li>Make sure no one can see your screen.</li>
        </ul>
        {secret ? (
          <div className="flex flex-col gap-2">
            <code className="break-all rounded-md border border-destructive/40 bg-destructive/10 p-3 font-mono text-xs">{secret}</code>
            <Button variant="outline" size="sm" onClick={() => void copy(secret, "Private key")}>
              <Copy className="h-4 w-4" /> Copy private key
            </Button>
          </div>
        ) : (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} />
            I understand that anyone with this key controls its funds and files.
          </label>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={close}>
            {secret ? "Done" : "Cancel"}
          </Button>
          {secret ? null : (
            <Button
              variant="destructive"
              disabled={!understood}
              onClick={() => {
                const value = exportArciveKey();
                if (value) setSecret(value);
                else toast.error("The ARCIVE key is not loaded in this tab.");
              }}
            >
              <Eye className="h-4 w-4" /> Show private key
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
