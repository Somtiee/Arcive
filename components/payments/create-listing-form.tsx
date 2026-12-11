"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { Hex } from "viem";
import { useAccount, useChainId } from "wagmi";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { UsdcPriceInput } from "@/components/payments/usdc-price-input";
import { useCreateListing } from "@/lib/arc/use-marketplace";
import { StorageNetwork, type StorageNetworkId } from "@/lib/arc/marketplace";
import { hashContentCommitment } from "@/lib/arc/payments";
import { arcTxExplorerUrl } from "@/lib/arc/transactions";
import { getConfiguredArcChain } from "@/lib/arc/wagmi";
import { getNetworkConfig } from "@/lib/config/networks";

/**
 * Minimal, reusable form for creating a paid access listing on Arc.
 *
 * The caller passes the content commitment and Morse entry: we only turn user input (price) into
 * a signed transaction. On success the parent decides what to do with the new listingId (persist
 * it alongside the file record, show a share link, etc.).
 */
export type CreateListingFormProps = {
  /** 32-byte hex digest already derived from the file's content commitment (Walrus blob id, etc.). */
  contentDigest: Hex;
  /** Morse entry id or its 32-byte hash. */
  morseEntry: Hex;
  /** Which Walrus tier the file lives on. */
  storageNetwork?: StorageNetworkId;
  onCreated?: (listingId: bigint, txHash: `0x${string}`) => void;
};

export function CreateListingForm({
  contentDigest,
  morseEntry,
  storageNetwork,
  onCreated,
}: CreateListingFormProps) {
  const { address } = useAccount();
  const chainId = useChainId();
  const configuredChain = getConfiguredArcChain();
  const onWrongChain = chainId !== undefined && chainId !== configuredChain.id;

  const [text, setText] = useState("");
  const [wei, setWei] = useState<bigint | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { state, create, reset } = useCreateListing();
  const inflight = state.status !== "idle" && state.status !== "success" && state.status !== "error";

  const resolvedNetwork: StorageNetworkId =
    storageNetwork ??
    (getNetworkConfig().sui.tier === "mainnet" ? StorageNetwork.WalrusMainnet : StorageNetwork.WalrusTestnet);

  async function submit() {
    if (!address) {
      toast.error("Connect your Arc wallet first.");
      return;
    }
    if (onWrongChain) {
      toast.error(`Switch wallet to ${configuredChain.name} first.`);
      return;
    }
    if (!wei) {
      toast.error(error || "Enter a price.");
      return;
    }
    try {
      const result = await create({ priceWei: wei, storageNetwork: resolvedNetwork, contentDigest, morseEntry });
      const hash = state.status === "success" ? state.hash : undefined;
      toast.success(`Listing #${result.listingId.toString()} created.`);
      if (hash && onCreated) onCreated(result.listingId, hash);
    } catch {
      // state.error is already set and will render below.
    }
  }

  return (
    <Card className="flex flex-col gap-4 p-4">
      <div>
        <h3 className="text-sm font-semibold text-foreground">Create paid access</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Price is paid in USDC on {configuredChain.name}. The buyer sends the exact price; the contract
          forwards it to you, minus any protocol fee. Access on Sui is granted separately by ARCIVE.
        </p>
      </div>

      <UsdcPriceInput
        value={text}
        onValueChange={(t, parsed, err) => {
          setText(t);
          setWei(parsed);
          setError(err);
        }}
        disabled={inflight}
      />
      {error ? <p className="text-xs text-destructive">{error}</p> : null}

      {onWrongChain ? (
        <p className="text-xs text-warning">
          Wallet is on chain {chainId}. Switch to {configuredChain.name} (chain id {configuredChain.id}) to continue.
        </p>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <Button onClick={submit} disabled={inflight || !wei || onWrongChain}>
          {renderActionLabel(state.status)}
        </Button>
        {state.status === "success" ? (
          <a
            className="text-xs text-primary underline underline-offset-2"
            href={arcTxExplorerUrl(state.hash)}
            target="_blank"
            rel="noreferrer noopener"
          >
            View on Arc Explorer
          </a>
        ) : null}
        {state.status === "error" ? (
          <button className="text-xs text-muted-foreground underline" onClick={reset}>
            Reset
          </button>
        ) : null}
      </div>

      {state.status === "error" ? (
        <p className="text-xs text-destructive">{state.error.message}</p>
      ) : null}
    </Card>
  );
}

function renderActionLabel(status: ReturnType<typeof useCreateListing>["state"]["status"]) {
  switch (status) {
    case "preparing":
      return "Preparing…";
    case "awaiting_signature":
      return "Confirm in wallet…";
    case "pending":
      return "Confirming on Arc…";
    case "success":
      return "Listing created";
    default:
      return "Create listing";
  }
}
