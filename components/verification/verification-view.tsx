"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, FileSearch, Loader2, Receipt, ShieldCheck, XCircle } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useAccount } from "wagmi";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { CheckRow } from "@/components/verification/check-row";
import { HashCopy } from "@/components/verification/hash-copy";
import { verifyArcPayment, type ArcPaymentVerification } from "@/lib/verification/arc-verification";
import { verifyArciveFile, type FileVerification } from "@/lib/verification/file-verification";
import { verifySuiAuthorization, type SuiAuthorizationVerification } from "@/lib/verification/sui-verification";
import { buildReceipt, type ProofReceipt } from "@/lib/verification/receipt";
import { rollupStatus, STATUS_LABEL, type VerificationStatus } from "@/lib/verification/sources";
import { buildReceiptShareUrl, encodePublicReceipt, toPublicReceipt } from "@/lib/verification/share-receipt";
import { useCurrentAccount } from "@mysten/dapp-kit";
import { readFileIndex, useFileIndex } from "@/lib/storage/file-index";
import { listPurchases, type PurchaseRecord } from "@/lib/arc/purchase-store";
import { formatUsdcDisplay } from "@/lib/arc/payments";
import { getNetworkConfig } from "@/lib/config/networks";
import type { ArciveFileRecord } from "@/lib/storage/types";

export function VerificationView() {
  const tier = getNetworkConfig().arc.tier;
  const sui = useCurrentAccount();
  const arc = useAccount();
  const index = useFileIndex(tier, sui?.address ?? null);
  const purchases = React.useMemo(
    () => (arc.address ? [...listPurchases("buyer", arc.address), ...listPurchases("seller", arc.address)] : []),
    [arc.address],
  );

  const [selectedFile, setSelectedFile] = React.useState<ArciveFileRecord | null>(null);
  const [selectedPurchase, setSelectedPurchase] = React.useState<PurchaseRecord | null>(null);

  const recentFiles = index.files.filter((f) => !f.trashedAt).slice(0, 12);

  return (
    <div className="flex flex-col gap-6">
      <Overview files={recentFiles} purchases={purchases} />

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
  const arcTxs = purchases.filter((p) => p.arcTxHash).length;
  const suiTxs = purchases.filter((p) => p.suiAuthorizationDigest).length;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Stat icon={<FileSearch className="h-4 w-4 text-primary" />} label="Files in index" value={files.length} />
      <Stat icon={<ShieldCheck className="h-4 w-4 text-primary" />} label="Available" value={files.filter((f) => f.availability === "available" || f.availability === "expiring").length} />
      <Stat icon={<Receipt className="h-4 w-4 text-primary" />} label="Arc payments" value={arcTxs} />
      <Stat icon={<Clock className="h-4 w-4 text-primary" />} label="Sui tx records" value={suiTxs} />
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
      className={`flex flex-col items-start gap-1 rounded-md border bg-surface p-3 text-left transition-colors ${selected ? "border-primary/50" : "border-border hover:border-border-strong"}`}
    >
      <div className="truncate text-sm font-semibold">{file.name}</div>
      <div className="truncate text-[11px] text-muted-foreground">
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
      className={`flex flex-col items-start gap-1 rounded-md border bg-surface p-3 text-left transition-colors ${selected ? "border-primary/50" : "border-border hover:border-border-strong"}`}
    >
      <div className="text-sm font-semibold">Listing #{purchase.listingId}</div>
      <div className="truncate text-[11px] text-muted-foreground">
        {purchase.purchaseId ? `Purchase #${purchase.purchaseId} · ` : ""}
        {purchase.arcTxHash ? `${purchase.arcTxHash.slice(0, 10)}…` : "No Arc tx recorded"}
        {purchase.priceWei !== "0" ? ` · ${formatUsdcDisplay(BigInt(purchase.priceWei))}` : ""}
      </div>
    </button>
  );
}

function VerificationPanel({ file, purchase }: { file: ArciveFileRecord | null; purchase: PurchaseRecord | null }) {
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

  const receipt = React.useMemo<ProofReceipt | null>(() => {
    if (!fileQuery.data && !paymentQuery.data && !accessQuery.data) return null;
    return buildReceipt({ file: fileQuery.data ?? null, payment: paymentQuery.data ?? null, access: accessQuery.data ?? null });
  }, [fileQuery.data, paymentQuery.data, accessQuery.data]);

  const share = useMutation({
    mutationFn: async () => {
      if (!receipt) throw new Error("Nothing to share");
      const pub = toPublicReceipt(receipt, { publishFileName: false, publishDescription: false, publishOwnerAddresses: true }, null);
      const encoded = encodePublicReceipt(pub);
      const url = buildReceiptShareUrl(window.location.origin, encoded);
      await navigator.clipboard.writeText(url).catch(() => undefined);
      return url;
    },
    onSuccess: (url) => toast.success(`Receipt URL copied (${url.length} chars)`),
    onError: (err) => toast.error(err instanceof Error ? err.message : "Could not share"),
  });

  if (!file && !purchase) {
    return <EmptyState variant="compact" title="Select something to verify" description="Pick a file or a purchase from the lists." />;
  }

  const loading = fileQuery.isLoading || paymentQuery.isLoading || accessQuery.isLoading;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <OverallBadge receipt={receipt} loading={loading} />
        <Button size="sm" variant="outline" onClick={() => share.mutate()} disabled={!receipt || share.isPending}>
          {share.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Shareable receipt
        </Button>
      </div>

      {file ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">File</h3>
          <HashCopy label="Morse" value={file.morseFileId} />
          <HashCopy label="Walrus" value={file.walrusBlobId} />
          {fileQuery.data?.checks.map((c) => <CheckRow key={c.id} check={c} />)}
        </section>
      ) : null}

      {purchase ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Arc payment</h3>
          {purchase.arcTxHash ? <HashCopy label="Arc tx" value={purchase.arcTxHash} /> : null}
          {paymentQuery.data?.checks.map((c) => <CheckRow key={c.id} check={c} />)}
        </section>
      ) : null}

      {purchase?.morseFileId && purchase.buyerSuiAddress ? (
        <section className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Sui authorization</h3>
          {accessQuery.data?.checks.map((c) => <CheckRow key={c.id} check={c} />)}
        </section>
      ) : null}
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
      <strong>Overall: {STATUS_LABEL[status]}</strong>
    </div>
  );
}
