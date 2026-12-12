# ARC-PAYMENTS

Phase 05 adds the payment layer for ARCIVE: creators list their files for a USDC price on Arc,
buyers pay in a single transaction, and the seller receives funds directly. Access to the file on
Sui is still granted by the storage layer (Morse + Seal); this chain boundary is the most important
property of the design, so the UI, events and docs are all written around it.

## Networks

Arc identifiers come from `docs.arc.io/arc/references`.

| | Mainnet | Testnet |
| --- | --- | --- |
| Chain id | 5042 | 5042002 |
| RPC | https://rpc.mainnet.arc.io | https://rpc.testnet.arc.io |
| Explorer | https://explorer.arc.io | https://explorer.testnet.arc.io |
| Faucet | — | https://faucet.circle.com |
| Minimum base fee | 20 gwei | 20 gwei |
| Finality | <1 s | <1 s |

A Testnet session must never see a Mainnet contract address. The marketplace address is resolved
per tier by `getMarketplaceAddress()` in `lib/config/networks.ts` and surfaced to the browser via
`NEXT_PUBLIC_ARCIVE_MARKETPLACE_TESTNET` / `NEXT_PUBLIC_ARCIVE_MARKETPLACE_MAINNET`. Both default
to empty; an invalid address throws rather than silently using a different tier.

## USDC

Arc's native gas token is USDC itself. The docs say: "Arc denominates all transaction fees in USDC,
the native gas token." Two interfaces, one balance:

- **Native balance, 18 decimals.** This is what `msg.value` and `balance(address)` use. All
  marketplace math — listing prices, protocol fees, payouts — happens in these units.
- **ERC-20 view at `0x3600000000000000000000000000000000000000`, 6 decimals.** The same balance,
  exposed for tools that expect a standard ERC-20. ARCIVE never uses this interface for payment
  math; mixing the two decimals would misprice by 10¹².

`lib/arc/payments.ts` parses user input against 18 decimals and exposes a `nativeToErc20View`
helper for read-only display next to external tools. There is no `approve` step, no transfer of
an ERC-20 inside the contract: the payable function on `ArciveMarketplace` receives USDC directly.

## Settlement model

**Non-custodial direct settlement (Approach A in the brief).** The contract never holds funds
between transactions: a successful `purchase(listingId)` atomically forwards `price - protocolFee`
to the seller and the fee to `feeRecipient` in the same transaction. There is no escrow, no
refund mechanism, no timeout.

Approach B (explicit escrow) was considered and rejected for this phase:

- Securely bridging an Arc payment to a Sui access grant needs either a trusted verifier or a
  cross-chain bridge. Neither is in scope for Phase 05 and we won't ship an insecure escrow just
  to advertise one.
- A server-signed assertion about a Sui state change is not a cryptographic cross-chain proof.
  Calling it one would mislead users.

If a future phase introduces a verifier (e.g. a signed Walrus+Seal attestation checked on Arc), it
can be layered on top: the current contract already emits `PurchaseCompleted` with every
identifier needed to correlate a buyer with a Sui access grant.

### The Arc → Sui trust boundary

A successful `purchase` means the seller has been paid. It does **not** mean the buyer has been
granted access on Sui. The application grants access separately through Morse / Seal. Until that
grant lands, the UI shows `Payment confirmed · Access pending`; once Seal publishes the recipient
update, it switches to `Access granted`.

If the storage grant fails (ARCIVE indexer error, Seal key-server policy change, user is on the
wrong Sui network), the Arc payment still settled — the seller keeps the funds. The application
must surface this case explicitly; it must never silently re-try.

## Contract surface

Full source: `contracts-evm/src/ArciveMarketplace.sol`.

### Functions

