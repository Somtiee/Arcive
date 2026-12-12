"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, FileSearch, KeyRound, Loader2, Receipt, Share2, ShieldCheck, XCircle } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useAccount } from "wagmi";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { CheckRow } from "@/components/verification/check-row";
import { HashCopy } from "@/components/verification/hash-copy";
import { verifyArcPayment, type ArcPaymentVerification } from "@/lib/verification/arc-verification";
import { runDecryptTest, verifyArciveFile, type FileVerification } from "@/lib/verification/file-verification";
import { verifySuiAuthorization, type SuiAuthorizationVerification } from "@/lib/verification/sui-verification";
import { buildReceipt, type ProofReceipt } from "@/lib/verification/receipt";
import { overallLabel, rollupStatus, type VerificationCheck, type VerificationStatus } from "@/lib/verification/sources";
import {
  buildReceiptShareUrl,
  DEFAULT_RECEIPT_PRIVACY,
  encodePublicReceipt,
  toPublicReceipt,
  type ReceiptPrivacy,
} from "@/lib/verification/share-receipt";
import { getListingMetadata } from "@/lib/arc/listing-metadata";
import { useStorageEngine } from "@/lib/storage/use-storage-engine";
import { useCurrentAccount } from "@mysten/dapp-kit";
import { readFileIndex, useFileIndex } from "@/lib/storage/file-index";
import { usePurchases, type PurchaseRecord } from "@/lib/arc/purchase-store";
import { formatUsdcDisplay } from "@/lib/arc/payments";
import { getNetworkConfig } from "@/lib/config/networks";
import type { ArciveFileRecord } from "@/lib/storage/types";

export function VerificationView() {
  const tier = getNetworkConfig().arc.tier;
  const sui = useCurrentAccount();
  const arc = useAccount();
  const index = useFileIndex(tier, sui?.address ?? null);
  const bought = usePurchases("buyer", arc.address ?? null);
  const sold = usePurchases("seller", arc.address ?? null);
  const purchases = React.useMemo(() => [...bought, ...sold], [bought, sold]);

  const [selectedFile, setSelectedFile] = React.useState<ArciveFileRecord | null>(null);
  const [selectedPurchase, setSelectedPurchase] = React.useState<PurchaseRecord | null>(null);
  const [showAllFiles, setShowAllFiles] = React.useState(false);

  const liveFiles = index.files.filter((f) => !f.trashedAt);
  const recentFiles = showAllFiles ? liveFiles : liveFiles.slice(0, 12);

  return (
    <div className="flex flex-col gap-6">
      <Overview files={liveFiles} purchases={purchases} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Files</h2>
          {recentFiles.length === 0 ? (
            <EmptyState variant="compact" title="No files yet" description="Upload a file to run verification against the chain." />
          ) : (
            recentFiles.map((file) => (
              <FileRow
                key={file.id}
                file={file}
                selected={selectedFile?.id === file.id}
                onSelect={() => {
                  setSelectedFile(file);
                  setSelectedPurchase(null);
                }}
              />
            ))
          )}
          {liveFiles.length > 12 ? (
            <button type="button" className="self-start text-xs text-primary underline" onClick={() => setShowAllFiles((v) => !v)}>
              {showAllFiles ? "Show recent only" : `Show all ${liveFiles.length} files`}
            </button>
          ) : null}
        </div>
        <div className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Purchases</h2>
          {purchases.length === 0 ? (
            <EmptyState variant="compact" title="No purchases yet" description="Buy or sell a listing to verify its on-chain payment." />
          ) : (
            purchases.map((p) => (
              <PurchaseRow
                key={p.key}
                purchase={p}
                selected={selectedPurchase?.key === p.key}
                onSelect={() => {
                  setSelectedPurchase(p);
                  if (p.morseFileId) {
                    const match = readFileIndex(tier, sui?.address ?? "").files.find((f) => f.morseFileId === p.morseFileId);
                    if (match) setSelectedFile(match);
                  }
                }}
              />
            ))
          )}
        </div>
        <div className="lg:col-span-1">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-muted-foreground">Verification result</h2>
          <VerificationPanel file={selectedFile} purchase={selectedPurchase} />
        </div>
      </div>
    </div>
  );
}

function Overview({ files, purchases }: { files: ArciveFileRecord[]; purchases: PurchaseRecord[] }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat icon={<FileSearch className="h-4 w-4 text-primary" />} label="Files" value={files.length} />
        <Stat icon={<ShieldCheck className="h-4 w-4 text-primary" />} label="Encrypted files" value={files.filter((f) => f.encryption === "seal").length} />
        <Stat icon={<Receipt className="h-4 w-4 text-primary" />} label="Purchases with an Arc tx" value={purchases.filter((p) => p.arcTxHash).length} />
        <Stat icon={<Clock className="h-4 w-4 text-primary" />} label="Sui authorizations" value={purchases.filter((p) => p.suiAuthorizationDigest).length} />
      </div>
      <p className="text-[11px] text-muted-foreground">
        These counts come from this browser&apos;s ARCIVE index. Nothing is verified until you select an item and its checks run against Arc, Sui and Walrus.
      </p>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <Card className="flex items-center gap-3 p-3">
      <div>{icon}</div>
      <div className="flex flex-col">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className="text-lg font-semibold">{value}</span>
      </div>
    </Card>
  );
}

