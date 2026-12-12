"use client";

import { CheckCircle2, Globe, Loader2, Lock } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useAccount, useChainId } from "wagmi";

import { CATEGORY_LABEL } from "@/components/marketplace/category";
import { PublicDownloadButton } from "@/components/marketplace/public-download-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { SettlementStatusBadge } from "@/components/payments/listing-status-badge";
import { PurchaseSummary } from "@/components/payments/purchase-summary";
import { useSignAccessClaim } from "@/lib/arc/use-access-claim";
import { encodeSignedClaim, buildClaimShareUrl } from "@/lib/arc/access-claim";
import type { DiscoveredListing } from "@/lib/arc/listing-discovery";
import { describeListingFile, useListingFile } from "@/lib/arc/listing-file";
import type { ListingMetadata } from "@/lib/arc/listing-metadata";
import { readListing, type Purchase } from "@/lib/arc/marketplace";
import { formatUsdcDisplay } from "@/lib/arc/payments";
import { usePurchaseListing } from "@/lib/arc/use-marketplace";
import {
  buildPurchaseKey,
  putPurchase,
  removePurchase,
  transitionPurchase,
  type PurchaseRecord,
} from "@/lib/arc/purchase-store";
import { arcTxExplorerUrl } from "@/lib/arc/transactions";
import { getConfiguredArcChain } from "@/lib/arc/wagmi";
import { getNetworkConfig } from "@/lib/config/networks";
import { useActiveProfile } from "@/lib/profile/use-profile";
import { shortenAddress } from "@/lib/utils";

/**
 * Buyer-facing detail + purchase flow. After a payment verified on Arc, the buyer signs an access
 * claim with their Sui wallet and the paying Arc wallet, and hands it to the seller via a URL.
 */
