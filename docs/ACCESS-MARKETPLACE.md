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
   Sign AccessClaim with the Sui wallet AND the paying Arc wallet
   │
   Share link (#claim=…)  ─────────────────────────────────────────►   Sales view: claim imported
                                                                         │
                                                      Re-read purchase from the marketplace contract,
                                                      check both signatures and every id in the claim
                                                                         │
                                                      Morse.addRecipient(file matching morseEntry, buyerSui)
                                                                         │
                                                      Read the member list back before "access granted"
                                                                         │
Buyer: "Check access on Sui" → Shared with me → Seal decrypts ◄──────────┘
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
- **AccessClaim** (`lib/arc/access-claim.ts`): a short statement naming a purchase and the Sui
  address that should receive access, signed by **both** the paying Arc wallet (EIP-191) and that
  Sui wallet. The seller verifies it before granting access. Both signatures are needed: a Sui
  signature alone would let anyone who knows a buyer's public Arc address claim that buyer's
  purchase for their own Sui wallet.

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

Version 2. The same human-readable text is signed by the Sui wallet (personal message) and by the
Arc buyer (EIP-191 `personal_sign`). Version 1 claims, which had only a Sui signature, are refused.

```
ARCIVE — access claim

Version: 2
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

The Arc buyer and the Sui recipient both sign this message: the buyer asks for access to go to
the Sui address above, and its owner agrees. No transaction will be submitted.
```

The signed envelope is URL-safe base64 in the **fragment** of the seller's link
(`/dashboard?view=sales#claim=…`). Fragments are not sent to servers, so the Arc-to-Sui wallet link
does not reach server logs. The dashboard reads it once and removes it from the address bar.

The seller's client (`verifyAccessClaimFromString`):

1. `decodeSignedClaim` validates the shape and refuses any version other than 2.
2. `verifyPurchaseOnChain(arcTxHash)` requires a successful receipt, a call to the configured
   marketplace, exactly one `PurchaseCompleted` **emitted by the marketplace**, and agreement with
   the contract's own `getPurchase()` record.
3. The purchase's seller must be the connected seller.
4. `verifySignedClaim` checks network, chain, marketplace, purchase id, **listing id** and buyer
   against that record, the 24-hour expiry, the Sui signature, and the Arc signature (via
   `verifyMessage` on the Arc RPC, which also supports smart-contract wallets).
5. "Authorize buyer" re-verifies the purchase, authorizes only the Morse file whose id hashes to
   the listing's `morseEntry`, and marks access granted only after reading the buyer back from the
   file's on-chain member list. If the buyer is already a member it records that instead of
   sending a second transaction.

A purchase record never moves backwards: re-importing a claim for a purchase that already has
access granted leaves it granted (`canTransition` in `purchase-store.ts`).

## Testing

`npm test` covers this with real keys, not mocked verification results:

- `tests/unit/access-claim.test.ts`: real Ed25519 Sui signatures and real secp256k1 Arc signatures.
  Includes the attacks above (attacker's Sui key with the victim's Arc address, replaying the
  buyer's Arc signature with another Sui address, a cheap purchase claiming an expensive listing).
- `tests/unit/purchase-verification.test.ts`: real ABI-encoded logs through the real decoder:
  reverted transaction, wrong contract, forged event from another emitter, duplicate events,
  purchase missing from the contract, storage disagreeing with the event.
- `tests/unit/purchase-store.test.ts`: no regression from access granted, illegal transitions refused.

Contract coverage is in `contracts-evm/` (Foundry: 45 tests, including adversarial, fuzz and
invariant tests). `npx tsx scripts/verify-arc-purchase.ts` runs the verifier read-only against
real Arc Testnet purchases.

### End-to-end integration

A full end-to-end flow with the live Testnet contract is documented in `docs/ARC-PAYMENTS.md`.
The Phase 06 overlay adds these manual steps once `Morse.addRecipient` has run successfully:

1. Seller: upload an encrypted file → Create access listing.
2. Buyer: open Access Marketplace → purchase → sign the access claim with the Sui wallet, then
   with the Arc wallet → copy the link.
3. Seller: open the link → claim auto-imports → Authorize buyer.
4. Buyer: My purchases → Check access on Sui → Shared with me → open the file → Seal releases the key.
5. Negative: an unauthorised Sui wallet opens the same file → Seal refuses.

Steps 4 and 5 use the pre-existing download flow (`lib/storage/morse-adapter.ts`) and verify what
the brief requires: an unauthorised Sui wallet is rejected because it is not in the
`RecipientFile`'s member list, and Seal will not release the key.

## Limitations

- **No global index.** Listings are discovered via `eth_getLogs` over a bounded block window
  (`lib/arc/listing-discovery.ts`). Scaling this requires a dedicated indexer.
- **Metadata locality.** Seller-authored metadata (title, description, category) lives in the
  seller's browser. Any other browser, including every buyer's, sees a bare `Listing #N` with the
  on-chain price. The purchase and access flow still works across devices: the seller authorizes
  from their own browser, and the buyer finds the file by its on-chain commitment. Listing titles
  for buyers need a shared, seller-signed metadata channel, which is not built.
- **No refunds on chain.** The marketplace contract has no refund method. Refunds are an
  off-chain, seller-driven step and are not accounted for in the smart contract.
- **Mainnet paid private listings disabled.** See capability gating above. Public Mainnet files
  may be listed as public resources only and the UI confirms the user understands that paying does
  not restrict access.
- **AccessClaim transport is manual.** The buyer pastes a URL / claim code to the seller. A
  future phase can add a notification channel so the seller doesn't have to be sent the URL out
  of band.