| Function | Caller | Effect |
| --- | --- | --- |
| `createListing(price, storageNetwork, contentDigest, morseEntry)` | Seller | Creates a listing with a 32-byte content commitment and Morse entry. Content binding is immutable. |
| `updateListing(listingId, newPrice)` | Seller | Changes the price. Content binding is NOT editable; create a new listing for a new file. |
| `deactivateListing(listingId)` | Seller | Prevents further purchases. Existing purchase records are kept. |
| `purchase(listingId) payable` | Buyer | Pays exactly `listing.price` USDC; contract forwards to seller and fee recipient; emits `PurchaseCompleted` + `PaymentSettled`. |
| `getListing(listingId)` | Anyone | Read listing (reverts on missing id). |
| `getPurchase(purchaseId)` | Anyone | Read purchase record. |
| `getPurchaseHistory(buyer, offset, limit)` | Anyone | Paged list of purchaseIds. |
| `getSellerHistory(seller, offset, limit)` | Anyone | Paged list. |
| `getListingHistory(listingId, offset, limit)` | Anyone | Paged list. |
| `setProtocolFee(bps)` / `setFeeRecipient(addr)` | Owner | Fee config, capped at 5% (500 bps). |
| `pause()` / `unpause()` | Owner | Pauses listings, updates and purchases. Reads remain available. |

### Events

Every event carries both the Arc identifiers (listingId, purchaseId, buyer, seller) and the
ARCIVE identifiers (contentDigest, morseEntry) so an off-chain indexer or the Sui side can
correlate an Arc purchase with a specific file record.

- `ListingCreated(listingId, seller, contentDigest, storageNetwork, morseEntry, price)`
- `ListingUpdated(listingId, seller, oldPrice, newPrice)`
- `ListingDeactivated(listingId, seller)`
- `PurchaseInitiated(purchaseId, listingId, buyer, price)` — before fund movement
- `PurchaseCompleted(purchaseId, listingId, buyer, seller, contentDigest, morseEntry, price, protocolFee)`
- `PaymentSettled(purchaseId, seller, feeRecipient, sellerAmount, protocolFee)`

No `RefundIssued` event is emitted: no refund flow exists.

### What never goes on chain

The contract stores **only** a 32-byte content digest and a 32-byte Morse entry id (or its hash).
It never stores plaintext filenames, encryption keys, Seal policy identities, user emails, or any
other confidential metadata. Clients must pre-hash anything that could be reversed.

## Application integration

| Module | Purpose |
| --- | --- |
| `lib/config/networks.ts` | Per-tier Arc config including USDC decimals and marketplace address. |
| `lib/arc/abi.ts` | Marketplace ABI, hand-authored from the Solidity source. |
| `lib/arc/marketplace.ts` | Public-client reads, write-tx preparation, receipt decoding, and `verifyPurchaseOnChain` (the one check every purchase claim goes through). |
| `lib/arc/payments.ts` | USDC amount parsing / formatting against 18 decimals. |
| `lib/arc/transactions.ts` | `waitForArcReceipt`, explorer URLs, viem error classification. |
| `lib/arc/use-marketplace.ts` | React hooks: `useListing`, `useCreateListing`, `usePurchaseListing`, histories. |
| `components/payments/*` | `UsdcPriceInput`, `PurchaseSummary`, settlement badges. (`CreateListingForm` and `PurchaseFlow` were unused and removed in Phase 08; the marketplace dialogs replace them.) |

UI components resolve the marketplace address through `getMarketplaceAddress()`; no address is
baked into a component.

### Verifying a purchase

A transaction hash or an event is never trusted on its own. `verifyPurchaseOnChain(txHash)`:

1. fetches the receipt and requires `status === "success"`;
2. requires the transaction to have called the configured marketplace;
3. decodes `PurchaseCompleted` only from logs **emitted by the marketplace**, and requires exactly one;
4. reads `getPurchase(purchaseId)` from the contract and requires it to match the event (listing,
   buyer, seller, price, fee, `morseEntry`, `contentDigest`).

Any failure throws a `PurchaseVerificationError` with a code (`reverted`, `wrong_contract`,
`no_event`, `ambiguous_event`, `not_in_contract`, `event_mismatch`). The buyer's purchase flow, the
seller's claim import and authorization, the buyer's access check and the Verification Centre all
use it. Listing updates and deactivations check the receipt status before reporting success.

## Deployment procedure

Testnet-first, Mainnet only with explicit user authorisation.

### From the app (no tools needed)

