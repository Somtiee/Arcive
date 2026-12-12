# ARCIVE architecture

ARCIVE runs on two independent chains: **Arc** (EVM; the account and profile, payments later) and **Sui**,
which hosts Walrus storage, the Morse file records and the Seal key policy. Every upload goes through the
**Morse SDK**; private files are encrypted with **Seal** before they leave the browser. Each concern has one
module, and UI code calls these modules rather than building its own clients or endpoints.

```
lib/config/networks.ts        Network profile: Arc, Sui, Walrus endpoints and legacy contract IDs. Endpoints live only here.

lib/storage/profile.ts        StorageProfile: one tier (testnet | mainnet) for Arc, Sui, Walrus, Morse and Seal together.
                              morseConfig({ network, rpcUrl }) from the Morse SDK; never carries credentials.
lib/storage/morse-adapter.ts  The storage service boundary (MorseStorageAdapter): upload (public or Seal), read-back
                              verification, verified retrieval and decryption, recipients, delete.
lib/storage/wallet-adapter.ts Morse WalletAdapter for browser wallets: build over gRPC, wallet signs bytes, execute over gRPC.
lib/storage/seal-session.ts   Seal session keys, in memory only (30-minute TTL, cleared on wallet change).
lib/storage/envelope.ts       Private-file envelope: real name, type, size and SHA-256 inside the ciphertext.
lib/storage/capabilities.ts   Live checks: upload relay, Seal key servers (with proof-of-possession). Mainnet private = off.
lib/storage/costs.ts          Live WAL storage price, relay tip, epochs, expiry, WAL/SUI balance checks. No swaps.
lib/storage/epochs.ts         Epoch → approximate date, anchored to now / current epoch start (never first_epoch_start).
lib/storage/blob-lifecycle.ts Walrus extend and delete transactions for blobs uploaded through Morse.
lib/storage/file-index.ts     Local file index per network + Sui owner: names, folders, trash. No keys, no external DB.
lib/storage/shared-index.ts   Local list of files shared with this address (membership re-checked on chain).
lib/storage/recovery.ts       Rebuild the index from chain (RecipientFileCreated events + live RecipientFile reads).
lib/storage/readiness.ts      Mixed-network guard: Arc chain, linked Sui identity and Sui wallet must match the profile.
lib/storage/errors.ts         StorageError codes, mapping from Morse/Seal/Walrus/wallet errors, retry, secret redaction.
lib/storage/use-storage-engine.ts
                              Wires dapp-kit + wagmi into the adapter; announces every wallet prompt to the UI.

lib/sui/client.ts             Sui clients: gRPC (objects, balances, execution) and GraphQL (events).
lib/sui/queries.ts            Read helpers with retry and paging.
lib/sui/use-transaction-executor.ts  Plain Sui transactions (Walrus extend/delete): gRPC build, wallet signs, gRPC execute.
lib/sui/wallet.ts             SUI and WAL balances; InsufficientWalError. No token swaps.
lib/sui/walrus-network.ts, walrus-storage.ts  Walrus client factory, WAL coin type, epoch helpers.
lib/sui/link-identity.ts      Sui identity linking (Phase 03).

components/storage/*          Upload dialog, files view, details/renewal, share, shared-with-me, trash, legacy, network.
app/api/blob                  Aggregator proxy with failover (not trusted for integrity; clients verify).
app/api/storage/capabilities  Server-only Mainnet Seal credential status. Never returns the credential.
app/api/legacy/files          Read-only listing of DecenDrive files, without key material.
```

## Network profiles

`NEXT_PUBLIC_ARCIVE_NETWORK` selects the default profile. Users switch at runtime (network chip or Network
page); the choice is stored in the `arcive-network` cookie, the page reloads, browser code reads the cookie,
and API routes run inside `withRequestNetwork` (`lib/config/request-network.ts`) so server-side Sui and Walrus
calls use the same network. When the choice differs from the default, the root layout renders the app in the
browser only, so no page paints with the wrong network.

