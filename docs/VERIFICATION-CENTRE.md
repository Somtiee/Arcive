# VERIFICATION-CENTRE

Phase 07 adds three surfaces over the real chain integrations from Phases 01–06:

- `/verification` — a per-file + per-purchase verification dashboard.
- `/activity` — the connected user's Arc marketplace events plus this browser's records.
- `/receipt` — a public, link-shareable receipt whose body travels in the URL fragment.

Every result tells the user where it came from. The overall status is "verified" only when every
check is verified; if any check was not run, it shows "partly verified". Phase 08 revised parts of
this page; those changes are marked below.

## What is actually verifiable independently

The table lists each check by `id`, with its authoritative source and what an outside observer
can confirm from that source alone.

| Check | Source | What an external observer can confirm |
| --- | --- | --- |
| `arc.receipt` | Arc chain | The named tx exists and succeeded. |
| `arc.contract-address` | Arc chain | The tx targeted the configured marketplace contract. |
| `arc.purchase-event` | Arc chain | Exactly one `PurchaseCompleted` log **emitted by the marketplace** (logs from other contracts are ignored, Phase 08). |
| `arc.contract-record` | Arc chain | `getPurchase()` on the marketplace returns the same listing, buyer, seller, price and fee as the event (Phase 08). |
| `arc.listing-id` / `arc.buyer` / `arc.seller` | Arc chain | The on-chain values match the purchase as recorded. |
| `arc.payment-settled` | Arc chain | One `PaymentSettled` from the marketplace for this purchase, whose seller amount plus fee equals the price. |
| `morse.entry` | Morse SDK | The `RecipientFile` object exists on Sui. |
| `morse.blob-binding` | Morse SDK | The on-chain `blobId` of that `RecipientFile` matches the file record's `walrusBlobId`. |
| `walrus.storage-window` | Sui chain | The Walrus `Blob` object's end epoch, read from Sui and compared with the live epoch. Dates are estimates from the epoch length. (Phase 07 used the local index here while labelling it as Sui; fixed in Phase 08.) |
| `walrus.blob-fetched` | Walrus | The aggregator serves bytes for the blob. |
| `integrity.stored-digest` | Local compute | `SHA-256(hex)` of the fetched bytes equals the recorded `storedDigest`. For encrypted files this is a digest of the ciphertext, not the plaintext. |
| `sui.membership` | Morse SDK | A given Sui address is in the `RecipientFile.members` list. |
| `sui.tx` | Sui chain | The named Sui transaction digest executed successfully. |
| `seal.decrypt-test` | Local compute | Set only by **Run decrypt test**: the viewer's own Seal session decrypts the file in this browser, then the plaintext is discarded. Until then it is "not checked". A third party opening a receipt cannot run it. |
| `integrity.content-digest` | Local compute | Set by the decrypt test: the plaintext hashes to the digest sealed in the encrypted envelope (and the recorded one, when this browser has it). Never published in receipts. |
| `file.tier` | ARCIVE index | Only shown on a mismatch, when the record is from another network. |

Phase 08 removed the `arc.network` check: it compared the configuration with itself and only
inflated the number of "verified" rows.

### What remains dependent on ARCIVE's application index

- The link between a buyer's Arc address and a specific plaintext filename or MIME type — these
  are **local metadata**. Nothing on chain reveals them.
- The purchase-store state machine (buyer / seller) — this is the browser's own record of the
  cross-chain flow; it is not authoritative against the chain. The verification panel re-reads the
  chain every time it opens.
- Storage counts in the Verification Centre and on `/activity` come from this browser's file index and
  say so. Payment totals on `/activity` come from Arc `PurchaseCompleted` events, never from the local
  purchase store.

## Content integrity

The brief requires honest digest semantics:

- **Walrus blob id** is Walrus's own cryptographic blob identifier; ARCIVE never pretends it is a
  SHA-256 of the file.
- **Stored digest** is `SHA-256(hex)` of the bytes Walrus serves for the blob. For encrypted files
  that is the ciphertext's SHA-256 — explicitly labelled on the receipt row.
- **Plaintext digest** is the decrypted file's SHA-256. ARCIVE only computes it locally during
  download verification; **it never leaves the browser** and is never embedded in a receipt.

`decodePublicReceipt` rebuilds a receipt from a strict whitelist: unknown fields at any depth are
dropped, every identifier is pattern-checked, statuses and sources must be known values, and the
payload is size-capped. Links on the receipt page are built locally, never taken from the payload.

**The receipt page does not trust the snapshot.** It re-runs the Arc, Morse, Walrus and Sui checks
live from the identifiers (`lib/verification/live-receipt.ts`) and shows those results as the
status. The sender's original checks appear in a collapsed section labelled as unverified. Before
Phase 08 the page displayed the snapshot's statuses, which anyone could edit.

## Share receipt privacy

- Body travels in the URL fragment (`/receipt#<base64url>`), so it never reaches a server log.
- Encodes only publicly verifiable facts (tx hashes, contract address, Morse entry id, Walrus blob
  id, stored digest). Never keys, Seal session material, plaintext metadata, or local filenames.
- Wallet addresses (buyer, seller, recipient) and the listing title are **off by default**. The owner
  can tick "Include wallet addresses" or "Include the listing title". Real file names are never
  included. (Phase 07 ignored the address setting and always published addresses.)

## Activity aggregation

`/activity` reads:

1. **Arc logs** from the marketplace within a bounded block window (the last 50,000 blocks, in
   5,000-block pages), filtered to events where the connected Arc address is the seller or buyer.
   Nothing is read from Arc without a connected Arc wallet.
2. **Block times** for those events: at most 40 block headers per refresh, deduplicated, five at a
   time. An event whose header was not read shows "time unknown · block N". Times are never invented.
   (Phase 07 stamped every Arc event with the current time.)
3. **Local purchase store**: each purchase's access status, shown as an `app-index` row ("Bought
   listing #3: Access pending"), separate from the Arc payment event.
4. **Local file index**: uploads, folders, trash.

Rows are tagged "Arc chain" or "This browser". Local actions are never presented as blockchain
transactions.

### Timeline limitations

- Arc log scans only cover the recent block window; a global indexer would be needed for deeper
  history.
- Sui-side events (RecipientFileCreated, recipient add/remove) are not fetched into the timeline.
  The source filter no longer offers "Sui", because nothing would match it.

## Error handling

- RPC errors on Arc → `network-error` status; retry via query refetch.
- Missing Walrus blob → `blob-unavailable`; the stored-digest check is reported `not-checked`.
- Expired storage → `storage-expired`.
- Reverted Arc tx → `failed`.
- Mismatched contract address → `metadata-mismatch`.
- A failed verification is never auto-promoted to verified — the rollup function in
  `lib/verification/sources.ts` has a corresponding test.

## Tests

`tests/unit/verification.test.ts` (rewritten in Phase 08):

- `rollupStatus` precedence; "verified" only when every check is verified.
- A decrypt-test result replaces its placeholder, and a failed decrypt fails the receipt.
- Round-trip; unsupported versions refused; unknown fields dropped at every depth; malformed ids,
  statuses and sources refused; oversized payloads refused.
- Addresses, title and plaintext digest withheld by default.

`tests/unit/activity.test.ts` (Phase 08): only the user's events from the marketplace are kept;
times come from block headers; a failed header read leaves the time unknown; header reads are capped
and deduplicated; analytics ignore local records.