Open `/deploy` (for example <https://arcivev1.vercel.app/deploy>). The page deploys from the operator's own Arc
wallet on whichever network ARCIVE is on: it shows the live fee estimate and the wallet's balance, asks for
confirmation, and the wallet asks for approval. The deployer becomes owner and fee recipient, at 0 bps. When the
transaction is mined, the page reads the new contract's code from the chain and shows **Code verified** only if it is
byte for byte the contract compiled from this repository (`lib/arc/marketplace-bytecode.ts`, generated by
`scripts/export-marketplace-bytecode.mjs` after `forge build`; a unit test fails if the Solidity source changes
without regenerating it). On Testnet the page can deploy a practice copy to rehearse the steps; the configured
Testnet contract stays in use. Record the address in `MARKETPLACE_ADDRESSES` (`lib/config/networks.ts`) or the
`NEXT_PUBLIC_ARCIVE_MARKETPLACE_*` variable.

Rehearsed on Arc Testnet on 2026-12-12: transaction
`0xe72a4c30294ad26767d2912b45bbcf223c424be12625904736d455d96561eb04` created
`0x449C950D1F6a625A7702a0267e3B1C68A1FB96c7` (1,548,929 gas, 0.0387 USDC); its code matched.

### From the command line

```powershell
# One-time setup
cd contracts-evm
cp .env.example .env     # fill in DEPLOYER_PRIVATE_KEY
forge install            # already run once

# Build + test
forge build
forge test -vv
```

```powershell
# Deploy to Arc Testnet (use a funded deployer; get testnet USDC from https://faucet.circle.com)
forge script script/DeployArciveMarketplace.s.sol `
  --rpc-url arc_testnet `
  --broadcast `
  --slow `
  --private-key $env:DEPLOYER_PRIVATE_KEY
```

Record the printed address, set `NEXT_PUBLIC_ARCIVE_MARKETPLACE_TESTNET` in the Next.js env, and
restart the dev server. `MARKETPLACE_FEE_RECIPIENT` and `MARKETPLACE_FEE_BPS` are optional (defaults:
deployer address, 0 bps).

**Mainnet:** change `--rpc-url arc_mainnet` and populate `NEXT_PUBLIC_ARCIVE_MARKETPLACE_MAINNET`
afterwards. **Do not run this without explicit user authorisation for a specific deploy.**

## Testing procedure

```powershell
cd contracts-evm
forge test -vv            # 45 tests: unit, adversarial, fuzz and invariants
forge build               # keep warnings clean

cd ..
npm run typecheck
npm run lint
npm test                  # includes purchase-verification and access-claim tests

# Read-only check of the verifier against real Arc Testnet purchases (no keys, no transactions)
npx tsx scripts/verify-arc-purchase.ts
```

The Foundry suite covers:

- Listing creation, update, deactivation, and all authorization paths.
- Correct and incorrect payment amounts, inactive listings, self-purchase, pause.
- Repeated purchases by the same buyer, multiple buyers and sellers.
- Protocol-fee accounting and residual-balance checks (fuzz).
- Reentrancy via a malicious seller contract and a malicious fee recipient.
- Sellers and fee recipients that reject payment, forged events from another contract,
  owner-only pause, two-step ownership and history paging (`ArciveMarketplace.adversarial.t.sol`).
- Invariant: contract balance is 0 after any sequence of handler actions (64 runs × 32 depth).

## Remaining limitations

- No cross-chain atomicity between Arc payments and Sui access grants.
- No refund flow. A buyer who pays for a listing whose off-chain grant fails must contact the
  seller or ARCIVE support; this is a known Phase 05 limitation.
- No on-chain content verification: the contract stores a digest only. The application is
  responsible for linking it to a real Walrus blob.
- Ownership is a plain `Ownable2Step`; there is no multisig requirement. Before Mainnet, ownership
  should move to a multisig, ideally with a timelock on fee changes (CS-1 in `CONTRACT-SECURITY.md`).
- A fee recipient that rejects native USDC blocks all purchases until the owner changes it (CS-2).
- The ERC-20 view at `0x36…00` is intentionally not used. Any future integration that needs an
  ERC-20 interface must add it in a separate module and document the 18-vs-6-decimal boundary.
