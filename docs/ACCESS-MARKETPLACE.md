# ACCESS-MARKETPLACE

Phase 06 adds paid file access on top of the Phase 05 marketplace contract. A creator lists an
encrypted file; a buyer pays USDC on Arc; the creator then authorises the buyer's Sui wallet on
Morse, after which Seal releases the decryption key.

## Architecture

```
Buyer                                 Arc                              Seller
-----                                 ---                              ------
Buy flow in Marketplace view     ─► purchase(listingId)           ─►   PurchaseCompleted event
   │                                   │
   │                                   └── Arc tx settles USDC to seller
   │
   Sign AccessClaim with Sui wallet  (binds buyerSui ↔ purchaseId)
   │
   Share URL / claim code  ────────────────────────────────────────►   Sales view: paste claim
                                                                         │
                                                                 Verify Arc event + Sui signature
                                                                         │
                                                                     Morse.addRecipient(morseFile, buyerSui)
                                                                         │
Buyer: Shared with me → decrypt via existing Seal flow ◄─────── Sui tx digest recorded
```

### What is on-chain

- **Arc** (`ArciveMarketplace.sol`, Phase 05): the authoritative record of listing, price and
  payment. Settlement is **non-custodial and direct** — no escrow, no refund path.
- **Sui / Morse**: the authoritative record of who can decrypt a file. `addRecipient` and
  `removeRecipient` are the only write operations ARCIVE issues.

### What is off-chain (and why)

- **Listing metadata** (title, description, category, preview, morseFileId link): stored in the
  seller's browser (`lib/arc/listing-metadata.ts`). The buyer's view reads whatever metadata the
  seller has published to the shared index on the same device, falling back to a bare "Listing #N"
  entry when unknown. A dedicated indexer is a later phase.
- **Purchase state** (`lib/arc/purchase-store.ts`): tracks the cross-chain state machine so a
  refresh doesn't fire a duplicate Morse write, and the UI can distinguish "paid, waiting for
  seller" from "fully granted".
- **AccessClaim** (`lib/arc/access-claim.ts`): a short, Sui-wallet-signed statement binding a
  purchase to a specific buyer Sui address. The seller verifies it before granting access.

## State machine

```
 draft ─┬─► awaiting_payment ─► payment_submitted ─► payment_confirmed ─► access_pending ─► authorization_submitted ─► access_granted ─► completed
        │                                                     │
        ├─────────────────────────────────────────────► payment_failed
                                                              ├─► authorization_failed (buyer resends claim)
                                                              └─► expired (claim TTL blown)
```

- `refund_pending` / `refunded` exist in the enum for off-chain refunds (the contract does not
  implement a refund method).

## Cross-chain settlement guarantees

**None.** A successful Arc payment is final for the seller the moment the transaction confirms;
there is no mechanism on Arc to claw it back if Sui authorisation fails. The UI makes this
explicit at every step. Specifically:

- Payment confirmed ≠ access granted.
- Access granted ≠ download will succeed forever (Walrus storage may expire; the buyer's Seal
  session is bound to their wallet).
- The seller can revoke access via `removeRecipient` but cannot reclaim bytes a buyer already
  decrypted.

## Capability gating

`lib/arc/marketplace-capabilities.ts`:

- **Paid private listings**: requires `profile.privateStorageSupported`. On Mainnet, Seal is not
  validated end-to-end in this build, so paid private listings are hard-disabled — a frontend flag
  cannot override. On Testnet, they are enabled.
- **Purchases / discovery**: enabled when the marketplace contract has an address for the active
  tier.
- Public Mainnet files can still be listed as **public resources** with explicit confirmation; the
  UI warns that payment does not restrict access (anyone with the Walrus blob id can read).

## Access claim format

Signed as a human-readable Sui personal message:

```
ARCIVE — access claim

Version: 1
Network: testnet
Arc chain id: 5042002
Marketplace: 0x6e4db190dc257fef579c7a943224b3a6b8f85e39
Purchase id: 7
Listing id: 3
Arc tx: 0x1a9c…
Arc buyer: 0xd01f…
Sui recipient: 0x00…01
Nonce: <16 random bytes hex>
Issued at: 2026-12-11T18:00:00.000Z

Signing proves this Sui address belongs to the Arc buyer above. No transaction will be submitted.
```

The signed envelope is encoded as URL-safe base64 and travels in `?claim=...` of the seller's
`/dashboard?view=sales` URL. The seller's client:

1. `decodeSignedClaim` validates shape.
2. `waitForArcReceipt(arcTxHash)` fetches the tx and decodes `PurchaseCompleted`.
3. `verifySignedClaim` checks the Sui signature AND that the on-chain event matches the claimed
   purchase id, buyer and seller.
4. Only then does the seller UI enable the "Authorise buyer on Morse" button.

## Testing

Run `npm test`: 87 unit tests pass, including coverage of the access-claim shape and the
purchase-store state machine. Contract-level coverage is in `contracts-evm/` (Foundry: 32 tests,
fuzz + invariant).

### End-to-end integration

A full end-to-end flow with the live Testnet contract is documented in `docs/ARC-PAYMENTS.md`.
The Phase 06 overlay adds these manual steps once `Morse.addRecipient` has run successfully:

1. Seller: upload an encrypted file → Create access listing.
2. Buyer: open Access Marketplace → purchase → sign access claim → copy URL.
3. Seller: open `?view=sales&claim=<URL>` → claim auto-imports → Authorise buyer on Morse.
4. Buyer: Shared with me → open the file → Seal releases the key.
5. Negative: an unauthorised Sui wallet opens the same file → Seal refuses.

Steps 4 and 5 use the pre-existing download flow (`lib/storage/morse-adapter.ts`) and verify what
the brief requires: an unauthorised Sui wallet is rejected because it is not in the
`RecipientFile`'s member list, and Seal will not release the key.

## Limitations

- **No global index.** Listings are discovered via `eth_getLogs` over a bounded block window
  (`lib/arc/listing-discovery.ts`). Scaling this requires a dedicated indexer.
- **Metadata locality.** Seller-authored metadata lives in the seller's browser. A buyer on a
  different device sees a bare `Listing #N` with the on-chain price until the seller publishes to
  a shared index.
- **No refunds on chain.** The marketplace contract has no refund method. Refunds are an
  off-chain, seller-driven step and are not accounted for in the smart contract.
- **Mainnet paid private listings disabled.** See capability gating above. Public Mainnet files
  may be listed as public resources only and the UI confirms the user understands that paying does
  not restrict access.
- **AccessClaim transport is manual.** The buyer pastes a URL / claim code to the seller. A
  future phase can add a notification channel so the seller doesn't have to be sent the URL out
  of band.
