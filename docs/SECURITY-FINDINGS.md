# Security findings

Found during the ARCIVE foundation audit (2026-12-11). Phase 04 (same day) removed the vulnerable code paths.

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
