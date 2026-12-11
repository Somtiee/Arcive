# VERIFICATION-CENTRE

Phase 07 adds three surfaces over the real chain integrations from Phases 01–06:

- `/verification` — a per-file + per-purchase verification dashboard.
- `/activity` — a unified Arc + Sui + local timeline.
- `/receipt` — a public, link-shareable receipt whose body travels in the URL fragment.

Every result tells the user where it came from and refuses to collapse a mixed set of checks into
a single green badge.

## What is actually verifiable independently

The table lists each check by `id`, with its authoritative source and what an outside observer
can confirm from that source alone.

| Check | Source | What an external observer can confirm |
| --- | --- | --- |
| `arc.receipt` | Arc chain | The named tx exists and succeeded. |
| `arc.contract-address` | Arc chain | The tx targeted the configured marketplace contract. |
| `arc.purchase-event` | Arc chain | A single `PurchaseCompleted` log is present with the stated purchase id, listing id, buyer, seller, price. |
| `arc.payment-settled` | Arc chain | The matching `PaymentSettled` log confirms seller amount. |
| `morse.entry` | Morse SDK | The `RecipientFile` object exists on Sui. |
| `morse.blob-binding` | Morse SDK | The on-chain `blobId` of that `RecipientFile` matches the file record's `walrusBlobId`. |
| `walrus.storage-expiry` | Sui chain (via local index) | Storage window end epoch, estimated against the staking clock. |
| `walrus.blob-fetched` | Walrus | The aggregator serves bytes for the blob. |
| `integrity.stored-digest` | Local compute | `SHA-256(hex)` of the fetched bytes equals the recorded `storedDigest`. For encrypted files this is a digest of the ciphertext, not the plaintext. |
| `sui.membership` | Morse SDK | A given Sui address is in the `RecipientFile.members` list. |
| `sui.tx` | Sui chain | The named Sui transaction digest executed successfully. |
| `seal.decrypt-test` | Local compute | A successful decrypt is the only honest proof Seal will release the key; otherwise the check stays `pending`. |
| `file.tier` | ARCIVE index | The file record's tier matches the active profile. **Not** independently verifiable. |
| `arc.network` | ARCIVE index | The configured chain id. **Not** independently verifiable. |

### What remains dependent on ARCIVE's application index

- The link between a buyer's Arc address and a specific plaintext filename or MIME type — these
  are **local metadata**. Nothing on chain reveals them.
- The purchase-store state machine (buyer / seller) — this is the browser's own record of the
  cross-chain flow; it is not authoritative against the chain. The verification panel re-reads the
  chain every time it opens.
- Analytics on the dashboard (cumulative bytes, counts): computed live from the file index, never
  from a stored counter. The overview labels each number's source.

## Content integrity

The brief requires honest digest semantics:

- **Walrus blob id** is Walrus's own cryptographic blob identifier; ARCIVE never pretends it is a
  SHA-256 of the file.
- **Stored digest** is `SHA-256(hex)` of the bytes Walrus serves for the blob. For encrypted files
  that is the ciphertext's SHA-256 — explicitly labelled on the receipt row.
- **Plaintext digest** is the decrypted file's SHA-256. ARCIVE only computes it locally during
  download verification; **it never leaves the browser** and is never embedded in a receipt.

A public receipt that smuggles a forbidden field (like `plaintextDigest`) is refused by
`decodePublicReceipt`; the test suite covers the smuggle case explicitly.

## Share receipt privacy

- Body travels in the URL fragment (`/receipt#<base64url>`), so it never reaches a server log.
- Encodes only publicly verifiable facts (tx hashes, contract address, Morse entry id, Walrus blob
  id, stored digest). Never keys, Seal session material, plaintext metadata, or local filenames.
- The sharing UI defaults to withholding the file name and description. The owner can opt in
  explicitly via `ReceiptPrivacy`.

## Activity aggregation

`/activity` reads:

1. **Arc logs** via `viem.getLogs` within a bounded block window (defaults to the last 50,000
   blocks; scanned in 5,000-block pages to respect public-RPC rate limits).
2. **Local purchase store** entries (both buyer and seller records).
3. **Local file index** entries (uploads, folders, trash).

Each row is tagged `arc-chain`, `sui-chain` or `app-index`. Local actions are never presented as
blockchain transactions.

### Timeline limitations

- Arc log scans only cover the recent block window; a global indexer would be needed for deeper
  history.
- Sui-side events (RecipientFileCreated, recipient add/remove) are documented but not yet fetched
  into the timeline — they are a safe follow-up because the Morse SDK already exposes the
  readers; adding them here would multiply the public-RPC load and is deferred.

## Error handling

- RPC errors on Arc → `network-error` status; retry via query refetch.
- Missing Walrus blob → `blob-unavailable`; the stored-digest check is reported `not-checked`.
- Expired storage → `storage-expired`.
- Reverted Arc tx → `failed`.
- Mismatched contract address → `metadata-mismatch`.
- A failed verification is never auto-promoted to verified — the rollup function in
  `lib/verification/sources.ts` has a corresponding test.

## Tests added this phase

`tests/unit/verification.test.ts`:

- `rollupStatus` precedence (failed > blob/storage > network > pending > verified).
- Public receipt base64url round-trip.
- Version mismatch refusal.
- Forbidden-field refusal (smuggled plaintext digest).

Total project tests: 95 pass (12 files).
