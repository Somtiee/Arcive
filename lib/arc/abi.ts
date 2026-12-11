/**
 * ArciveMarketplace ABI, transcribed from contracts-evm/src/ArciveMarketplace.sol.
 *
 * Kept here (instead of importing a generated JSON) so Next.js bundling is fully static and
 * `typechain`-free. Regenerate manually if the contract ABI changes; the Foundry build output in
 * contracts-evm/out/ArciveMarketplace.sol/ArciveMarketplace.json is the source of truth.
 */
export const ARCIVE_MARKETPLACE_ABI = [
  // ---------------- events ----------------
  {
    type: "event",
    name: "ListingCreated",
    inputs: [
      { name: "listingId", type: "uint256", indexed: true },
      { name: "seller", type: "address", indexed: true },
      { name: "contentDigest", type: "bytes32", indexed: true },
      { name: "storageNetwork", type: "uint32", indexed: false },
      { name: "morseEntry", type: "bytes32", indexed: false },
      { name: "price", type: "uint128", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ListingUpdated",
    inputs: [
      { name: "listingId", type: "uint256", indexed: true },
      { name: "seller", type: "address", indexed: true },
      { name: "oldPrice", type: "uint128", indexed: false },
      { name: "newPrice", type: "uint128", indexed: false },
    ],
  },
  {
    type: "event",
    name: "ListingDeactivated",
    inputs: [
      { name: "listingId", type: "uint256", indexed: true },
      { name: "seller", type: "address", indexed: true },
    ],
  },
  {
    type: "event",
    name: "PurchaseInitiated",
    inputs: [
      { name: "purchaseId", type: "uint256", indexed: true },
      { name: "listingId", type: "uint256", indexed: true },
      { name: "buyer", type: "address", indexed: true },
      { name: "price", type: "uint128", indexed: false },
    ],
  },
  {
    type: "event",
    name: "PurchaseCompleted",
    inputs: [
      { name: "purchaseId", type: "uint256", indexed: true },
      { name: "listingId", type: "uint256", indexed: true },
      { name: "buyer", type: "address", indexed: true },
      { name: "seller", type: "address", indexed: false },
      { name: "contentDigest", type: "bytes32", indexed: false },
      { name: "morseEntry", type: "bytes32", indexed: false },
      { name: "price", type: "uint128", indexed: false },
      { name: "protocolFee", type: "uint128", indexed: false },
    ],
  },
  {
    type: "event",
    name: "PaymentSettled",
    inputs: [
      { name: "purchaseId", type: "uint256", indexed: true },
      { name: "seller", type: "address", indexed: true },
      { name: "feeRecipient", type: "address", indexed: true },
      { name: "sellerAmount", type: "uint128", indexed: false },
      { name: "protocolFee", type: "uint128", indexed: false },
    ],
  },

  // ---------------- views ----------------
  {
    type: "function",
    name: "getListing",
    stateMutability: "view",
    inputs: [{ name: "listingId", type: "uint256" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "seller", type: "address" },
          { name: "price", type: "uint128" },
          { name: "createdAt", type: "uint64" },
          { name: "storageNetwork", type: "uint32" },
          { name: "active", type: "bool" },
          { name: "contentDigest", type: "bytes32" },
          { name: "morseEntry", type: "bytes32" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "getPurchase",
    stateMutability: "view",
    inputs: [{ name: "purchaseId", type: "uint256" }],
    outputs: [
      {
        type: "tuple",
        components: [
          { name: "listingId", type: "uint256" },
          { name: "buyer", type: "address" },
          { name: "seller", type: "address" },
          { name: "price", type: "uint128" },
          { name: "protocolFee", type: "uint128" },
          { name: "purchasedAt", type: "uint64" },
          { name: "contentDigest", type: "bytes32" },
          { name: "morseEntry", type: "bytes32" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "getPurchaseHistory",
    stateMutability: "view",
    inputs: [
      { name: "buyer", type: "address" },
      { name: "offset", type: "uint256" },
      { name: "limit", type: "uint256" },
    ],
    outputs: [{ name: "ids", type: "uint256[]" }],
  },
  {
    type: "function",
    name: "getSellerHistory",
    stateMutability: "view",
    inputs: [
      { name: "seller", type: "address" },
      { name: "offset", type: "uint256" },
      { name: "limit", type: "uint256" },
    ],
    outputs: [{ name: "ids", type: "uint256[]" }],
  },
  {
    type: "function",
    name: "getListingHistory",
    stateMutability: "view",
    inputs: [
      { name: "listingId", type: "uint256" },
      { name: "offset", type: "uint256" },
      { name: "limit", type: "uint256" },
    ],
    outputs: [{ name: "ids", type: "uint256[]" }],
  },
  {
    type: "function",
    name: "buyerPurchaseCount",
    stateMutability: "view",
    inputs: [{ name: "buyer", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "sellerPurchaseCount",
    stateMutability: "view",
    inputs: [{ name: "seller", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "listingPurchaseCount",
    stateMutability: "view",
    inputs: [{ name: "listingId", type: "uint256" }],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "protocolFeeBps",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint16" }],
  },
  {
    type: "function",
    name: "feeRecipient",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "nextListingId",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "nextPurchaseId",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },

  // ---------------- writes ----------------
  {
    type: "function",
    name: "createListing",
    stateMutability: "nonpayable",
    inputs: [
      { name: "price", type: "uint256" },
      { name: "storageNetwork", type: "uint32" },
      { name: "contentDigest", type: "bytes32" },
      { name: "morseEntry", type: "bytes32" },
    ],
    outputs: [{ name: "listingId", type: "uint256" }],
  },
  {
    type: "function",
    name: "updateListing",
    stateMutability: "nonpayable",
    inputs: [
      { name: "listingId", type: "uint256" },
      { name: "newPrice", type: "uint256" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "deactivateListing",
    stateMutability: "nonpayable",
    inputs: [{ name: "listingId", type: "uint256" }],
    outputs: [],
  },
  {
    type: "function",
    name: "purchase",
    stateMutability: "payable",
    inputs: [{ name: "listingId", type: "uint256" }],
    outputs: [{ name: "purchaseId", type: "uint256" }],
  },
] as const;

export type ArciveMarketplaceAbi = typeof ARCIVE_MARKETPLACE_ABI;
