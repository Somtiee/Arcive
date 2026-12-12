"use client";

import { Loader2 } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useAccount } from "wagmi";
import { keccak256, toBytes } from "viem";

import { ALL_CATEGORIES, CATEGORY_LABEL } from "@/components/marketplace/category";
import { UsdcPriceInput } from "@/components/payments/usdc-price-input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { ListingCategory } from "@/lib/arc/listing-metadata";
import { putListingMetadata } from "@/lib/arc/listing-metadata";
import { morseEntryCommitment, StorageNetwork } from "@/lib/arc/marketplace";
import { useCreateListing } from "@/lib/arc/use-marketplace";
import { evaluateMarketplaceCapabilities } from "@/lib/arc/marketplace-capabilities";
import { arcTxExplorerUrl } from "@/lib/arc/transactions";
import { getNetworkConfig } from "@/lib/config/networks";
import type { ArciveFileRecord } from "@/lib/storage/types";

/**
 * Create a paid access listing for the selected file. Writes the on-chain listing via Phase 05's
 * `useCreateListing`, then saves off-chain metadata (title, description, category) locally so the
 * marketplace UI can display it. The on-chain content digest is `keccak256(morseFileId)`.
 */
export function CreateListingDialog({
  file,
  onClose,
}: {
  file: ArciveFileRecord;
  onClose(): void;
}) {
  const { address: arcAddress } = useAccount();
  const caps = evaluateMarketplaceCapabilities();
  const tier = getNetworkConfig().arc.tier;
  const { state, create } = useCreateListing();

  // Never prefill the private filename: a listing title is meant to be shown to buyers.
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState<ListingCategory>("document");
  const [priceText, setPriceText] = React.useState("");
  const [priceWei, setPriceWei] = React.useState<bigint | null>(null);
  const [priceError, setPriceError] = React.useState<string | null>(null);

  const isEncrypted = file.encryption === "seal";
  const paidPrivateBlocked = isEncrypted && caps.paidPrivateListings.state === "unavailable";

  async function submit() {
    if (!arcAddress) return toast.error("Connect your Arc wallet first.");
    if (!priceWei) return toast.error(priceError || "Enter a price.");
    if (paidPrivateBlocked) return toast.error(caps.paidPrivateListings.reason ?? "Paid private listings disabled.");
    if (!isEncrypted) {
      const ok = window.confirm(
        "This file is public: anyone with its Walrus blob id can read it without paying. Create a public listing anyway?",
      );
      if (!ok) return;
    }
    const contentDigest = keccak256(toBytes(file.walrusBlobId));
    const morseEntry = morseEntryCommitment(file.morseFileId);
    try {
      const result = await create({
        priceWei,
        storageNetwork: tier === "mainnet" ? StorageNetwork.WalrusMainnet : StorageNetwork.WalrusTestnet,
        contentDigest,
        morseEntry,
      });
      putListingMetadata({
        tier,
        listingId: result.listingId.toString(),
        sellerArcAddress: arcAddress.toLowerCase(),
        title: title.trim().slice(0, 120) || `Listing ${result.listingId.toString()}`,
        description: description.trim().slice(0, 400),
        category,
        previewUrl: null,
        morseFileId: file.morseFileId,
        arciveFileId: file.id,
        encryption: file.encryption,
        expiresAt: null,
        createdAt: Date.now(),
      });
      toast.success(`Listing #${result.listingId.toString()} published.`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create listing.");
    }
  }

  const inflight = state.status !== "idle" && state.status !== "success" && state.status !== "error";

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Create access listing</DialogTitle>
          <DialogDescription>Sell paid access to this file on the Access Marketplace.</DialogDescription>
        </DialogHeader>

        <div className="rounded-md border border-border p-3 text-xs">
          <div>
            <strong>File:</strong> {file.name}
          </div>
          <div className="mt-1 text-muted-foreground">
            {isEncrypted ? "Encrypted with Seal. Buyers need to be added as recipients on Morse." : "Public file. Access is not gated by payment."}
          </div>
        </div>

        {paidPrivateBlocked ? (
          <p className="rounded-md border border-warning/30 bg-warning/10 p-2 text-xs">
            Paid private listings are disabled on this network. {caps.paidPrivateListings.reason}
          </p>
        ) : null}

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium text-foreground">Title</span>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={120}
            placeholder="Public title shown to buyers (not the file name)"
            aria-label="Listing title"
          />
        </label>

        <label className="flex flex-col gap-1 text-xs">
          <span className="font-medium text-foreground">Description</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={400}
            rows={3}
            className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus-visible:border-primary"
          />
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-foreground">Category</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ListingCategory)}
              className="h-10 rounded-md border border-border bg-surface px-3 text-sm text-foreground outline-none focus-visible:border-primary"
            >
              {ALL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-foreground">Price (USDC)</span>
            <UsdcPriceInput
              value={priceText}
              onValueChange={(t, parsed, err) => {
                setPriceText(t);
                setPriceWei(parsed);
                setPriceError(err);
              }}
              disabled={inflight}
            />
          </label>
        </div>
        {priceError ? <p className="text-xs text-destructive">{priceError}</p> : null}

        <div className="flex items-center justify-between gap-3">
          <Button onClick={submit} disabled={inflight || !priceWei || paidPrivateBlocked}>
            {inflight ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {state.status === "awaiting_signature" ? "Confirm in wallet…" : state.status === "pending" ? "Publishing…" : "Publish listing"}
          </Button>
          {state.status === "success" ? (
            <a className="text-xs text-primary underline" href={arcTxExplorerUrl(state.hash)} target="_blank" rel="noreferrer noopener">
              View Arc transaction
            </a>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
