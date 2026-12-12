# Security findings

Findings 1–4 came from the ARCIVE foundation audit (2026-12-11), and Phase 04 removed the vulnerable code
paths. The Phase 08 release review (also 2026-12-11) added P8-1 to P8-15 below. Both are internal reviews,
not an external audit, and do not claim the code is free of vulnerabilities. `FINAL-QA-REPORT.md` has the full
results.

| # | Finding | Severity | Status |
| --- | --- | --- | --- |
| 1 | File encryption key published on-chain | Critical | **Code removed. Existing files stay exposed** (this cannot be undone) |
| 2 | Share "wrapping" uses only public inputs | Critical | **Code removed** |
| 3 | Access rules enforced only by the UI and an API route that failed open | High | **Route removed.** Sharing is now Seal-enforced on Testnet |
| 4 | Seal advertised but not used | Medium | **Resolved.** Seal is real on Testnet and not claimed on Mainnet |

## 1. The file encryption key was published on-chain (critical)

DecenDrive encrypted every file with AES-256-GCM in the browser, using one key per wallet:

```
key = SHA-256( wallet signature over "DecenDrive::SealFallback::<owner>::Mainnet" )
```

The value the code called `keyHashHex` / `encryptionKeyHash` was the key itself, not a hash of it. It was written
to the `encryption_key_hash` field of the DecenDrive `File` object, to the `encryptionKeyHash` attribute of the
Walrus `Blob` object, and to `ShareInvitation` objects and share events.

**Impact.** Anyone can read the key from Sui, fetch the ciphertext from any Walrus aggregator and decrypt it. The
key is per wallet, so one leaked value opens every file that wallet uploaded, including the drive-layout manifest.

**Resolution (Phase 04).**
- `lib/sui/encryption.ts`, `lib/sui/share-crypto.ts`, the drive-layout manifest, `lib/drive/*` and every code
  path that derived, stored or used these keys were deleted. ARCIVE cannot create new files under this scheme and
  does not decrypt old ones.
- No old key is preserved or migrated. The `DecenDrive::SealFallback` message is never requested again.
- Legacy files are not imported as ARCIVE files. `GET /api/legacy/files` lists them read-only (Mainnet only),
  and the UI shows them in a separate **Legacy files** view, marked **"Exposed: re-upload required"**. The route
  returns `legacyKeyPublished: true/false` and never returns key material.
- Users can delete a legacy Walrus blob they own. Deleting stops future storage; it does not un-publish a key or
  recall copies already fetched. The UI says so.
- A unit test (`tests/unit/legacy-removed.test.ts`) makes `npm test` fail if the old key-derivation strings,
  encryption modules or `NEXT_PUBLIC_*` secret variables come back.

## 2. Share "wrapping" used only public inputs (critical)

`deriveShareAccessKey` computed `SHA-256("DecenDrive::ShareAccess::<owner>::<recipient>::<blobId>")`. Every input
was public, so anyone could unwrap a share.

**Resolution.** Deleted together with `lib/sui/share-invitations.ts`, `fetch-share-invitations.ts` and
`collect-share-sent.ts`. Sharing now uses Morse `RecipientFile` membership, which the Seal key servers check
on-chain (`seal_approve_with_prefix`) before releasing a key.

## 3. Access rules were not enforced cryptographically (high)

View, download, revocation and expiry flags were checked by the UI and by `/api/files/share-access`, which
returned `canView: true, canDownload: true` on any error.

**Resolution.** The whole `/api/files/*` tree was deleted. On Testnet a private file can only be decrypted by a
wallet the Seal key servers find in the file's on-chain recipient list. This was tested live: a wallet outside the
list is refused; adding it grants access; removing it denies keys to new sessions.

**Known limitation (documented in the share dialog and `ARCHITECTURE.md`).** Revocation stops future key
releases. It cannot recall a key a recipient already received: the Seal client caches released keys in memory for
that session, and a recipient may have saved the plaintext. The live test asserts both behaviours.

## 4. Seal was advertised but not used (medium)

The old UI claimed Seal encryption while no code path used it. **Resolution:** Seal is now implemented with
`@mysten/seal` 1.5.4 through the Morse adapter, on Testnet only, and verified end to end (encrypt, owner decrypt,
recipient decrypt, outsider denial, tamper refusal). On Mainnet the app says private storage is unavailable and
offers public uploads only, labelled as public. It never labels a public blob as private and never silently falls
back from Seal to a public upload.

## Rules that now hold

1. **No wallet-derived file keys.** Seal derives per-file identities (`prefix ‖ nonce`); key servers release
   shares only after an on-chain policy check.
2. **Nothing secret on-chain.** On-chain names are opaque (`arcive-<20 hex>`) and content types generic. Real
   names, folders and tags stay in the owner's browser (`lib/storage/file-index.ts`), which holds no keys.
3. **No key material in browser storage.** Seal session keys live in memory only, expire after 30 minutes and are
   cleared when the wallet changes.
