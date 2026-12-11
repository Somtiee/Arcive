# Security findings

Status: **open, critical.** Found during the ARCIVE foundation audit (2026-12-11). Nothing here has been
fixed in code yet; the current scheme is kept so that existing files stay readable until a migration exists.
The encryption code lives in `lib/sui/encryption.ts` and `lib/sui/share-crypto.ts`.

## 1. The file encryption key is published on-chain (critical)

DecenDrive encrypts every file with AES-256-GCM in the browser. The key is derived once per wallet:

```
key = SHA-256( wallet signature over "DecenDrive::SealFallback::<owner>::Mainnet" )
```

The value the code calls `keyHashHex` / `encryptionKeyHash` is `toHex(key)`: the key itself, not a hash
of it. It is written to public chain state on every upload and share:

- the `encryption_key_hash` field of the DecenDrive `File` object (`register_file`),
- the `encryptionKeyHash` attribute on the Walrus `Blob` object,
- the `ShareInvitation` object and share events.

**Impact.** Anyone can read the value from Sui, download the ciphertext from any Walrus aggregator, and decrypt.
Because the key is per wallet, not per file, one leaked value decrypts every file that wallet ever uploaded,
including the encrypted drive-layout manifest. All files uploaded by DecenDrive to Mainnet so far must be
treated as public.

## 2. Share "wrapping" uses only public inputs (critical)

`deriveShareAccessKey` computes `SHA-256("DecenDrive::ShareAccess::<owner>::<recipient>::<blobId>")`. Every
input is public, so anyone can unwrap a share's `keyWrapper`. This is not access control. It is also moot,
given finding 1.

## 3. Access rules are not enforced cryptographically (high)

View/download permissions, revocation and expiry are stored on-chain and checked by the app UI and the
`/api/files/share-access` route. Nothing stops a client from skipping those checks, and the share-access
route fails open (`canView: true, canDownload: true`) on any error.

## 4. Seal was advertised but not used (medium, fixed in copy)

The UI and README said files were "encrypted with Seal" and that "we cannot read your content" / "only
permitted wallets can decrypt". No code path used Seal: the Seal branch in `walrus.ts` pointed at package
`0x1` and had no matching decrypt path, so enabling it would have produced files the app could not decrypt.
That branch was removed, and the copy now describes the scheme accurately without the false claims.

## Required before ARCIVE stores private data

1. **Per-file random keys.** Generate a fresh 256-bit key per file; never derive file keys from a wallet signature.
2. **Nothing secret on-chain.** If an integrity value is needed, store a real hash (e.g. SHA-256 of the
   ciphertext), never key material.
3. **Real access control for sharing.** Either Seal (identity-based encryption with an on-chain
   `seal_approve` policy that checks the access list, expiry and revocation), or asymmetric key wrapping to
   the recipient's public key. On Mainnet, Seal needs commercial key-server credentials
   (see `MAINNET-READINESS.md`).
4. **New key-derivation domain.** Do not reuse the `DecenDrive::SealFallback` message; a new scheme must not be
   able to produce the leaked key.
5. **Migration and disclosure.** Existing Mainnet files cannot be made private again. Re-encrypting and
   re-uploading protects future copies only. Users should be told their existing uploads are exposed.
6. **Fail closed.** `/api/files/share-access` should not grant access on errors.
