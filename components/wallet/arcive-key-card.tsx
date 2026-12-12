"use client";

import { AlertTriangle, KeyRound, Wallet } from "lucide-react";
import { useRouter } from "next/navigation";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useArciveKey } from "@/lib/sui/use-arcive-key";

/** Explains the ARCIVE key in Settings and points to the Wallet tab, where it is managed. */
export function ArciveKeyCard() {
  const key = useArciveKey();
  const router = useRouter();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <KeyRound className="h-5 w-5" /> ARCIVE key
          {key.connected ? <Badge variant="success">In use{key.keyNumber && key.keyNumber > 1 ? ` · key #${key.keyNumber}` : ""}</Badge> : null}
        </CardTitle>
        <CardDescription>
          Use ARCIVE without a separate Sui wallet. Choose <strong className="text-foreground">ARCIVE Key</strong> when ARCIVE asks
          you to connect a Sui wallet: your Arc wallet signs one message and gets its own Sui wallet, the same one in any
          browser.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="flex gap-2 rounded-md border border-warning/40 bg-warning/10 p-3 text-xs">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
          Only sign the &ldquo;ARCIVE key&rdquo; message on ARCIVE, and keep small amounts on the key: it is a hot wallet.
        </p>
        <div>
          <Button variant="outline" size="sm" onClick={() => router.push("/dashboard?view=wallet")}>
            <Wallet className="h-4 w-4" /> {key.connected ? "Open Wallet" : "Set up in Wallet"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
