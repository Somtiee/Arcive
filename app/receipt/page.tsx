"use client";

import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Loader2 } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { ArciveLogomark } from "@/components/brand/Logo";
import { Badge } from "@/components/ui/badge";
import { CheckRow } from "@/components/verification/check-row";
import { HashCopy } from "@/components/verification/hash-copy";
import { arcTxExplorerUrl } from "@/lib/arc/transactions";
import { formatUsdcDisplay } from "@/lib/arc/payments";
import { getNetworkConfig } from "@/lib/config/networks";
import { reverifyPublicReceipt, type LiveReverification } from "@/lib/verification/live-receipt";
import { decodePublicReceipt, type PublicReceipt } from "@/lib/verification/share-receipt";
import { overallLabel, type VerificationStatus } from "@/lib/verification/sources";

function decodeFromFragment(): { receipt: PublicReceipt | null; error: string | null } {
  if (typeof window === "undefined") return { receipt: null, error: null };
  const fragment = window.location.hash.replace(/^#/, "");
  if (!fragment) return { receipt: null, error: "This link has no receipt in it." };
  try {
    return { receipt: decodePublicReceipt(fragment), error: null };
  } catch (err) {
    return { receipt: null, error: err instanceof Error ? err.message : "Could not decode the receipt." };
  }
}

function statusVariant(status: VerificationStatus) {
  if (status === "verified") return "success" as const;
  if (status === "failed" || status === "metadata-mismatch") return "destructive" as const;
  return "warning" as const;
}

type LiveState = { data?: LiveReverification; isLoading: boolean; isError: boolean; error: unknown };

export default function PublicReceiptPage() {
  const [{ receipt, error }] = React.useState(decodeFromFragment);
  const live = useQuery({
    queryKey: ["receipt-live", receipt?.receiptId, receipt?.arc?.txHash, receipt?.storage?.morseFileId],
    enabled: !!receipt,
    queryFn: () => reverifyPublicReceipt(receipt!),
    staleTime: 60_000,
    retry: 1,
  });

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3 md:px-8">
          <Link href="/" className="flex min-w-0 items-center gap-2">
            <ArciveLogomark size={24} />
            <span className="truncate text-sm font-semibold tracking-wider">ARCIVE · Receipt</span>
          </Link>
          {live.data ? <Badge variant={statusVariant(live.data.overall)}>Live: {overallLabel(live.data.overall)}</Badge> : null}
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-6 md:px-8">
        {error ? (
          <h1 className="mb-3 text-2xl font-semibold tracking-tight">Verification receipt</h1>
        ) : null}
        {error ? (
          <div role="alert" className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4 shrink-0" /> {error}
          </div>
        ) : !receipt ? (
          <div className="text-sm text-muted-foreground">Reading receipt…</div>
        ) : (
          <ReceiptBody receipt={receipt} live={live} />
        )}
        <section className="mt-8 rounded-md border border-border bg-surface p-4 text-xs text-muted-foreground">
          <h2 className="mb-1 text-sm font-semibold text-foreground">What this page can and cannot show</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>The status at the top is re-checked live from Arc, Sui and Walrus using the identifiers in this link. It does not trust what the link says.</li>
            <li>For an encrypted file, the digest shown is of the stored ciphertext. This page cannot see or prove what plaintext is inside, and cannot test whether Seal releases a key to anyone.</li>
            <li>No keys, session material, file names or plaintext digests are in this link. Wallet addresses appear only if the sender chose to include them, though anyone can still look them up from the transaction itself.</li>
          </ul>
        </section>
      </main>
    </div>
  );
}

function ReceiptBody({ receipt, live }: { receipt: PublicReceipt; live: LiveState }) {
  const sameNetwork = receipt.network === getNetworkConfig().sui.tier;
  return (
    <div className="flex flex-col gap-6">
      <section className="min-w-0">
        <h1 className="break-words text-2xl font-semibold tracking-tight">{receipt.title ?? "Verification receipt"}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Receipt <span className="break-all font-mono">{receipt.receiptId}</span> · shared {new Date(receipt.generatedAt).toLocaleString()} ·{" "}
          <Badge variant="muted">{receipt.network}</Badge>
        </p>
      </section>

      {receipt.arc ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Payment on Arc</h2>
          <HashCopy label="Arc tx" value={receipt.arc.txHash} />
          {receipt.arc.purchaseId ? <HashCopy label="Purchase" value={`#${receipt.arc.purchaseId}`} /> : null}
          {receipt.arc.listingId ? <HashCopy label="Listing" value={`#${receipt.arc.listingId}`} /> : null}
          {receipt.arc.priceWei ? <p className="text-xs text-muted-foreground">Price recorded: {formatUsdcDisplay(BigInt(receipt.arc.priceWei))}</p> : null}
          {live.data?.blockTimeMs ? <p className="text-xs text-muted-foreground">Block time (from Arc): {new Date(live.data.blockTimeMs).toLocaleString()}</p> : null}
          {sameNetwork ? (
            <a href={arcTxExplorerUrl(receipt.arc.txHash)} target="_blank" rel="noreferrer noopener" className="text-xs text-primary underline">
              View on the Arc explorer
            </a>
          ) : null}
        </section>
      ) : null}

      {receipt.storage ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Storage</h2>
          <HashCopy label="Morse entry" value={receipt.storage.morseFileId} />
          <HashCopy label="Walrus blob" value={receipt.storage.walrusBlobId} />
          {receipt.storage.storedDigest ? (
            <HashCopy label={receipt.storage.encrypted ? "SHA-256 of ciphertext" : "SHA-256 of file"} value={receipt.storage.storedDigest} />
          ) : null}
        </section>
      ) : null}

      {receipt.access ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Access on Sui</h2>
          {receipt.access.recipient ? <HashCopy label="Sui recipient" value={receipt.access.recipient} /> : null}
          {receipt.access.suiAuthorizationDigest ? <HashCopy label="Sui tx" value={receipt.access.suiAuthorizationDigest} /> : null}
        </section>
      ) : null}

      <section>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Live checks</h2>
        {live.isLoading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Re-checking on Arc, Sui and Walrus…
          </div>
        ) : live.isError ? (
          <div role="alert" className="text-sm text-warning">
            Live re-check failed: {live.error instanceof Error ? live.error.message : "network error"}. Nothing below is verified.
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {live.data?.checks.map((c) => <CheckRow key={c.id} check={c} />)}
          </div>
        )}
      </section>

      <details className="rounded-md border border-border p-3">
        <summary className="cursor-pointer text-sm font-semibold">
          What the sender&apos;s snapshot claimed ({overallLabel(receipt.overall)}). This page has not verified it
        </summary>
        <div className="mt-3 flex flex-col gap-2">
          {receipt.checks.map((c) => (
            <CheckRow key={c.id} check={c} />
          ))}
        </div>
      </details>
    </div>
  );
}
