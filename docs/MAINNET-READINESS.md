# Mainnet readiness

Assessed 2026-12-11 against live Sui/Walrus Mainnet and Testnet and Arc Mainnet and Testnet. Every check was
read-only: no transactions were sent, no storage was bought and no credentials were used.

## Verdict

| Scope | Verdict |
| --- | --- |
| Morse for ARCIVE's use case (private files shared with specific wallets) | **MAINNET BLOCKED** |
| Morse for public (unencrypted) content | Works on Mainnet |
| ARCIVE's own stack (Sui gRPC/GraphQL, Walrus, Arc RPC) | Reachable and correctly configured |
| ARCIVE's current encryption | **Not fit for private data** (see `SECURITY-FINDINGS.md`) |

**Why Morse is blocked:** encrypted recipient sharing needs Seal, and Mainnet has no Seal key server that works
without commercial credentials. The Morse SDK refuses to build its Seal adapter on Mainnet. Mysten's Mainnet
Seal committee aggregator answers `HTTP 401` to requests without an API key. Both were confirmed live by
`tools/morse-verify`.

**What unblocks it:** a commercial Seal API key (Mysten's committee or an independent operator), passed as
`apiKeyName: "x-api-key"` / `apiKey` on `MAINNET_SEAL_COMMITTEE`, plus a rerun of `tools/morse-verify` with
`SEAL_API_KEY` set and one funded end-to-end encrypt/decrypt test. That test needs explicit approval, because
it spends real SUI and WAL.

## Morse capability matrix (Mainnet)

Sources: `@arcadiasystems/morse-sdk` 0.12.0 and `@arcadiasystems/morse-uploader` 0.5.0 (published source,
README, CHANGELOG, `config.js`, `compatibility.js`), and the live checks in `tools/morse-verify`.

| # | Capability | Mainnet | Evidence |
| --- | --- | --- | --- |
| 1 | Upload a file | Yes, with WAL | Walrus upload relay or own publisher. No canonical publisher, so the user pays WAL. The SDK records a wallet-signed upload via the relay on Mainnet (2026-09-11, via morse-uploader). |
| 2 | Create the Morse on-chain entry | Yes | Package `0x4fc7af5d…dcae2` and `PublicationRegistry` `0x8d8b23c7…68ea` exist on Mainnet (verified). The SDK's entry lifecycle passed on Mainnet on 0.6.0; it has not been rerun on 0.12.x. |
| 3 | Retrieve the stored file | Yes | Aggregator reads; the official Mainnet aggregator is reachable (verified). |
| 4 | Recipient-based encrypted sharing | **No** | `RecipientFile` with a Seal prefix (`createEncryptedRecipientFile` / `uploadEncryptedRecipientFileFromBytes`) needs a Seal adapter, which needs credentials. |
| 5 | Seal authorization and decryption | **No** | `DefaultSealAdapter.fromMorseConfig` throws `ConfigurationError` on Mainnet; the committee aggregator returns 401 (verified). |
| 6 | Usable entry ID / blob ID | Yes | Results return the entry / `RecipientFile` ID, the Walrus blob ID and the blob object ID. |

Testnet: all six work without credentials. Two open Seal key servers are pinned and exist on-chain (verified).
This is the only network where Morse's full test suite passes (`TESTED_SUBSTRATE.suiNetwork = "testnet"`).

### Seal on Mainnet: commercial requirement

- Every Mainnet Seal operator is commercial. Mysten's committee (`0x686098f1…7595`, aggregator
  `https://seal-aggregator-mainnet.mystenlabs.com`) is one logical server fronting a 5-of-8 committee and
  requires an issued API key.
- This must fail before upload, not at decrypt time. Seal reads key-server public keys from chain, so
  **encryption succeeds without credentials and only decryption fails.** A misconfigured app would pay to store
  ciphertext that nobody can ever read. Morse 0.5.0 shipped exactly this bug. ARCIVE removed its own half-built
  Seal branch for the same reason.
- The key is a secret. It belongs server-side or with a key-server proxy, not in a `NEXT_PUBLIC_*` variable.

### Integration constraints if ARCIVE adopts Morse

- **Peer pins.** morse-sdk 0.12.0 requires `@mysten/sui` `>=2.39.1 <2.40`, `@mysten/walrus` `1.2.39`
  and `@mysten/seal` `1.5.4`. ARCIVE runs sui 2.17.0 / walrus 1.1.7 (constrained by `@mysten/dapp-kit` 1.0.6,
  which is deprecated). Adopting Morse means moving to `@mysten/dapp-kit-react` and the sui 2.39 line together.
  `tools/morse-verify` is a separate npm project so this conflict does not touch the app.
- **Data model.** Morse `RecipientFile` objects are a different contract from ARCIVE's DecenDrive `File` /
  `ShareInvitation`. Existing files stay on the DecenDrive contract unless they are migrated.

## ARCIVE network checks

`npm run verify:network` (read-only) checks exactly what the app is configured with:

| Check | Mainnet | Testnet |
| --- | --- | --- |
| Sui gRPC chain ID | PASS `35834a8a` | PASS `4c78adac` |
| Sui GraphQL chain ID and checkpoint | PASS | PASS |
| Walrus system object (via gRPC) | PASS: 1000 shards, epoch 45, 116,356 FROST/MiB/epoch | PASS: epoch 608, 5,299 FROST/MiB/epoch |
| Official Walrus aggregator | PASS | PASS |
| Walrus upload relay tip config | PASS | PASS |
| Arc RPC chain ID | PASS `5042` | PASS `5042002` |
| ARCIVE contract package | PASS when `NEXT_PUBLIC_DECENDRIVE_PACKAGE_ID` is set | No deployment |

Prices are read live and are only quoted here as a snapshot. The app never hardcodes them.

`walrus.globalstake.io` answered `502` on repeated checks and was dropped from the default fallback aggregators.

## Remaining Mainnet blockers for ARCIVE

1. The encryption flaw in `SECURITY-FINDINGS.md`, which exposes every existing file.
2. Commercial Seal credentials for any Seal-based sharing.
3. The dapp-kit 1.x → dapp-kit-react migration, needed for sui ≥ 2.39 and therefore for Morse or a current Seal.
4. Public Sui endpoints are rate-limited. Production needs a dedicated gRPC/GraphQL provider, set through env.
5. No Testnet deployment of the DecenDrive contract, so the whole app cannot be exercised end to end on Testnet.
6. Wallet-signed flows (upload, share, renew, delete) compile and use the new gRPC executor, but they have not
   been run with a real wallet. That needs a funded wallet and explicit approval to spend.
