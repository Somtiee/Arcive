# ARCIVE architecture (foundation)

ARCIVE runs on two independent chains: **Arc** (EVM; for payments, not built yet) and **Sui**, which hosts
Walrus storage, Seal key policies and the ARCIVE (DecenDrive) file contract. Each concern has one module. UI
code calls these modules and never builds its own clients or endpoints.

```
lib/config/networks.ts      Network profile: Arc, Sui, Walrus, Seal, contract IDs. The only place endpoints live.
lib/config/server-env.ts    Server-only secrets (TREASURY_ADDRESS), validated lazily.

lib/arc/client.ts           Arc EVM: read-only JSON-RPC (chain ID, block), explorer links. Payments go here later.

lib/sui/client.ts           Sui clients: gRPC (objects, balances, execution) and GraphQL (events, history).
lib/sui/queries.ts          Read helpers on top of those clients, with retry and paging. All server reads use these.
lib/sui/use-transaction-executor.ts
                            The one way the UI submits transactions: build over gRPC, wallet signs, execute over gRPC.
lib/sui/wallet.ts           SUI and WAL balances; InsufficientWalError. No token swaps.
lib/sui/contract.ts         DecenDrive Move calls and the package IDs to query.
lib/sui/explorer.ts         Sui explorer links for the configured network.

lib/sui/walrus-network.ts   Walrus client factory, package config, on-chain WAL coin type.
lib/sui/walrus.ts           Walrus writes: encode → register (+ app fee + File row) → upload via relay → certify; delete.
lib/sui/walrus-storage.ts   Epochs, renewal and live WAL cost estimates.
lib/sui/walrus-read.ts      Walrus reads through /api/blob (official aggregator first, then fallbacks).

lib/sui/encryption.ts       Client-side encryption (current DecenDrive scheme). The future home of Seal.
lib/sui/share-crypto.ts     Share key wrapping (current scheme; see SECURITY-FINDINGS.md).

lib/drive/*                 App-level metadata: folders, trash, display names, search, the drive-layout manifest
                            (encrypted on Walrus, anchored in a DriveProfile object), local caches.
app/api/*                   Server read endpoints (owned / shared-out / received files, share access, blobs, health).
```

## Network selection

`NEXT_PUBLIC_ARCIVE_NETWORK=mainnet|testnet` selects Arc, Sui, Walrus and Seal together. Arc and Sui can be
overridden separately (`NEXT_PUBLIC_ARC_NETWORK`, `NEXT_PUBLIC_SUI_NETWORK`). If the two tiers differ, the
config throws unless `NEXT_PUBLIC_ALLOW_MIXED_NETWORKS=true`, and the label then says "mixed". Arc Mainnet
can never be silently paired with Walrus Testnet.

What lives where:

- **In config:** endpoint URLs, the Sui wallet chain, Arc chain IDs, and DecenDrive package IDs. All URLs can
  be overridden by env.
- **Read from chain:** Walrus system and staking object IDs (SDK constants that match the Walrus network
  reference), storage and write prices, shard count, epochs and the WAL coin type.
- **Never stored:** prices, or Walrus package IDs.

## Why gRPC and GraphQL (no JSON-RPC, no Tatum)

Public Sui fullnodes stopped serving JSON-RPC. DecenDrive worked around that by routing everything through
Tatum's gateway with an API key, behind a `/api/sui-rpc` proxy. ARCIVE replaces it as follows:

- **Object, balance, dynamic-field and execution calls** use `SuiGrpcClient` against the official fullnode.
- **Event and transaction history** uses `SuiGraphQLClient`. gRPC fullnodes do not index these.
- **dapp-kit 1.x** still requires a JSON-RPC client. It only receives the network name. Transactions are built
  and executed by `useSuiTransactionExecutor`, and the wallet only signs prepared bytes.

No API key or proxy is needed. For production, point the gRPC and GraphQL URLs at a dedicated provider.

## Storage payments

Users pay Walrus storage in **WAL** and fees and gas in **SUI**, from their own wallet. Before any upload or
renewal is signed, the app estimates the WAL cost from the live Walrus system state. If the wallet is short it
stops with `InsufficientWalError`. There is no DEX, no swap and no auto-conversion; Cetus was removed.

## Not built yet

- The payment marketplace on Arc.
- Seal-based encryption and access policies.
- Morse integration. Its compatibility is assessed in `MAINNET-READINESS.md`.
