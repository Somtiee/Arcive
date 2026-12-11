# DecenDrive → ARCIVE repository audit

Audited 2026-12-11 on branch `arcive/foundation`. This covers the state of the code as found, what was
changed to secure the foundation, and what still blocks production.

## Phase 04 update (2026-12-11)

The sections after this one record the foundation audit as it was. Phase 04 replaced the storage engine, and
these parts of the earlier audit no longer apply:

| Area | Foundation audit | After Phase 04 |
| --- | --- | --- |
| Dependencies | sui 2.17.0, walrus 1.1.7, dapp-kit 1.0.6 | sui 2.39.1, walrus 1.2.39, seal 1.5.4, dapp-kit 1.1.17, morse-sdk 0.12.0, vitest 5.1.2 (dev), all exact |
| Storage | DecenDrive contract + direct Walrus upload | Morse `RecipientFile` via `lib/storage/morse-adapter.ts`. Every reported Morse upload goes through the Morse SDK. There is no direct-Walrus fallback |
| Encryption | Wallet-derived AES key, published on-chain | Removed. Seal (Testnet only), verified live. See `SECURITY-FINDINGS.md` |
| File metadata | Encrypted manifest on Walrus anchored in `DriveProfile` | Local, per network and owner, browser index (names, folders, tags). Only opaque names go on-chain. No external database |
| Fees | Treasury app fee added to uploads and shares (`/api/treasury`, `lib/sui/fees.ts`) | Removed. Users pay only Walrus storage, the relay tip and gas |
| Routes | `/api/files/*` (7 routes), `/api/treasury` | Deleted. Added `/api/storage/capabilities` (server-only Seal credential probe) and `/api/legacy/files` (read-only, Mainnet) |
| UI | `DriveExplorer`, share invitations, rent panel, overview/marketplace/activity/verification views | `components/storage/*`: files, shared with me, trash, network, legacy, settings |
| Tatum / Cetus | Removed in the foundation pass | Still absent. No automatic swaps. Insufficient WAL/SUI stops the action with a message |
| Lint | 13 errors, 3 warnings | **0 errors, 0 warnings** (the flagged UI was deleted or rewritten; the Phase 03 `edit-profile-dialog` effect fixed) |
| Tests | none | `npm test`: 9 files, 79 unit tests. `npm run test:testnet`: 13 live Testnet tests (needs funded throwaway wallets) |

Deleted modules: `lib/drive/*`, `lib/sui/{encryption,share-crypto,share-invitations,fetch-share-invitations,
collect-share-sent,contract,walrus,walrus-read,find-decendrive-file,drive-profile,read-file-metadata,fees}`,
`lib/config/server-env.ts`, and the `components/drive` panels listed above. The Move contract under
`contracts/` is kept only because legacy Mainnet objects use its types. The app no longer calls it.

## Stack

| Area | As found | Now |
| --- | --- | --- |
| Framework | Next.js 16.2.6 (Turbopack), React 19, TypeScript, Tailwind | unchanged |
| Dependencies | Mysten packages pinned to `latest` | Pinned exact versions (sui 2.17.0, walrus 1.1.7, dapp-kit 1.0.6) |
| Sui reads | JSON-RPC via Tatum gateway (`TATUM_API_KEY`), `/api/sui-rpc` proxy, public-fullnode fallback | Official Sui gRPC + GraphQL, no key, no proxy |
| Sui writes | dapp-kit `useSignAndExecuteTransaction` → JSON-RPC via proxy | `useSuiTransactionExecutor`: gRPC build, wallet sign, gRPC execute |
| Walrus | SDK, upload relay, hardcoded Mainnet aggregator and package config | Same SDK; network from config; prices from chain |
| WAL funding | Cetus aggregator swapped SUI→WAL automatically before uploads/renewals | Removed. Users hold WAL; the app checks balance first |
| Encryption | AES-GCM, wallet-derived key; unfinished Seal branch | Same scheme (kept for compatibility); Seal branch removed. **Critical flaw**, see `SECURITY-FINDINGS.md` |
| Network | Mainnet hardcoded throughout (URLs, package config, wallet chain, explorer) | `lib/config/networks.ts`, env-selected, Arc + Sui/Walrus |

## Status: build, typecheck, lint

| Command | Before | After |
| --- | --- | --- |
| `npm run typecheck` | pass | pass |
| `npm run build` | **fail**: `Missing TREASURY_ADDRESS` thrown at import of `/api/treasury` | pass (secret validated on use) |
| `npm run lint` | 13 errors, 3 warnings | 13 errors, 3 warnings: the same pre-existing React Compiler rules in UI files (`dashboard/page.tsx`, `DriveExplorer`, `ItemMenu`, `MobileDriveNav`, `ReceivedPanel`, `StorageRentPanel`, `wallet-connect-button`, `DriveSearchBox`); none introduced |
| `npm run verify:network` | did not exist | 11/11 on Mainnet with the package ID set; 6/7 on Testnet (no contract deployed) |

The lint errors are `set-state-in-effect`, `purity` (`Date.now` during render), `refs` and
`preserve-manual-memoization`. They were left alone because they sit in UI slated for redesign, and changing
effect timing there cannot be verified without a wallet session.

## Functionality map (preserved)

### Routes