export function ListingDetailDialog({
  listing,
  meta,
  onClose,
}: {
  listing: DiscoveredListing;
  meta: ListingMetadata | null;
  onClose(): void;
}) {
  const { address: arcAddress } = useAccount();
  const chainId = useChainId();
  const configuredChain = getConfiguredArcChain();
  const onWrongChain = chainId !== undefined && chainId !== configuredChain.id;
  const profile = useActiveProfile();
  const tier = getNetworkConfig().arc.tier;

  const { state, purchase, reset } = usePurchaseListing();
  const signClaim = useSignAccessClaim();
  const [signedPayload, setSignedPayload] = React.useState<string | null>(null);
  const [confirmed, setConfirmed] = React.useState<(Purchase & { hash: `0x${string}` }) | null>(null);
  const [signing, setSigning] = React.useState(false);

  const fileQuery = useListingFile(listing);
  const file = fileQuery.data ?? null;
  const title = meta?.title || `Listing #${listing.listingId.toString()}`;
  // The seller's notes are only in the seller's browser; the on-chain file record is the source of truth.
  const encrypted = file ? file.encrypted : meta?.encryption === "seal";
  const isPublic = file ? !file.encrypted : meta?.encryption === "none";
  const sellerIsSelf = arcAddress && arcAddress.toLowerCase() === listing.seller.toLowerCase();

  async function confirmPurchase() {
    if (!arcAddress) return toast.error("Connect your Arc wallet first.");
    if (onWrongChain) return toast.error(`Switch to ${configuredChain.name} first.`);
    if (!profile?.linkedSui?.verified) {
      return toast.error("Link a verified Sui identity first (Settings → Link Sui).");
    }
    if (sellerIsSelf) return toast.error("You cannot purchase your own listing.");

    const fresh = await readListing(listing.listingId);
    if (!fresh.active) return toast.error("Listing is no longer active.");
    if (fresh.price !== listing.price) {
      toast.message("Price changed. Review it before buying.");
      return;
    }

    const draftKey = buildPurchaseKey(tier, listing.listingId.toString(), null, arcAddress);
    const base: PurchaseRecord = {
      key: draftKey,
      tier,
      purchaseId: null,
      listingId: listing.listingId.toString(),
      arcTxHash: null,
      buyerArcAddress: arcAddress.toLowerCase(),
      sellerArcAddress: listing.seller.toLowerCase(),
      priceWei: fresh.price.toString(),
      morseFileId: meta?.morseFileId ?? file?.morseFileId ?? null,
      buyerSuiAddress: profile.linkedSui.address,
      suiAuthorizationDigest: null,
      state: "awaiting_payment",
      history: [{ at: Date.now(), state: "awaiting_payment" }],
      updatedAt: Date.now(),
    };
    putPurchase("buyer", arcAddress, base);

    try {
      const result = await purchase(listing.listingId, fresh.price);
      // `result` was verified against the receipt, the marketplace's event and its stored record.
      putPurchase("buyer", arcAddress, {
        ...base,
        key: buildPurchaseKey(tier, result.listingId.toString(), result.hash, arcAddress),
        purchaseId: result.purchaseId.toString(),
        arcTxHash: result.hash,
        priceWei: result.price.toString(),
        state: "payment_confirmed",
        history: [
          ...base.history,
          { at: Date.now(), state: "payment_submitted" },
          { at: Date.now(), state: "payment_confirmed", note: "Verified on Arc." },
        ],
      });
      removePurchase("buyer", arcAddress, draftKey);
      if (isPublic && file) {
        // A public file needs no Sui authorisation: the buyer downloads it straight from Walrus.
        transitionPurchase(
          "buyer",
          arcAddress,
          buildPurchaseKey(tier, result.listingId.toString(), result.hash, arcAddress),
          "access_granted",
          { morseFileId: file.morseFileId },
          "Public file on Walrus: no Sui authorisation needed.",
        );
      }
      setConfirmed(result);
      toast.success("Payment confirmed on Arc.");
    } catch (err) {
      transitionPurchase("buyer", arcAddress, draftKey, "payment_failed", undefined, err instanceof Error ? err.message : "Payment failed");
      // state.error renders below.
    }
  }

  async function doSignClaim() {
    if (!arcAddress || !confirmed) return;
    try {
      setSigning(true);
      const signed = await signClaim({
        purchaseId: confirmed.purchaseId,
        listingId: confirmed.listingId,
        arcTxHash: confirmed.hash,
      });
      const encoded = encodeSignedClaim(signed);
      setSignedPayload(encoded);
      const url = buildClaimShareUrl(window.location.origin, encoded);
      // Pre-copy for convenience.
      try {
        await navigator.clipboard.writeText(url);
        toast.success("Access claim copied to clipboard. Send it to the seller.");
      } catch {
        toast.success("Access claim ready. Copy the URL below.");
      }
      const key = buildPurchaseKey(tier, confirmed.listingId.toString(), confirmed.hash, arcAddress);
      transitionPurchase("buyer", arcAddress, key, "access_pending", undefined, "Signed access claim ready for seller.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sign access claim.");
    } finally {
      setSigning(false);
    }
  }

  const settlement = state.status === "error"
    ? "failed"
    : state.status === "success"
      ? isPublic && file ? "access-granted" : signedPayload ? "access-pending" : "payment-confirmed"
      : state.status === "pending"
        ? "payment-pending"
        : state.status === "awaiting_signature"
          ? "awaiting-signature"
          : "payment-pending";

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Listing #{listing.listingId.toString()} on {configuredChain.name}
          </DialogDescription>
        </DialogHeader>

        {meta?.previewUrl ? (
          <div className="aspect-[16/9] w-full overflow-hidden rounded-md border border-border">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={meta.previewUrl} alt="" className="h-full w-full object-cover" />
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {encrypted ? (
            <Badge variant="primary">
              <Lock className="mr-1 h-3 w-3" /> Encrypted
            </Badge>
          ) : (
            <Badge variant="warning">
              <Globe className="mr-1 h-3 w-3" /> Public
            </Badge>
          )}
          {meta ? <Badge variant="outline">{CATEGORY_LABEL[meta.category]}</Badge> : null}
          {file?.blobMatchesListing ? (
            <Badge variant="success">
              <CheckCircle2 className="mr-1 h-3 w-3" /> File matches the listing on Arc
            </Badge>
          ) : null}
          {state.status !== "idle" ? <SettlementStatusBadge status={settlement} /> : null}
        </div>

        <p className="text-sm text-muted-foreground">
          {meta?.description ||
            (file ? `${describeListingFile(file)} on Walrus. The seller added no description.` : "No description provided by the seller.")}
        </p>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <KV label="Seller">{shortenAddress(listing.seller)}</KV>
          <KV label="Price">{formatUsdcDisplay(listing.price)}</KV>
          <KV label="Storage">{encrypted ? "Walrus + Seal (encrypted)" : "Walrus (public)"}</KV>
          <KV label="File">
            {file ? describeListingFile(file) : fileQuery.isLoading ? "Looking it up on Sui…" : "Not found in recent Sui records"}
          </KV>
          <KV label="Content digest" wide>
            <code className="block break-all font-mono text-[11px]">{listing.contentDigest}</code>
          </KV>
        </div>

        <div className="rounded-md border border-border p-3">
          <h4 className="mb-2 text-sm font-semibold">What you receive</h4>
          {isPublic ? (
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              <li>Your USDC goes straight to the seller on Arc {tier}, recorded on chain.</li>
              <li>The file is public on Walrus, so you can download it here right after paying. ARCIVE checks it against the listing on Arc.</li>
              <li>Public means anyone with its Walrus blob ID can read it: you are paying the creator, not unlocking encryption.</li>
              <li>The contract does not refund payments.</li>
            </ul>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
              <li>Your USDC goes straight to the seller on Arc {tier}, recorded on chain.</li>
              <li>The seller then adds your Sui wallet as a recipient on Morse, so Seal releases the decryption key.</li>
              <li>Access is confirmed per purchase on both chains; neither step is guessed.</li>
              <li>The contract does not refund payments. If Sui access never arrives, contact the seller.</li>
            </ul>
          )}
        </div>

        <PurchaseSummary listing={listing} />

        {state.status !== "success" ? (
          <Button onClick={confirmPurchase} disabled={!arcAddress || onWrongChain || sellerIsSelf || state.status === "awaiting_signature" || state.status === "pending"}>
            {state.status === "awaiting_signature" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Confirm in wallet…
              </>
            ) : state.status === "pending" ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Confirming on Arc…
              </>
            ) : (
              <>Pay {formatUsdcDisplay(listing.price)}</>
            )}
          </Button>
        ) : isPublic && file ? (
          <div className="flex flex-col gap-2 rounded-md border border-success/30 bg-success/10 p-3">
            <p className="text-sm font-medium text-foreground">Payment confirmed on Arc. Your file is ready.</p>
            <p className="text-xs text-muted-foreground">
              It stays in My purchases, where you can download it again at any time.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <PublicDownloadButton file={file} listingId={listing.listingId.toString()} title={meta?.title} />
              <a className="text-xs text-primary underline" href={arcTxExplorerUrl(state.hash)} target="_blank" rel="noreferrer noopener">
                View Arc transaction
              </a>
            </div>
          </div>
        ) : signedPayload ? (
          <AccessClaimShared encoded={signedPayload} />
        ) : (
          <div className="flex flex-col gap-2 rounded-md border border-border bg-surface p-3">
            <p className="text-sm text-foreground">Payment confirmed on Arc. Access is not granted yet.</p>
            <p className="text-xs text-muted-foreground">
              Sign the access claim twice: once with your linked Sui wallet{" "}
              <code className="font-mono">{shortenAddress(profile?.linkedSui?.address ?? "", 6)}</code> and once
              with the Arc wallet that paid. The seller checks both signatures against the Arc purchase, then
              adds that Sui address as a Morse recipient in a separate Sui transaction.
            </p>
            <div className="flex items-center justify-between gap-3">
              <Button onClick={doSignClaim} disabled={signing}>
                {signing ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Sign access claim
              </Button>
              <a className="text-xs text-primary underline" href={arcTxExplorerUrl(state.hash)} target="_blank" rel="noreferrer noopener">
                View Arc transaction
              </a>
            </div>
          </div>
        )}

        {state.status === "error" ? (
          <div className="flex items-center justify-between rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive">
            <span>{state.error.message}</span>
            <button onClick={reset} className="underline">Retry</button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function KV({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`min-w-0 rounded-md border border-border p-3${wide ? " sm:col-span-2" : ""}`}>
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm text-foreground">{children}</div>
    </div>
  );
}

function AccessClaimShared({ encoded }: { encoded: string }) {
  const url = typeof window === "undefined" ? "" : buildClaimShareUrl(window.location.origin, encoded);
  return (
    <div className="flex flex-col gap-2 rounded-md border border-emerald-600/30 bg-emerald-600/10 p-3 text-xs">
      <p className="text-sm font-semibold text-foreground">Access claim ready</p>
      <p className="text-muted-foreground">
        Send this link to the seller. It links your Arc and Sui addresses, signed by both wallets. It contains no keys or file data.
      </p>
      <code className="block max-h-24 overflow-y-auto break-all rounded-md border border-border bg-surface p-2 font-mono">{url}</code>
      <div className="flex gap-2">
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            navigator.clipboard.writeText(url).then(
              () => toast.success("Copied share URL"),
              () => toast.error("Could not copy. Select and copy manually."),
            );
          }}
        >
          Copy URL
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            navigator.clipboard.writeText(encoded).then(
              () => toast.success("Copied claim code"),
              () => toast.error("Could not copy. Select and copy manually."),
            );
          }}
        >
          Copy claim code
        </Button>
      </div>
    </div>
  );
}