4. **Fail closed.** If Seal is unavailable the private upload is refused. Retrieval verifies the blob ID and SHA-256
   digests and refuses mismatched content.
5. **Secrets stay server-side.** The only credential (`SEAL_MAINNET_API_KEY`) is read by a server route, never
   returned and never shipped in a `NEXT_PUBLIC_*` variable. Error messages pass through `redactSecrets`.

## Still open

- Files uploaded by DecenDrive to Mainnet remain public. Re-uploading through ARCIVE only protects the new copy.
- Mainnet private storage stays disabled until a commercial Seal credential exists and a real Mainnet
  encrypt/decrypt test passes (see `MAINNET-READINESS.md`).

## Phase 08 release review

Severity uses Critical / High / Medium / Low / Informational. "Fixed" means changed in code and covered by a
test or a live check named in `FINAL-QA-REPORT.md`.

| # | Severity | Finding | Status |
| --- | --- | --- | --- |
| P8-1 | Critical | A seller importing a buyer's access claim accepted any `PurchaseCompleted` log in the transaction, from any contract. It did not check the receipt status or the contract's stored purchase, and did not compare the claim's listing with the paid listing. A forged event, or a cheap purchase, could unlock an expensive listing's file | **Fixed.** `verifyPurchaseOnChain` requires success, a call to the marketplace, exactly one event emitted by the marketplace, and agreement with `getPurchase()`; the claim's listing id must match |
| P8-2 | High | Access claims carried only a Sui signature. Anyone who knew a buyer's public Arc address could claim that buyer's purchase for their own Sui wallet | **Fixed.** Claim v2 needs the paying Arc wallet's EIP-191 signature too (checked with `verifyMessage`, so smart-contract wallets work). v1 claims are refused |
| P8-3 | High | Activity times for Arc events were invented with `Date.now()` | **Fixed.** Times come from block headers (bounded, deduplicated); if a header cannot be read the event says "time unknown" with its block number |
| P8-4 | Medium | Re-importing a claim reset a purchase that already had access granted; the purchase state machine accepted any transition | **Fixed.** Transition table; records never move backwards |
| P8-5 | Medium | The seller marked "access granted" without checking the Sui result, and could add the same buyer twice | **Fixed.** Membership is read back from the Morse file before "access granted"; an existing member is recorded without a second transaction |
| P8-6 | Medium | Wallet readiness (linked, verified Sui identity, matching networks) was enforced only by disabled buttons | **Fixed.** The storage engine refuses to sign any Sui transaction or Seal session message unless readiness passes |
| P8-7 | Medium | Listing updates and deactivations reported success for reverted transactions | **Fixed.** Receipt status is checked |
| P8-8 | Medium | Shared receipts published wallet addresses regardless of the owner's choice (the privacy flag was ignored), and decoding only rejected a few forbidden fields at the top level | **Fixed.** Addresses and titles are off by default; decoding rebuilds the receipt from a strict whitelist, type-checks every field, and caps its size. The receipt page re-verifies everything live and labels the sender's snapshot as unverified |
| P8-9 | Medium | Walrus storage expiry in the Verification Centre was labelled as read from Sui but came from the local index | **Fixed.** The Blob object is read from Sui and the end epoch compared with the live epoch |
| P8-10 | Medium | The buyer's purchase record kept `arcTxHash: null` (stale React state), and the seller stored the price as "0" | **Fixed.** Both come from the verified on-chain purchase |
| P8-11 | Medium | `/activity` and the dashboard's Purchases and Sales views crashed (React error #185) because a store hook returned a new array on every read | **Fixed.** Snapshots are cached; a regression test checks it |
| P8-12 | Medium | Next.js 16.2.6 had published critical and high advisories (proxy bypass, App Router denial of service; vulnerable `postcss` and `sharp`) | **Fixed.** Upgraded to 16.5.1 within the same major; `npm audit --omit=dev` shows no critical or high issues |
| P8-13 | Low | Access-claim links put the claim in the query string, so server logs recorded each buyer's Arc-to-Sui wallet link | **Fixed.** The claim travels in the URL fragment and is removed from the address bar after reading |
| P8-14 | Low | The blob proxy relayed responses of any size | **Fixed.** Capped at the upload limit plus envelope overhead; larger responses get 413 |
| P8-15 | Low | Listing titles defaulted to the private file name | **Fixed.** Title starts empty and the field says it is public |

Still open from Phase 08 (details in `FINAL-QA-REPORT.md`):
- **Medium (functional):** listing titles and descriptions live only in the seller's browser. Buyers see
  `Listing #N`. Purchase and access still work across devices.
- **Low:** three moderate `npm audit` advisories in `css-what`, reached through `@mysten/dapp-kit`'s
  build-time CSS tooling. No fixed version exists; selectors are authored by the library, not users.
- **Informational:** contract findings CS-1 to CS-6 in `CONTRACT-SECURITY.md`. None needs a redeploy for the
  Testnet demo.
