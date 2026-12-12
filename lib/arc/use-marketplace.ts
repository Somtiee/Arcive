/**
 * React hooks for ArciveMarketplace on Arc.
 *
 * These hooks wrap wagmi's write/wait primitives so UI components can create listings, deactivate
 * them and purchase them without re-implementing confirmation and error classification. Signing
 * happens in the user's wallet; the marketplace contract settles payment to the seller in the same
 * transaction (non-custodial direct settlement).
 */

"use client";

import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import type { Address, Hex, TransactionReceipt } from "viem";
import { useAccount, useChainId, usePublicClient, useWriteContract } from "wagmi";

import {
  assertReceiptSucceeded,
  decodeListingCreatedReceipt,
  prepareCreateListing,
  prepareDeactivateListing,
  preparePurchase,
  prepareUpdateListing,
  readBuyerHistory,
  readListing,
  readPurchase,
  readSellerHistory,
  verifyPurchaseOnChain,
  type CreateListingInput,
  type Listing,
  type Purchase,
} from "@/lib/arc/marketplace";
import { ARCIVE_MARKETPLACE_ABI } from "@/lib/arc/abi";
import { classifyArcError, type ArcError, waitForArcReceipt } from "@/lib/arc/transactions";
import { getConfiguredArcChain } from "@/lib/arc/wagmi";

type TxState<T> =
  | { status: "idle" }
  | { status: "preparing" }
  | { status: "awaiting_signature" }
  | { status: "pending"; hash: `0x${string}` }
  | { status: "success"; hash: `0x${string}`; receipt: TransactionReceipt; result: T }
  | { status: "error"; error: ArcError };

function isOnConfiguredArcChain(chainId: number | undefined): boolean {
  return chainId === getConfiguredArcChain().id;
}

// ---------------------------------------------------------------------------
// Reads (React Query)
// ---------------------------------------------------------------------------

export function useListing(listingId: bigint | undefined) {
  return useQuery<Listing | null>({
    queryKey: ["arcive", "listing", listingId?.toString() ?? null],
    enabled: listingId !== undefined,
    queryFn: async () => (listingId === undefined ? null : readListing(listingId)),
    staleTime: 15_000,
  });
}

export function usePurchase(purchaseId: bigint | undefined) {
  return useQuery<Purchase | null>({
    queryKey: ["arcive", "purchase", purchaseId?.toString() ?? null],
    enabled: purchaseId !== undefined,
    queryFn: async () => (purchaseId === undefined ? null : readPurchase(purchaseId)),
    staleTime: 60_000,
  });
}

export function useBuyerHistory(buyer: Address | undefined, limit = 20) {
  return useQuery<bigint[]>({
    queryKey: ["arcive", "buyer-history", buyer, limit],
    enabled: !!buyer,
    queryFn: async () => (buyer ? readBuyerHistory(buyer, 0n, BigInt(limit)) : []),
    staleTime: 15_000,
  });
}

export function useSellerHistory(seller: Address | undefined, limit = 20) {
  return useQuery<bigint[]>({
    queryKey: ["arcive", "seller-history", seller, limit],
    enabled: !!seller,
    queryFn: async () => (seller ? readSellerHistory(seller, 0n, BigInt(limit)) : []),
    staleTime: 15_000,
  });
}

// ---------------------------------------------------------------------------
// Writes
// ---------------------------------------------------------------------------

type CreateListingResult = { listingId: bigint; seller: Address };

export function useCreateListing() {
  const { address } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [state, setState] = useState<TxState<CreateListingResult>>({ status: "idle" });

  const create = useCallback(
    async (input: CreateListingInput): Promise<CreateListingResult> => {
      if (!address) throw Object.assign(new Error("Wallet not connected"), { kind: "user_rejected" });
      if (!isOnConfiguredArcChain(chainId)) {
        const err: ArcError = { kind: "wrong_chain", message: "Switch to the configured Arc chain first." };
        setState({ status: "error", error: err });
        throw err;
      }
      setState({ status: "preparing" });
      try {
        const req = prepareCreateListing(input);
        setState({ status: "awaiting_signature" });
        const hash = await writeContractAsync({
          abi: req.abi,
          address: req.address,
          functionName: req.functionName,
          args: req.args as readonly [bigint, number, Hex, Hex],
          chainId: req.chainId,
        });
        setState({ status: "pending", hash });
        const receipt = publicClient
          ? await publicClient.waitForTransactionReceipt({ hash })
          : await waitForArcReceipt(hash);
        const result = decodeListingCreatedReceipt(receipt);
        setState({ status: "success", hash, receipt, result });
        return result;
      } catch (err) {
        const classified = classifyArcError(err);
        setState({ status: "error", error: classified });
        throw classified;
      }
    },
    [address, chainId, publicClient, writeContractAsync],
  );

  const reset = useCallback(() => setState({ status: "idle" }), []);
  return useMemo(() => ({ state, create, reset }), [state, create, reset]);
}

