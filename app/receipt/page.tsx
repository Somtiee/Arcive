"use client";

import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { ArciveLogomark } from "@/components/brand/Logo";
import { Badge } from "@/components/ui/badge";
import { CheckRow } from "@/components/verification/check-row";
import { HashCopy } from "@/components/verification/hash-copy";
import { decodePublicReceipt, type PublicReceipt } from "@/lib/verification/share-receipt";
import { STATUS_LABEL } from "@/lib/verification/sources";

function decodeFromFragment(): { receipt: PublicReceipt | null; error: string | null } {
  if (typeof window === "undefined") return { receipt: null, error: null };
  const fragment = window.location.hash.replace(/^#/, "");
  if (!fragment) return { receipt: null, error: "No receipt payload in URL fragment." };
  try {
    return { receipt: decodePublicReceipt(fragment), error: null };
  } catch (err) {
    return { receipt: null, error: err instanceof Error ? err.message : "Could not decode receipt." };
  }
}

export default function PublicReceiptPage() {
  const [state] = React.useState(decodeFromFragment);
  const { receipt, error } = state;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-screen-2xl items-center justify-between px-4 py-3 md:px-8">
          <Link href="/dashboard" className="flex items-center gap-2">
            <ArciveLogomark size={24} />
            <span className="text-sm font-semibold tracking-wider">ARCIVE · Verification receipt</span>
          </Link>
          {receipt ? <Badge variant={receipt.overall === "verified" ? "success" : receipt.overall === "failed" ? "destructive" : "warning"}>{STATUS_LABEL[receipt.overall]}</Badge> : null}
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-6 md:px-8">
        {error ? (
          <div className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
            <AlertTriangle className="h-4 w-4" /> {error}
          </div>
        ) : !receipt ? (
          <div className="text-sm text-muted-foreground">Decoding receipt…</div>
        ) : (
          <ReceiptBody receipt={receipt} />
        )}
        <section className="mt-8 rounded-md border border-border bg-surface p-4 text-xs text-muted-foreground">
          <h3 className="mb-1 text-sm font-semibold text-foreground">What this page can and cannot establish</h3>
          <ul className="list-disc space-y-1 pl-5">
            <li>What an external viewer CAN verify: the on-chain receipts named here (Arc tx, Sui tx) and the stored-digest match against the Walrus blob.</li>
            <li>What this page CANNOT prove on its own: that any specific plaintext is behind the digest, or that Seal will release the decryption key — only the actual key-release process can.</li>
            <li>No encryption keys, session material, or plaintext metadata are embedded in this URL.</li>
          </ul>
        </section>
      </main>
    </div>
  );
}

function ReceiptBody({ receipt }: { receipt: PublicReceipt }) {
  return (
    <div className="flex flex-col gap-6">
      <section>
        <h1 className="text-2xl font-semibold tracking-tight">{receipt.title ?? "Verification receipt"}</h1>
        <p className="text-sm text-muted-foreground">
          Receipt {receipt.receiptId} · generated {new Date(receipt.generatedAt).toLocaleString()} · network{" "}
          <Badge variant="muted">{receipt.tier}</Badge>
        </p>
      </section>

      {receipt.arc ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Payment</h2>
          {receipt.arc.txHash ? <HashCopy label="Arc tx" value={receipt.arc.txHash} /> : null}
          {receipt.arc.marketplace ? <HashCopy label="Marketplace" value={receipt.arc.marketplace} /> : null}
          {receipt.arc.purchaseId ? <HashCopy label="Purchase #" value={receipt.arc.purchaseId} /> : null}
          {receipt.arc.listingId ? <HashCopy label="Listing #" value={receipt.arc.listingId} /> : null}
          {receipt.arc.explorerUrl ? (
            <a href={receipt.arc.explorerUrl} target="_blank" rel="noreferrer noopener" className="text-xs text-primary underline">
              View on Arc Explorer
            </a>
          ) : null}
        </section>
      ) : null}

      {receipt.storage ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Storage</h2>
          {receipt.storage.morseFileId ? <HashCopy label="Morse" value={receipt.storage.morseFileId} /> : null}
          {receipt.storage.walrusBlobId ? <HashCopy label="Walrus" value={receipt.storage.walrusBlobId} /> : null}
          {receipt.storage.storedDigestExpected ? (
            <HashCopy label="Stored digest (expected, sha256 hex)" value={receipt.storage.storedDigestExpected} />
          ) : null}
          {receipt.storage.storedDigestObserved ? (
            <HashCopy label="Stored digest (observed)" value={receipt.storage.storedDigestObserved} />
          ) : null}
        </section>
      ) : null}

      {receipt.access ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Access</h2>
          {receipt.access.recipient ? <HashCopy label="Sui recipient" value={receipt.access.recipient} /> : null}
          {receipt.access.suiAuthorizationDigest ? <HashCopy label="Sui tx digest" value={receipt.access.suiAuthorizationDigest} /> : null}
          <p className="text-xs text-muted-foreground">
            Member check at time of generation: {receipt.access.isMember === null ? "unknown" : receipt.access.isMember ? "YES" : "NO"}.
            Verify live on the Verification Centre for a current result.
          </p>
        </section>
      ) : null}

      <section>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">All checks</h2>
        <div className="flex flex-col gap-2">
          {receipt.checks.map((c) => (
            <CheckRow key={c.id} check={c} />
          ))}
        </div>
      </section>
    </div>
  );
}