function FileRow({ file, selected, onSelect }: { file: ArciveFileRecord; selected: boolean; onSelect(): void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex w-full min-w-0 flex-col items-start gap-1 rounded-md border bg-surface p-3 text-left transition-colors ${selected ? "border-primary/50" : "border-border hover:border-border-strong"}`}
    >
      <div className="w-full truncate text-sm font-semibold">{file.name}</div>
      <div className="w-full truncate text-[11px] text-muted-foreground">
        {file.encryption === "seal" ? "Encrypted" : "Public"} · {file.size.toLocaleString()} bytes · Morse {file.morseFileId.slice(0, 10)}…
      </div>
    </button>
  );
}

function PurchaseRow({ purchase, selected, onSelect }: { purchase: PurchaseRecord; selected: boolean; onSelect(): void }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`flex w-full min-w-0 flex-col items-start gap-1 rounded-md border bg-surface p-3 text-left transition-colors ${selected ? "border-primary/50" : "border-border hover:border-border-strong"}`}
    >
      <div className="text-sm font-semibold">Listing #{purchase.listingId}</div>
      <div className="w-full truncate text-[11px] text-muted-foreground">
        {purchase.purchaseId ? `Purchase #${purchase.purchaseId} · ` : ""}
        {purchase.arcTxHash ? `${purchase.arcTxHash.slice(0, 10)}…` : "No Arc tx recorded"}
        {purchase.priceWei !== "0" ? ` · ${formatUsdcDisplay(BigInt(purchase.priceWei))}` : ""}
      </div>
    </button>
  );
}

