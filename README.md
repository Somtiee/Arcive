# ARCIVE

Private storage. Programmable access. Verifiable payments.

ARCIVE is evolving from DecenDrive: a wallet-native drive on Sui and Walrus, with Arc (EVM) payments to come.

> **Security status:** the encryption scheme inherited from DecenDrive publishes key material on-chain, so
> stored files are **not private** yet. Do not upload sensitive data. See [docs/SECURITY-FINDINGS.md](docs/SECURITY-FINDINGS.md).

## Stack

- Next.js 16, React 19, TypeScript (strict), Tailwind, TanStack Query
- Sui: `@mysten/sui` gRPC + GraphQL clients (official endpoints), `@mysten/dapp-kit` for wallets
- Walrus: `@mysten/walrus`, official upload relay and aggregator
- Arc (EVM): network config and read-only RPC; payments not built yet
- DecenDrive Move contract (`contracts/`)

No Tatum, no Cetus, and no token swaps. Users pay storage in WAL and fees and gas in SUI from their own wallet.

## Run locally

Node 20.9+ for the app; Node 22.18+ for `npm run verify:network`.

```bash
npm install
cp .env.example .env.local   # set NEXT_PUBLIC_DECENDRIVE_PACKAGE_ID and TREASURY_ADDRESS
npm run verify:network       # read-only check of every configured endpoint
npm run dev                  # http://localhost:3000/dashboard
```

## Networks

`NEXT_PUBLIC_ARCIVE_NETWORK=mainnet|testnet` switches Arc, Sui, Walrus and Seal together without code changes.
Mixing tiers (e.g. Arc Mainnet with Walrus Testnet) is refused unless `NEXT_PUBLIC_ALLOW_MIXED_NETWORKS=true`.
All endpoints can be overridden. See [.env.example](.env.example) and [lib/config/networks.ts](lib/config/networks.ts).

The public Sui endpoints are rate-limited. For production, set `NEXT_PUBLIC_SUI_GRPC_URL` and
`NEXT_PUBLIC_SUI_GRAPHQL_URL` to a dedicated provider.

## Scripts

| Command | |
| --- | --- |
| `npm run build` / `typecheck` / `lint` | Build and checks |
| `npm run verify:network` | Read-only network check (Sui, Walrus, Arc, contract) |
| `npm run publish:contract` / `upgrade:contract` | Publish or upgrade the Move package (Mainnet; spends SUI) |
| `cd tools/morse-verify && npm install && npm run verify` | Isolated, read-only Morse compatibility check |

## Docs

- [docs/AUDIT.md](docs/AUDIT.md): repository audit, functionality map, what changed
- [docs/MAINNET-READINESS.md](docs/MAINNET-READINESS.md): Morse findings, Mainnet verdict, blockers
- [docs/SECURITY-FINDINGS.md](docs/SECURITY-FINDINGS.md): encryption flaw and required fixes
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): service boundaries and network design