export function useUpdateListing() {
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [state, setState] = useState<TxState<null>>({ status: "idle" });

  const update = useCallback(
    async (listingId: bigint, newPriceWei: bigint) => {
      if (!isOnConfiguredArcChain(chainId)) {
        const err: ArcError = { kind: "wrong_chain", message: "Switch to the configured Arc chain first." };
        setState({ status: "error", error: err });
        throw err;
      }
      try {
        setState({ status: "preparing" });
        const req = prepareUpdateListing(listingId, newPriceWei);
        setState({ status: "awaiting_signature" });
        const hash = await writeContractAsync({
          abi: ARCIVE_MARKETPLACE_ABI,
          address: req.address,
          functionName: "updateListing",
          args: [listingId, newPriceWei],
          chainId: req.chainId,
        });
        setState({ status: "pending", hash });
        const receipt = publicClient
          ? await publicClient.waitForTransactionReceipt({ hash })
          : await waitForArcReceipt(hash);
        assertReceiptSucceeded(receipt);
        setState({ status: "success", hash, receipt, result: null });
      } catch (err) {
        const classified = classifyArcError(err);
        setState({ status: "error", error: classified });
        throw classified;
      }
    },
    [chainId, publicClient, writeContractAsync],
  );

  return { state, update, reset: () => setState({ status: "idle" }) };
}

export function useDeactivateListing() {
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [state, setState] = useState<TxState<null>>({ status: "idle" });

  const deactivate = useCallback(
    async (listingId: bigint) => {
      if (!isOnConfiguredArcChain(chainId)) {
        const err: ArcError = { kind: "wrong_chain", message: "Switch to the configured Arc chain first." };
        setState({ status: "error", error: err });
        throw err;
      }
      try {
        setState({ status: "preparing" });
        const req = prepareDeactivateListing(listingId);
        setState({ status: "awaiting_signature" });
        const hash = await writeContractAsync({
          abi: ARCIVE_MARKETPLACE_ABI,
          address: req.address,
          functionName: "deactivateListing",
          args: [listingId],
          chainId: req.chainId,
        });
        setState({ status: "pending", hash });
        const receipt = publicClient
          ? await publicClient.waitForTransactionReceipt({ hash })
          : await waitForArcReceipt(hash);
        assertReceiptSucceeded(receipt);
        setState({ status: "success", hash, receipt, result: null });
      } catch (err) {
        const classified = classifyArcError(err);
        setState({ status: "error", error: classified });
        throw classified;
      }
    },
    [chainId, publicClient, writeContractAsync],
  );

  return { state, deactivate, reset: () => setState({ status: "idle" }) };
}

/** A purchase verified against the receipt, the emitting contract and its stored record. */
type PurchaseResult = Purchase & { hash: Hex };

export function usePurchaseListing() {
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [state, setState] = useState<TxState<PurchaseResult>>({ status: "idle" });

  const purchase = useCallback(
    async (listingId: bigint, priceWei: bigint): Promise<PurchaseResult> => {
      if (!isOnConfiguredArcChain(chainId)) {
        const err: ArcError = { kind: "wrong_chain", message: "Switch to the configured Arc chain first." };
        setState({ status: "error", error: err });
        throw err;
      }
      try {
        setState({ status: "preparing" });
        const req = preparePurchase(listingId, priceWei);
        setState({ status: "awaiting_signature" });
        const hash = await writeContractAsync({
          abi: ARCIVE_MARKETPLACE_ABI,
          address: req.address,
          functionName: "purchase",
          args: [listingId],
          value: priceWei,
          chainId: req.chainId,
        });
        setState({ status: "pending", hash });
        const receipt = publicClient
          ? await publicClient.waitForTransactionReceipt({ hash })
          : await waitForArcReceipt(hash);
        assertReceiptSucceeded(receipt);
        const verified = await verifyPurchaseOnChain(hash);
        const result: PurchaseResult = { ...verified.purchase, hash };
        setState({ status: "success", hash, receipt, result });
        return result;
      } catch (err) {
        const classified = classifyArcError(err);
        setState({ status: "error", error: classified });
        throw classified;
      }
    },
    [chainId, publicClient, writeContractAsync],
  );

  return { state, purchase, reset: () => setState({ status: "idle" }) };
}
