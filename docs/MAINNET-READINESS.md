# Mainnet readiness

Last updated 2026-12-11 (Phase 08). Mainnet was checked read-only: no Mainnet transaction was broadcast, no
Mainnet storage was bought, no contract was deployed to Arc Mainnet and no Mainnet credential was used. The live
Seal/Morse evidence below is from the Phase 04 run of `npm run test:testnet`. That suite was **not re-run in
Phase 08**: it needs funded throwaway Testnet wallets, and the wallet file from Phase 04 no longer exists. The
Phase 08 Arc checks did run live (read-only) against Arc Testnet.

## Verdict

| Scope | Verdict |
| --- | --- |
| Private (Seal-encrypted) storage and recipient sharing on **Testnet** | **Works.** Verified end to end on live Testnet |
| Private (Seal-encrypted) storage on **Mainnet** | **Disabled. Not ready.** No credential; never tested end to end |
| Public uploads through Morse on **Mainnet** | Implemented. Same code path as Testnet, **not yet run on Mainnet** |
| ARCIVE network stack (Sui gRPC/GraphQL, Walrus, Arc RPC) | Reachable and correctly configured on both networks |
| DecenDrive's legacy encryption | Removed. Legacy files are shown as exposed (see `SECURITY-FINDINGS.md`) |
| Arc marketplace on **Testnet** (`0x6E4d…5e39`) | **Works.** Deployed; a real purchase verified live by `scripts/verify-arc-purchase.ts` in Phase 08 |
| Arc marketplace on **Mainnet** | **Not deployed.** Needs explicit approval, a multisig owner and a funded deployer |
| Paid private listings (Arc payment → Seal access) on Mainnet | **Disabled**, because Mainnet Seal is disabled |

**Why Mainnet private storage is off.** Mainnet Seal needs commercial key-server credentials. The Morse SDK
refuses to build its Seal adapter on Mainnet, and Mysten's Mainnet committee aggregator returns `HTTP 401`
without an API key (checked live). ARCIVE's storage profile sets `privateStorageSupported: false` on Mainnet,
and the adapter refuses a Seal upload whenever that flag is off or no Seal adapter exists. Setting
`SEAL_MAINNET_API_KEY` only lets the server probe the committee
(`GET /api/storage/capabilities` → `committeeProbe`). It does **not** enable private storage, because a
configuration flag is not proof that encryption and decryption work.

**What would unblock it.**
1. A commercial Seal credential, held in `SEAL_MAINNET_API_KEY` (server-side only).
2. A server-side key-server proxy, so the browser's Seal client never holds the key. This is not built yet.
3. One funded Mainnet test that encrypts, decrypts as owner, decrypts as a recipient and is refused for an
   outsider. That spends real SUI and WAL and needs explicit approval.
4. Only then flip `privateStorageSupported` for Mainnet.

## Capability matrix: what was actually tested

Legend: **Live** = run against the live network by `tests/integration/testnet-storage.test.ts` with keypair
signers. **Probe** = read-only check. **Unit** = mocked unit test. **Not run** = no evidence yet.

| Capability | Testnet | Mainnet |
| --- | --- | --- |
| Arc wallet connect, network check, Sui identity link | Phase 03 UI (manual) | Phase 03 UI (manual) |
| Storage cost quote, relay tip, WAL/SUI balances, expiry estimate | **Live** | Not run (same read-only code) |
| Upload relay reachable (`/v1/tip-config`) | **Probe** (in-browser) | Probe in app at runtime |
| Seal key servers verified | **Probe**: 2 open key servers verified in browser | **Unavailable**: 401 without a key |
| Public upload through Morse (register → relay → certify + create) | **Live** | **Not run** (would spend WAL) |
| Seal-encrypted upload through Morse | **Live** | **Disabled** |
| Opaque on-chain name / generic content type; ciphertext ≠ plaintext | **Live** | Not run |
| Read-back verification after upload (blob ID + digest) | **Live** | Not run |
| Owner decrypt | **Live** | Disabled |
| Retrieval refuses tampered or mismatched content | **Live** + Unit | Unit only |
| Outsider denied by Seal | **Live** | Disabled |
| Add recipient → recipient decrypts | **Live** | Disabled |
| Remove recipient → new sessions denied | **Live** (same-session cached key still decrypts: documented) | Disabled |
| Recover owned files from chain events | **Live** | Not run |
| Discover files shared with me | **Live** | Not run |
| Extend storage (`extend_blob`) | **Live** | Not run |
| Delete Morse entry + Walrus blob | **Live** | Not run |
| Public file refuses recipients | **Live** | Unit |
| Mixed-network refusal (Arc/Sui tier mismatch) | Unit | Unit |
| Mainnet confirmation before any paid action | UI only (not driven by a test) | UI only |
| Legacy DecenDrive file listing | n/a (no Testnet deployment) | Route built; not run against a live Mainnet wallet in Phase 04 |
| Real browser-wallet signing (Slush etc.) for uploads | **Not run** (tests sign with keypairs) | Not run |
| Arc purchase verification (`verifyPurchaseOnChain`) against a real purchase, plus negative cases | **Live** (Phase 08, read-only) | Not run (no Mainnet contract) |
| Access claim v2 dual signatures (Sui Ed25519 + Arc secp256k1) | Unit, with real keys | Unit |
| Full buyer→seller→Seal flow with two browser wallets | **Not run in Phase 08** (needs manual wallet signing) | Disabled |