| | Hackathon Testnet | Mainnet |
| --- | --- | --- |
| Arc | Arc Testnet (5042002) | Arc Mainnet (5042) |
| Sui / Walrus / Morse | Testnet | Mainnet |
| Public upload | Yes | Yes, with explicit in-app confirmation |
| Private (Seal) upload | Yes, after the live key-server check passes | Coming soon (off in code) |
| Recipient sharing | Yes (Seal enforces it) | No: public files have no access control |

Arc and Sui tiers can be overridden separately, but a mismatch throws unless
`NEXT_PUBLIC_ALLOW_MIXED_NETWORKS=true`. At runtime, `checkReadiness` blocks every write unless the Arc wallet
is on the profile's Arc chain, the linked Sui identity was verified on the profile's tier, and the connected Sui
account is that identity on the profile's chain. File indexes are keyed by network and owner and reject records
from the other network.

## Upload flow

1. **Preparing**: validate (size ≤ 100 MiB, name, epochs within the live Walrus limit, mode available, Mainnet
   confirmation), price the upload live, check WAL and SUI balances.
2. **Encrypting** (private only): the file is wrapped in the ARCIVE envelope (name, type, size, SHA-256 +
   bytes) and encrypted by Seal under the Morse `recipient_file` policy (`seal_approve_with_prefix`).
3. **Uploading to Walrus**: wallet approval 1 registers the blob; bytes go through the Walrus upload relay.
4. **Registering through Morse**: wallet approval 2 certifies the blob and creates the `RecipientFile`
   (`uploadRecipientFileFromBytes` / `uploadEncryptedRecipientFileFromBytes`).
5. **Waiting for network confirmation**: the transaction is executed and awaited over gRPC.
6. **Verifying stored content**: the blob is read back from an aggregator and its SHA-256 compared with the
   bytes uploaded. A mismatch fails the upload; a timeout is reported as "verification pending", not success.
7. **Upload complete**: Morse entry ID, blob ID, blob object, digests, transaction and expiry are shown and stored
   in the local index.

The on-chain `RecipientFile` is public, so it only carries an opaque label (`arcive-<20 hex>`), and for private
files the content type `application/octet-stream`. Real names stay in the local index and inside the ciphertext.
There is no direct-Walrus upload path: everything reported as Morse went through Morse.

## Retrieval flow

Read the `RecipientFile` → refuse if the chain's blob differs from the index → refuse if Walrus storage has
expired → download through `/api/blob` → verify against the recorded SHA-256, or, when none is known (recovered
or shared files), recompute the Walrus blob ID from the bytes → for private files, check the ciphertext's Seal
package and identity prefix, obtain keys with the wallet's Seal session, decrypt, open the envelope and verify its
size and SHA-256. Any failure is reported; unverified bytes are never returned.

## Sharing

Private files: recipients are the `RecipientFile` member list (`addRecipient` / `removeRecipient`). Seal key
servers dry-run `seal_approve_with_prefix` and release keys only to members. Removing a recipient stops new key
releases; it cannot take back a copy they downloaded or a key an open session already holds. Recipients find
files via a share link (`/dashboard?view=shared&file=<id>`), by pasting the ID, or through a bounded scan of
recent `RecipientAdded` events, always re-checked on chain. Public files have no access control and the UI says so.

## Why gRPC and GraphQL (no JSON-RPC, no Tatum)

Public Sui fullnodes stopped serving JSON-RPC. Object, balance and execution calls use `SuiGrpcClient`; event
history uses `SuiGraphQLClient`. dapp-kit 1.x is used only to sign: transactions are built and executed over gRPC.

## Storage payments

Users pay Walrus storage in **WAL** and gas and the relay tip in **SUI**, from their own wallet. Prices come from
the Walrus system object and the relay's tip config at the moment of upload or renewal. If the wallet is short,
the app says how much is needed and stops. There is no DEX, no swap and no auto-conversion (Tatum and Cetus are
not used). ARCIVE adds no fee of its own.

## Payments on Arc