| Route | Purpose |
| --- | --- |
| `/` | Landing page, wallet connect |
| `/dashboard` | The drive. Views: My Drive (folders, search, preview, rename, move), Upload, Shared (outgoing), Received (pending / accepted), Storage rent, Trash |
| `GET /api/files/owned` | Owned Walrus blobs + DecenDrive `File` objects, merged with metadata, trash state, storage epochs |
| `GET /api/files/shared-out` | Shares the wallet sent (events → invitation objects), with revoke state |
| `GET /api/files/received` | Invitations to the wallet (owned objects + events), pending / accepted, paginated |
| `GET /api/files/share-invitation` | One invitation object |
| `GET /api/files/share-access` | Live view/download/revoke flags for a share, from the `File` object metadata |
| `GET /api/files/sender-file` | The sender's `File` object for a blob ID |
| `GET /api/files/drive-profile` | The wallet's `DriveProfile` (anchor for the encrypted drive-layout manifest) |
| `GET /api/blob` | Streams a blob from the official Walrus aggregator, then fallbacks |
| `GET /api/treasury` | Public fee address (503 if unset) |
| `GET /api/health` | Sui gRPC + GraphQL reachability for the configured network |

### Move contract (`contracts/sources/decendrive.move`, Mainnet original `0x96458b…d362`, published-at `0xa37e00…3a37`)

`File`, `ShareInvitation` and `DriveProfile` objects. Entry functions:

- **Files:** `register_file`, `update_metadata`, `upsert_metadata_key`, `move_to_trash`, `restore_from_trash`, `touch_access`.
- **Drive profile:** `create_drive_profile`, `update_drive_state`.
- **Sharing:** `share_file`, `send_share_invitation`, `send_private_share_invitation` (not called by the app), `accept_share_invitation`, `decline_share_invitation`, `revoke_access`.

`ShareInvitation` and the share events are typed under `0xa7dda3…6a7f`. Queries include every known package ID
because object types keep the package that defined them.

### Client flows

- **Upload:** check WAL → encrypt → Walrus encode → one transaction (register blob + app fee + `register_file`) → upload slivers via relay → certify transaction.
- **Download / preview:** `/api/blob` → decrypt with the wallet-derived key (owner) or unwrapped share key (recipient).
- **Share:** wrap key → `send_share_invitation` (+ share fee); recipient accepts or declines; owner revokes or restores per invitation (metadata keys on the `File`).
- **Drive layout** (folders, names, trash timestamps): JSON manifest, encrypted, stored on Walrus, anchored in `DriveProfile`.
- **Storage rent:** list blobs near expiry, estimate WAL live, batch `extend_blob` in one transaction.
- **Delete:** move to trash on-chain; permanent delete destroys deletable Walrus blobs.

## Live verification after the migration

The production build was run locally and its read routes were called with a public Mainnet address that has
DecenDrive files:

- `/api/files/owned`: 16 files, with names, trash state and storage epochs.
- `/api/files/shared-out`: 10 shares. `/api/files/received`: 9 accepted.
- `/api/files/sender-file`: the `File` object was found and the owner matches. `/api/health`: ok.

For comparison, the deployed DecenDrive app (decendrive-three.vercel.app) returned 0 owned files and a 503
for shared-out on the same address. Its Sui reads no longer work.

### Pre-existing quirk noted, not changed

`/api/files/share-access` reports `canView: false, canDownload: false` for a file whose metadata has a
`share_revoked_invitations` key but no `link_view` / `link_download` keys. This means any revoked invitation
hides the access flags for the file's other shares too. The route also fails open on errors.

## What changed (summary)

- **Tatum.** Removed `lib/tatum/`, `app/api/sui-rpc`, `lib/sui/rpc-resilient.ts`, `lib/env.ts` and the
  `@tatumio/tatum` dependency. All reads moved to `lib/sui/queries.ts` (gRPC + GraphQL). The contract
  publish/upgrade scripts also moved to gRPC.
- **Cetus.** It was only used for automatic SUI→WAL swaps before upload and renewal. Removed `lib/sui/swap.ts`
  and `@cetusprotocol/aggregator-sdk`. Uploads and renewals now check WAL first and stop with a clear message.
- **Storage cost.** Upload estimates come from the SDK's `storageCost` on live system state. Renewals are
  priced from the on-chain encoded `storage_size`. The previous estimate re-encoded it and overstated the cost.
- **Network config.** `lib/config/networks.ts` covers Arc, Sui, Walrus and Seal. Mixed tiers are refused unless
  explicitly allowed. Mainnet literals were removed from code, including explorer links, the wallet chain and
  the dapp-kit network.
- **Service boundaries.** `lib/arc`, the Sui clients and queries, the transaction executor, Walrus
  write/read/storage, encryption and app metadata (see `ARCHITECTURE.md`). The unused `lib/sui/seal.ts`,
  `lib/sui/network.ts` and `@mysten/seal` were removed.
- **Copy.** Removed the false "Seal" and "we cannot read your content" claims and the Tatum mentions.
- **Tooling.** `scripts/verify-network.mjs` and `tools/morse-verify/` (isolated, read-only).
- **Env.** `.env.example` documents every variable; `TATUM_API_KEY` is gone.

## Remaining blockers

See the end of `MAINNET-READINESS.md`. The critical one is the encryption flaw in `SECURITY-FINDINGS.md`.