Testnet evidence from the last runs (Testnet only):
- private file `0xfe27f959…94d9`, tx `2uTkK4VC…FzQF`
- public file `0x5576140d…4ddf`, tx `RkVnFHqd…yN`
- private file `0xe3b985f6…3bda`, blob `NhI0KhSu…UCs`

## Dependencies

All Mysten and Morse packages are pinned exactly, and together they satisfy the Morse SDK's peer ranges:

| Package | Version |
| --- | --- |
| `@mysten/sui` | 2.39.1 |
| `@mysten/walrus` | 1.2.39 |
| `@mysten/seal` | 1.5.4 |
| `@mysten/dapp-kit` | 1.1.17 |
| `@arcadiasystems/morse-sdk` | 0.12.0 |

The earlier blocker (dapp-kit 1.0.6 pinning sui 2.17) is gone. `@arcadiasystems/morse-uploader` is not used,
because its peer ranges conflict. ARCIVE calls the SDK's `uploadRecipientFileFromBytes` /
`uploadEncryptedRecipientFileFromBytes` directly. `tools/morse-verify` remains a separate, read-only project.

## Seal on Mainnet: commercial requirement

- Every Mainnet Seal operator is commercial. Mysten's committee (`0x686098f1…7595`, aggregator
  `https://seal-aggregator-mainnet.mystenlabs.com`) fronts a 5-of-8 committee and requires an issued API key.
- Encryption needs only the key servers' public keys, which are on-chain, so **encryption can succeed without
  credentials while decryption fails**. A careless app would pay to store ciphertext nobody can read. ARCIVE
  therefore refuses Mainnet private uploads up front instead of trying them.
- The key is a secret. It stays in a server-side environment variable, never in a `NEXT_PUBLIC_*` variable or
  the browser bundle. The build output was scanned to confirm this.

## Network checks

`npm run verify:network` (read-only) checks the configured endpoints:

| Check | Mainnet | Testnet |
| --- | --- | --- |
| Sui gRPC chain ID | PASS `35834a8a` | PASS `4c78adac` |
| Sui GraphQL chain ID and checkpoint | PASS | PASS |
| Walrus system object (via gRPC) | PASS | PASS |
| Official Walrus aggregator | PASS | PASS |
| Walrus upload relay tip config | PASS | PASS |
| Arc RPC chain ID | PASS `5042` | PASS `5042002` |

Prices and balances are always read live. Expiry dates are estimates: ARCIVE counts the remaining epochs from
now, or from the current epoch's start when the chain reports it (`lib/storage/epochs.ts`). It does not use
`first_epoch_start`, which does not give real time on Walrus Testnet.

## Remaining blockers for Mainnet

1. **Private storage:** commercial Seal credential, server-side key-server proxy, and a funded end-to-end test.
2. **Public storage:** one approved, funded Mainnet upload, retrieve, extend and delete run with a real wallet.
3. **Real wallet session:** browser-wallet signing for the two-step Morse upload has not been exercised by
   automation. It needs a manual pass on Testnet with a real wallet extension.
4. **RPC capacity:** public Sui endpoints are rate-limited. Production needs a dedicated gRPC/GraphQL provider.
5. **Revocation semantics:** a removed recipient keeps keys already cached in an open session. Users are told
   this; it is inherent to Seal and cannot be fixed in ARCIVE.
6. **Arc marketplace:** deploy to Arc Mainnet only with explicit approval; transfer ownership to a multisig;
   consider fixing CS-3 (`_page` overflow) in that deployment (see `CONTRACT-SECURITY.md`).
7. **Listing metadata:** buyers on other devices see `Listing #N` until a shared, seller-signed metadata
   channel exists.
8. **Indexing:** activity and listing discovery scan the last 50,000 Arc blocks through the public RPC,
   which rate-limits bursts (HTTP 429 seen in Phase 08). Production needs an indexer or a dedicated RPC.