Paid file access is handled by `ArciveMarketplace` on Arc (see `ARC-PAYMENTS.md` and
`CONTRACT-SECURITY.md`). Solidity source and Foundry tests live under `contracts-evm/`; the
Next.js integration is in `lib/arc/` (`marketplace.ts`, `payments.ts`, `transactions.ts`,
`use-marketplace.ts`, `abi.ts`) and `components/payments/*`. USDC is Arc's native gas token;
prices are 18-decimal native USDC via `msg.value` and the contract never touches the 6-decimal
ERC-20 view. Settlement is non-custodial and atomic within a single Arc transaction; Sui access
grants are delivered separately, and the UI shows that boundary explicitly.

## Verification Centre, activity and analytics

Phase 07 adds three surfaces over the existing integrations: `/verification` (per-file and per-purchase independent checks), `/activity` (the user's Arc marketplace events plus this browser's records) and `/receipt` (public, fragment-encoded shareable receipts). Every check is tagged with its source (Arc chain, Sui chain, Morse, Walrus, Local compute, ARCIVE index). The overall status is "verified" only when every check is verified; a check that was not run keeps it at "partly verified". See `VERIFICATION-CENTRE.md` for the full source table.

Phase 08 changes:
- The receipt page re-runs every check live from the receipt's identifiers (`live-receipt.ts`) and
  shows the sender's snapshot only as an unverified claim.
- Encrypted files get a **decrypt test**: the viewer's own Seal session decrypts the file in the
  browser, the plaintext digest is checked against the envelope, and the plaintext is discarded.
- Walrus expiry is read from the Blob object on Sui, not from the local index.
- Activity reads Arc block times instead of inventing them, and shows only the connected user's events.
  Analytics totals come from Arc events, never from local purchase records.

New modules:

- `lib/verification/{sources,arc-verification,file-verification,sui-verification,receipt,share-receipt}.ts`
- `lib/activity/{types,aggregate}.ts`
- `lib/analytics/compute.ts`
- `app/{verification,activity,receipt}/page.tsx` plus `components/{verification,activity}/*`.

## Access Marketplace

Phase 06 layers paid file access on top of the Phase 05 marketplace contract and the existing
Morse/Seal stack. Flow: creator lists an encrypted file → buyer pays USDC on Arc → buyer signs an
`AccessClaim` with their Sui wallet and their Arc wallet → seller verifies the claim against the
contract and calls `Morse.addRecipient` → buyer downloads via the existing Seal flow. Cross-chain state is tracked in a local purchase
store, discovery scans recent `ListingCreated` events, paid private listings are hard-disabled on
Mainnet (no Seal). Full details in `ACCESS-MARKETPLACE.md`.

New modules:

- `lib/arc/{listing-metadata,purchase-store,access-claim,listing-discovery,marketplace-capabilities,use-access-claim}.ts`
- `components/marketplace/*`: `marketplace-view`, `listing-card`, `listing-detail-dialog`,
  `create-listing-dialog`, `sales-view`, `purchases-view`.
- `lib/arc/access-check.ts` (Phase 08): matches a Morse file to a listing's `morseEntry` commitment and
  reads Sui membership.

### Cross-chain trust rules (Phase 08)

- An Arc payment never grants Sui access by itself. Only the seller's `addRecipient` does, and the app
  reports "access granted" only after reading the buyer back from the file's member list.
- Every purchase is checked through `verifyPurchaseOnChain` (receipt status, marketplace address,
  emitter, contract storage). Client-side flags or bare transaction hashes are never trusted.
- Access claims are signed by both the paying Arc wallet and the receiving Sui wallet.
- The seller authorizes only the file whose id hashes to the listing's on-chain `morseEntry`.
- The storage engine refuses to sign Sui transactions or Seal session messages unless the wallet
  readiness checks pass (linked, verified Sui identity; connected Sui account equals the linked one;
  Arc and Sui on the same network tier).

## Not built yet

- A dedicated marketplace indexer (listings are discovered by log scan).
- Shared off-chain listing-metadata channel. Titles and descriptions are seller-local, so buyers see
  `Listing #N`.
- A Sui event feed in `/activity` (Sui state is checked per item in the Verification Centre).
- Cross-chain atomicity or verifier-backed escrow between Arc payments and Sui access.
- Private storage on Mainnet (see `MAINNET-READINESS.md`).
