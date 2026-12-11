# ARCIVE

Private storage. Programmable access. Verifiable payments.

ARCIVE is evolving from DecenDrive: a wallet-native drive on Sui and Walrus, with Arc (EVM) payments to come.

> **Security status:** uploads go through Morse to Walrus. On the **Hackathon Testnet** profile, files can be
> encrypted with Seal before upload and only listed recipients can decrypt them (tested end to end on Testnet).
> On **Mainnet**, private storage is off and every upload is public. Files from the old DecenDrive scheme are
> exposed: its key scheme has been removed and those files are shown read-only as "re-upload required".
> See [docs/SECURITY-FINDINGS.md](docs/SECURITY-FINDINGS.md).

## Stack

- Next.js 16, React 19, TypeScript (strict), Tailwind, TanStack Query
- Sui: `@mysten/sui` gRPC + GraphQL clients (official endpoints), `@mysten/dapp-kit` for wallets
- Walrus: `@mysten/walrus`, official upload relay and aggregator
- Arc (EVM): network config and read-only RPC; payments not built yet
- Morse SDK (`@arcadiasystems/morse-sdk`) for every upload, Seal (`@mysten/seal`) for private files on Testnet
- DecenDrive Move contract (`contracts/`): legacy, read-only in the app

No Tatum, no Cetus, and no token swaps. Users pay storage in WAL and gas and the upload-relay tip in SUI from
their own wallet; prices are read live before each upload.

## Run locally

Node 20.9+ for the app; Node 22.18+ for `npm run verify:network`.

```bash
npm install
cp .env.local.example .env.local   # Hackathon Testnet profile
npm run verify:network       # read-only check of every configured endpoint
npm run dev                  # http://localhost:3000/dashboard
```

## Networks

`NEXT_PUBLIC_ARCIVE_NETWORK=testnet|mainnet` selects one of two profiles and switches Arc, Sui, Walrus, Morse and
Seal together without code changes:

- **Hackathon Testnet**: Arc Testnet, Sui/Walrus/Morse/Seal Testnet. Public and private (Seal) uploads, recipient sharing.
- **Mainnet**: Arc Mainnet, Sui/Walrus/Morse Mainnet. Public uploads only, each confirmed explicitly in the app.

Capabilities are established by live checks (Network page), not by configuration flags.
Mixing tiers (e.g. Arc Mainnet with Walrus Testnet) is refused unless `NEXT_PUBLIC_ALLOW_MIXED_NETWORKS=true`.
All endpoints can be overridden. See [.env.example](.env.example) and [lib/config/networks.ts](lib/config/networks.ts).

The public Sui endpoints are rate-limited. For production, set `NEXT_PUBLIC_SUI_GRPC_URL` and
`NEXT_PUBLIC_SUI_GRAPHQL_URL` to a dedicated provider.

## Scripts

| Command | |
| --- | --- |
| `npm run build` / `typecheck` / `lint` | Build and checks |
| `npm test` | Unit tests (no network) |
| `ARCIVE_TESTNET_WALLETS=wallets.json npm run test:testnet` | Live Testnet integration tests with throwaway wallets (spends Testnet SUI/WAL only) |
| `npm run verify:network` | Read-only network check (Sui, Walrus, Arc, contract) |
| `npm run publish:contract` / `upgrade:contract` | Publish or upgrade the Move package (Mainnet; spends SUI) |
| `cd tools/morse-verify && npm install && npm run verify` | Isolated, read-only Morse compatibility check |

## Docs

- [docs/AUDIT.md](docs/AUDIT.md): repository audit, functionality map, what changed
- [docs/MAINNET-READINESS.md](docs/MAINNET-READINESS.md): Morse findings, Mainnet verdict, blockers
- [docs/SECURITY-FINDINGS.md](docs/SECURITY-FINDINGS.md): the DecenDrive encryption flaw and how it was resolved
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): service boundaries and network design
