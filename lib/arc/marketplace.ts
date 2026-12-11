/**
 * ArciveMarketplace read helpers and transaction preparation.
 *
 * This module owns:
 *   - Resolving the marketplace address for the active Arc tier.
 *   - Building a viem public client bound to the configured Arc RPC.
 *   - Reads: listing, purchase, histories.
 *   - Transaction preparation (returning a request descriptor the UI hands to wagmi/viem).
 *   - Receipt decoding into a typed Purchase result.
 *
 * It does NOT sign transactions: signing is done through wagmi in the browser so the user's wallet
 * is the sole custodian of the key. See lib/arc/transactions.ts for execution + confirmation.
 *
 * USDC on Arc: see lib/config/networks.ts. All amounts here are 18-decimal native USDC.
 */

import {
  createPublicClient,
  http,
  parseEventLogs,
  type Address,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from "viem";

import { ARCIVE_MARKETPLACE_ABI } from "@/lib/arc/abi";
import { getConfiguredArcChain } from "@/lib/arc/wagmi";
import { getNetworkConfig, getMarketplaceAddress, type NetworkTier } from "@/lib/config/networks";

/** Thrown when the active Arc tier has no deployed marketplace. */
export class MarketplaceNotDeployedError extends Error {
  constructor(readonly tier: NetworkTier) {
    super(`ArciveMarketplace is not deployed on Arc ${tier}. Deploy with forge script and set NEXT_PUBLIC_ARCIVE_MARKETPLACE_${tier.toUpperCase()}.`);
    this.name = "MarketplaceNotDeployedError";
  }
}

export type Listing = {
  listingId: bigint;
  seller: Address;
  /** Native 18-decimal USDC. */
  price: bigint;
  createdAt: Date;
  /** Application-defined storage-network enum (see StorageNetwork). */
  storageNetwork: number;
  active: boolean;
  contentDigest: Hex;
  morseEntry: Hex;
};

export type Purchase = {
  purchaseId: bigint;
  listingId: bigint;
  buyer: Address;
  seller: Address;
  price: bigint;
  protocolFee: bigint;
  purchasedAt: Date;
  contentDigest: Hex;
  morseEntry: Hex;
};

/**
 * ARCIVE storage networks encoded into on-chain listings. Matches the application's existing
 * Walrus tiers; add new values here as needed, never renumber existing ones.
 */
export const StorageNetwork = {
  Unknown: 0,
  WalrusMainnet: 1,
  WalrusTestnet: 2,
} as const;
export type StorageNetworkId = (typeof StorageNetwork)[keyof typeof StorageNetwork];

/** Build a read-only viem client for the active Arc tier. */
export function getArcPublicClient(): PublicClient {
  const chain = getConfiguredArcChain();
  const rpcUrl = getNetworkConfig().arc.rpcUrl;
  return createPublicClient({ chain, transport: http(rpcUrl) });
}

/** The marketplace address for the active Arc tier, or throws. */
export function requireMarketplaceAddress(): Address {
  const tier = getNetworkConfig().arc.tier;
  const address = getMarketplaceAddress(tier);
  if (!address) throw new MarketplaceNotDeployedError(tier);
  return address;
}

/** The marketplace address for the active Arc tier, or null. */
export function tryMarketplaceAddress(): Address | null {
  return getMarketplaceAddress(getNetworkConfig().arc.tier);
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function readListing(listingId: bigint): Promise<Listing> {
  const client = getArcPublicClient();
  const address = requireMarketplaceAddress();
  const raw = await client.readContract({
    address,
    abi: ARCIVE_MARKETPLACE_ABI,
    functionName: "getListing",
    args: [listingId],
  });
  return {
    listingId,
    seller: raw.seller,
    price: raw.price,
    createdAt: new Date(Number(raw.createdAt) * 1_000),
    storageNetwork: raw.storageNetwork,
    active: raw.active,
    contentDigest: raw.contentDigest,
    morseEntry: raw.morseEntry,
  };
}

export async function readPurchase(purchaseId: bigint): Promise<Purchase> {
  const client = getArcPublicClient();
  const address = requireMarketplaceAddress();
  const raw = await client.readContract({
    address,
    abi: ARCIVE_MARKETPLACE_ABI,
    functionName: "getPurchase",
    args: [purchaseId],
  });
  return {
    purchaseId,
    listingId: raw.listingId,
    buyer: raw.buyer,
    seller: raw.seller,
    price: raw.price,
    protocolFee: raw.protocolFee,
    purchasedAt: new Date(Number(raw.purchasedAt) * 1_000),
    contentDigest: raw.contentDigest,
    morseEntry: raw.morseEntry,
  };
}

/** Read a buyer's purchase history, paged. */
export async function readBuyerHistory(buyer: Address, offset = 0n, limit = 50n): Promise<bigint[]> {
  const client = getArcPublicClient();
  const address = requireMarketplaceAddress();
  const ids = await client.readContract({
    address,
    abi: ARCIVE_MARKETPLACE_ABI,
    functionName: "getPurchaseHistory",
    args: [buyer, offset, limit],
  });
  return Array.from(ids);
}

/** Read a seller's purchase history, paged. */
export async function readSellerHistory(seller: Address, offset = 0n, limit = 50n): Promise<bigint[]> {
  const client = getArcPublicClient();
  const address = requireMarketplaceAddress();
  const ids = await client.readContract({
    address,
    abi: ARCIVE_MARKETPLACE_ABI,
    functionName: "getSellerHistory",
    args: [seller, offset, limit],
  });
  return Array.from(ids);
}

export async function readProtocolFeeBps(): Promise<number> {
  const client = getArcPublicClient();
  const address = requireMarketplaceAddress();
  return client.readContract({
    address,
    abi: ARCIVE_MARKETPLACE_ABI,
    functionName: "protocolFeeBps",
  });
}

// ---------------------------------------------------------------------------
// Transaction preparation (unsigned)
// ---------------------------------------------------------------------------

export type CreateListingInput = {
  priceWei: bigint;
  storageNetwork: StorageNetworkId;
  contentDigest: Hex;
  morseEntry: Hex;
};

export type WriteTxRequest = {
  address: Address;
  abi: ArciveMarketplaceAbi;
  functionName: "createListing" | "updateListing" | "deactivateListing" | "purchase";
  args: readonly unknown[];
  /** Native USDC value to send with the call. Always 0 except for purchase. */
  value: bigint;
  chainId: number;
};
type ArciveMarketplaceAbi = typeof ARCIVE_MARKETPLACE_ABI;

function activeChainId(): number {
  return getConfiguredArcChain().id;
}

export function prepareCreateListing(input: CreateListingInput): WriteTxRequest {
  if (input.priceWei <= 0n) throw new Error("price must be positive");
  if (input.priceWei > BigInt("0xffffffffffffffffffffffffffffffff")) throw new Error("price exceeds uint128");
  return {
    address: requireMarketplaceAddress(),
    abi: ARCIVE_MARKETPLACE_ABI,
    functionName: "createListing",
    args: [input.priceWei, input.storageNetwork, input.contentDigest, input.morseEntry],
    value: 0n,
    chainId: activeChainId(),
  };
}

export function prepareUpdateListing(listingId: bigint, newPriceWei: bigint): WriteTxRequest {
  if (newPriceWei <= 0n) throw new Error("price must be positive");
  return {
    address: requireMarketplaceAddress(),
    abi: ARCIVE_MARKETPLACE_ABI,
    functionName: "updateListing",
    args: [listingId, newPriceWei],
    value: 0n,
    chainId: activeChainId(),
  };
}

export function prepareDeactivateListing(listingId: bigint): WriteTxRequest {
  return {
    address: requireMarketplaceAddress(),
    abi: ARCIVE_MARKETPLACE_ABI,
    functionName: "deactivateListing",
    args: [listingId],
    value: 0n,
    chainId: activeChainId(),
  };
}

/**
 * Prepare a purchase. Caller must supply the exact listing price as `value`; the contract reverts
 * on any mismatch. Fetch the current price with readListing() just before sending to avoid a
 * concurrent updateListing race.
 */
export function preparePurchase(listingId: bigint, priceWei: bigint): WriteTxRequest {
  if (priceWei <= 0n) throw new Error("price must be positive");
  return {
    address: requireMarketplaceAddress(),
    abi: ARCIVE_MARKETPLACE_ABI,
    functionName: "purchase",
    args: [listingId],
    value: priceWei,
    chainId: activeChainId(),
  };
}

// ---------------------------------------------------------------------------
// Receipt decoding
// ---------------------------------------------------------------------------

export type DecodedPurchase = {
  purchaseId: bigint;
  listingId: bigint;
  buyer: Address;
  seller: Address;
  price: bigint;
  protocolFee: bigint;
  contentDigest: Hex;
  morseEntry: Hex;
};

/** Pull the PurchaseCompleted log out of a receipt. Throws if absent or ambiguous. */
export function decodePurchaseReceipt(receipt: TransactionReceipt): DecodedPurchase {
  const logs = parseEventLogs({
    abi: ARCIVE_MARKETPLACE_ABI,
    eventName: "PurchaseCompleted",
    logs: receipt.logs,
  });
  if (logs.length === 0) throw new Error("No PurchaseCompleted event in receipt");
  if (logs.length > 1) throw new Error("Multiple PurchaseCompleted events in receipt — ambiguous");
  const args = logs[0].args;
  return {
    purchaseId: args.purchaseId,
    listingId: args.listingId,
    buyer: args.buyer,
    seller: args.seller,
    price: args.price,
    protocolFee: args.protocolFee,
    contentDigest: args.contentDigest,
    morseEntry: args.morseEntry,
  };
}

/** Pull the ListingCreated log out of a receipt. */
export function decodeListingCreatedReceipt(receipt: TransactionReceipt): { listingId: bigint; seller: Address } {
  const logs = parseEventLogs({
    abi: ARCIVE_MARKETPLACE_ABI,
    eventName: "ListingCreated",
    logs: receipt.logs,
  });
  if (logs.length === 0) throw new Error("No ListingCreated event in receipt");
  return { listingId: logs[0].args.listingId, seller: logs[0].args.seller };
}