function VerificationPanel({ file, purchase }: { file: ArciveFileRecord | null; purchase: PurchaseRecord | null }) {
  const engine = useStorageEngine();
  const network = getNetworkConfig().sui.tier;
  const [decryptChecks, setDecryptChecks] = React.useState<{ fileId: string; checks: VerificationCheck[] } | null>(null);
  const [privacy, setPrivacy] = React.useState<ReceiptPrivacy>(DEFAULT_RECEIPT_PRIVACY);
  const listingTitle = purchase ? getListingMetadata(purchase.tier, purchase.sellerArcAddress, purchase.listingId)?.title ?? null : null;

  const fileQuery = useQuery<FileVerification | null>({
    queryKey: ["verify", "file", file?.id ?? null],
    enabled: !!file,
    queryFn: () => (file ? verifyArciveFile(file) : Promise.resolve(null)),
    staleTime: 10_000,
  });
  const paymentQuery = useQuery<ArcPaymentVerification | null>({
    queryKey: ["verify", "arc", purchase?.arcTxHash ?? null],
    enabled: !!purchase?.arcTxHash,
    queryFn: () =>
      purchase?.arcTxHash
        ? verifyArcPayment(purchase.arcTxHash, {
            expectedListingId: BigInt(purchase.listingId),
            expectedBuyer: purchase.buyerArcAddress as `0x${string}`,
            expectedSeller: purchase.sellerArcAddress as `0x${string}`,
          })
        : Promise.resolve(null),
    staleTime: 10_000,
  });
  const accessQuery = useQuery<SuiAuthorizationVerification | null>({
    queryKey: ["verify", "sui", purchase?.morseFileId, purchase?.buyerSuiAddress ?? ""],
    enabled: !!purchase?.morseFileId && !!purchase?.buyerSuiAddress,
    queryFn: () =>
      purchase?.morseFileId && purchase?.buyerSuiAddress
        ? verifySuiAuthorization({
            morseFileId: purchase.morseFileId,
            recipient: purchase.buyerSuiAddress,
            suiAuthorizationDigest: purchase.suiAuthorizationDigest,
          })
        : Promise.resolve(null),
    staleTime: 10_000,
  });

  const decrypt = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Pick a file first.");
      const session = await engine.sealSession();
      const adapter = await engine.createAdapter();
      return { fileId: file.id, checks: await runDecryptTest(adapter, file, session) };
    },
    onSuccess: (result) => setDecryptChecks(result),
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not run the decrypt test."),
  });
  const extraChecks = React.useMemo(
    () => (decryptChecks && file && decryptChecks.fileId === file.id ? decryptChecks.checks : []),
    [decryptChecks, file],
  );

  const receipt = React.useMemo<ProofReceipt | null>(() => {
    if (!fileQuery.data && !paymentQuery.data && !accessQuery.data) return null;
    return buildReceipt({
      network,
      file: fileQuery.data ?? null,
      payment: paymentQuery.data ?? null,
      access: accessQuery.data ?? null,
      extraChecks,
    });
  }, [network, fileQuery.data, paymentQuery.data, accessQuery.data, extraChecks]);

  const share = useMutation({
    mutationFn: async () => {
      if (!receipt) throw new Error("Nothing to share yet.");
      const encoded = encodePublicReceipt(toPublicReceipt(receipt, privacy, listingTitle));
      const url = buildReceiptShareUrl(window.location.origin, encoded);
      await navigator.clipboard.writeText(url);
      return url;
    },
    onSuccess: () => toast.success("Receipt link copied. Anyone who opens it re-checks it live."),
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not copy the receipt link."),
  });

  if (!file && !purchase) {
    return <EmptyState variant="compact" title="Select something to verify" description="Pick a file or a purchase from the lists." />;
  }

  const loading = fileQuery.isLoading || paymentQuery.isLoading || accessQuery.isLoading;
  const canDecrypt = file?.encryption === "seal" && !!engine.account && engine.profile.privateStorageSupported;

  return (
    <div className="flex flex-col gap-3">
      <OverallBadge receipt={receipt} loading={loading} />

      {file ? (
        <section className="flex flex-col gap-2" aria-label="File checks">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">File</h3>
          <HashCopy label="Morse" value={file.morseFileId} />
          <HashCopy label="Walrus" value={file.walrusBlobId} />
          {receipt?.allChecks.filter((c) => fileQuery.data?.checks.some((f) => f.id === c.id) || extraChecks.some((e) => e.id === c.id)).map((c) => (
            <CheckRow key={c.id} check={c} />
          ))}
          {file.encryption === "seal" ? (
            <Button size="sm" variant="outline" onClick={() => decrypt.mutate()} disabled={!canDecrypt || decrypt.isPending} className="self-start">
              {decrypt.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              Run decrypt test
            </Button>
          ) : null}
        </section>
      ) : null}

      {purchase ? (
        <section className="flex flex-col gap-2" aria-label="Arc payment checks">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Arc payment</h3>
          {purchase.arcTxHash ? (
            <HashCopy label="Arc tx" value={purchase.arcTxHash} />
          ) : (
            <p className="text-xs text-muted-foreground">No Arc transaction is recorded for this purchase in this browser, so there is nothing to verify.</p>
          )}
          {paymentQuery.data?.checks.map((c) => <CheckRow key={c.id} check={c} />)}
        </section>
      ) : null}

      {purchase?.morseFileId && purchase.buyerSuiAddress ? (
        <section className="flex flex-col gap-2" aria-label="Sui access checks">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Access on Sui</h3>
          {accessQuery.data?.checks.map((c) => <CheckRow key={c.id} check={c} />)}
        </section>
      ) : null}

      <section className="flex flex-col gap-2 rounded-md border border-border p-3" aria-label="Share receipt">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Share a receipt</h3>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={privacy.publishAddresses}
            onChange={(e) => setPrivacy((p) => ({ ...p, publishAddresses: e.target.checked }))}
          />
          Include wallet addresses
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={privacy.publishTitle}
            disabled={!listingTitle}
            onChange={(e) => setPrivacy((p) => ({ ...p, publishTitle: e.target.checked }))}
          />
          Include the listing title{listingTitle ? "" : " (no listing title)"}
        </label>
        <p className="text-[11px] text-muted-foreground">File names, keys and plaintext digests are never included.</p>
        <Button size="sm" variant="outline" className="self-start" onClick={() => share.mutate()} disabled={!receipt || loading || share.isPending}>
          {share.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
          Copy receipt link
        </Button>
      </section>
    </div>
  );
}

function OverallBadge({ receipt, loading }: { receipt: ProofReceipt | null; loading: boolean }) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-md border border-border bg-surface p-3 text-sm">
        <Loader2 className="h-4 w-4 animate-spin" /> Running verification…
      </div>
    );
  }
  const status: VerificationStatus = receipt ? rollupStatus(receipt.allChecks) : "not-checked";
  const tone =
    status === "verified"
      ? "border-success/40 bg-success/10 text-success"
      : status === "failed" || status === "metadata-mismatch"
        ? "border-destructive/40 bg-destructive/10 text-destructive"
        : status === "blob-unavailable" || status === "storage-expired" || status === "network-error" || status === "rate-limited"
          ? "border-warning/40 bg-warning/10 text-warning"
          : "border-border bg-surface text-muted-foreground";
  const icon =
    status === "verified" ? <CheckCircle2 className="h-4 w-4" /> : status === "failed" || status === "metadata-mismatch" ? <XCircle className="h-4 w-4" /> : <Clock className="h-4 w-4" />;
  return (
    <div className={`flex items-center gap-2 rounded-md border p-3 text-sm ${tone}`}>
      {icon}
      <strong>Overall: {overallLabel(status)}</strong>
    </div>
  );
}
