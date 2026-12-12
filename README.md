# ARCIVE

**Private storage. Programmable access. Verifiable payments.**

ARCIVE is a wallet-native drive where your file lives on Walrus, your access policy lives on
Sui through Seal, and anyone can pay you for a file on Arc with USDC. The payment and the
access authorization are independent and both auditable on chain.

ARCIVE v1 (Testnet) is live. Mainnet (v2) is in progress.

---

## Problem

Cloud drives make the provider the account. If the provider fails, is subpoenaed, or decides
to change the terms, the files and the sharing policy go with them. Web3 storage fixes the
storage layer but usually leaves access control, identity and payment to a server somewhere.

## Solution

ARCIVE separates every concern and gives each one to the chain that already does it well:

| Concern            | Where it lives             | Why                                                   |
| ------------------ | -------------------------- | ----------------------------------------------------- |
| Identity           | **Arc** wallet (EVM)       | Pays with native USDC; one familiar signer            |
| Linked identity    | **Sui** wallet             | Owns storage objects and signs access claims          |
| Storage            | **Walrus**                 | Content-addressed, decentralised blob store on Sui    |
| Upload gateway     | **Morse SDK**              | Handles chunking, erasure coding and envelope writes  |
| Encryption         | **Seal**                   | Threshold key servers; recipient-set Move policies    |
| Payment            | **Arc** `ArciveMarketplace`| Non-custodial USDC payment with an on-chain `Purchased` event |
| Verification       | **Verification Centre**    | Live, read-only re-check of every step with sources   |

## Core features

- Private file upload: Morse encrypts with Seal and stores the ciphertext on Walrus.
- Paid marketplace: seller creates a listing, buyer pays USDC on Arc, buyer signs a dual
  (Sui + Arc) access claim, seller authorises on Sui.
- Verification Centre: for any file or purchase, re-runs the checks live and shows the
  on-chain sources (no cached "verified" badges).
- Activity timeline: your Arc marketplace events plus your local app index, side by side.
- Receipts: a privacy-scrubbed, reverifiable JSON receipt shareable by URL.

## Architecture

```mermaid
flowchart LR
    U[User browser] -->|connect| ARC[Arc wallet]
    U -->|connect| SUI[Sui wallet]
    U -->|upload| MORSE[Morse SDK]
    MORSE -->|Seal encrypt| SEAL[Seal key servers]
    MORSE -->|store ciphertext| WAL[Walrus]
    MORSE -->|register| SUIO[Sui: ARCIVE Move package]

    B[Buyer] -->|USDC purchase| MKT[ArciveMarketplace on Arc]
    MKT -->|Purchased event| AV[Arc verifier]
    B -->|sign dual claim| S[Seller]
    S -->|authorize recipient| SUIO
    B -->|read blob| WAL
    B -->|unseal key| SEAL

    AV --> VC[Verification Centre]
    SUIO --> VC
    WAL --> VC
```

### Cross-chain flow

1. Seller uploads a private file. Morse encrypts it with Seal and writes the ciphertext to
   Walrus. The seller records a Sui object that holds the recipient set.
2. Seller creates an `ArciveMarketplace` listing on Arc with a USDC price and a commitment
   to the Morse entry id.
3. Buyer pays USDC on Arc. `ArciveMarketplace` emits `Purchased(buyer, seller, listingId,
   purchaseId, price, feeBps)`.
4. Buyer signs an access claim with their Sui wallet and their Arc wallet (dual signature).
5. Seller verifies the Arc purchase on chain, checks the listing commitment, authorises the
   buyer's Sui address in the ARCIVE Move package.
6. Buyer fetches the ciphertext from Walrus, asks Seal to release the key, and decrypts
   locally. The plaintext never leaves the browser.
7. Either party can open the Verification Centre to re-run every check.

### Why the combination

- Arc gives a payment surface whose gas is denominated in USDC — the user pays once, in one
  currency, without a swap.
- Sui and Walrus give ARCIVE a storage layer where access is a Move policy rather than a
  server rule.
- Seal gives recipient-set private storage without ARCIVE ever handling a key.
- Settlement on Arc and authorization on Sui are deliberately independent: a paid purchase
  does not automatically unlock a file, and the UI says so.

## Network configuration

ARCIVE runs on Testnet or Mainnet. `NEXT_PUBLIC_ARCIVE_NETWORK` sets the default, and users can switch
at any time from the network chip in the top bar or the Network page. Both chains always move together.

| Profile      | Arc           | Sui / Walrus / Seal | Paid private sharing |
| ------------ | ------------- | ------------------- | -------------------- |
| **testnet**  | Arc Testnet   | Sui / Walrus / Seal Testnet | Enabled      |
| **mainnet**  | Arc Mainnet   | Sui / Walrus Mainnet | Coming soon (public files work today) |

If you do not set `NEXT_PUBLIC_ARCIVE_NETWORK` the app starts on Mainnet. Set it to `testnet` to start
on the network where every flow (private files, sharing, paid access) works end to end.

The user's choice is kept in the `arcive-network` cookie and applied with a page reload, so wallets,
storage clients and caches never carry state from one network to the other. API routes read the same
cookie. Endpoint overrides in the environment apply only to the default network.

Deployed Testnet contract (`ArciveMarketplace`):
`0x6E4dB190Dc257FeF579C7a943224B3a6B8f85e39` on Arc chain id `5042002`.

## Installation

Requirements: Node.js 20.9 or newer, Foundry (`forge`) for contract tests.

```bash
git clone https://github.com/Somtiee/Arcive.git
cd Arcive
npm install
cp .env.example .env.local
# edit .env.local, set NEXT_PUBLIC_ARCIVE_NETWORK=testnet
npm run dev
```

The app serves at http://localhost:3000.

## Environment variables

See `.env.example` for the complete annotated list. The ones you must think about:

| Variable | Scope | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_ARCIVE_NETWORK` | public | `testnet` enables paid private sharing; `mainnet` disables it |
| `NEXT_PUBLIC_ARCIVE_MARKETPLACE_TESTNET` | public | Deployed Arc Testnet marketplace address |
| `NEXT_PUBLIC_ARCIVE_MARKETPLACE_MAINNET` | public | Deployed Arc Mainnet marketplace address (none yet) |
| `NEXT_PUBLIC_DECENDRIVE_PACKAGE_ID` | public | Current ARCIVE Sui Move package id for the active tier |
| `SEAL_MAINNET_API_KEY` | **server** | Mainnet Seal commercial credential, if you have one. Never prefix `NEXT_PUBLIC_` |
| `SUI_DEPLOYER_PRIVATE_KEY` | **local-only** | Sui deploy scripts. Never deploy as a build-time env var |

The app reads every `NEXT_PUBLIC_*` with a literal `process.env.NAME` expression so Next.js
can inline it at build time.

## Local development

```bash
npm run dev          # Next dev server
npm run typecheck    # tsc --noEmit
npm run lint         # eslint
npm test             # vitest run tests/unit
npm run verify:network  # read-only checks against the configured network
```

Contracts:

```bash
cd contracts-evm
forge build
forge test           # 45 tests: 30 unit + 13 adversarial/fuzz + 2 invariant
```

Live Testnet check of a real Arc purchase:

```bash
npx tsx scripts/verify-arc-purchase.ts <tx hash>
```

## Testing

- **Unit (vitest):** 128 passing across 14 files. Covers access claims, purchase
  verification, store transitions, verification rollups, receipt scrubbing and activity
  aggregation.
- **Contracts (forge):** 45 passing. Unit, adversarial, fuzz and invariant tests on
  `ArciveMarketplace`.
- **Live Testnet integration:** `tests/integration/*` exercises Sui, Walrus and Seal end
  to end. Needs funded Testnet wallets; not run from CI.
- **Responsive and a11y:** 156 production page renders across 6 widths × 2 themes.
  See `docs/FINAL-QA-REPORT.md` section 9.

## Deployment

### Vercel

`vercel.json` is included. The framework is Next.js 16; nothing special is needed on
Vercel beyond:

1. Import the GitHub repo.
2. Set env vars from `.env.example` in the Vercel project settings:
   - `NEXT_PUBLIC_ARCIVE_NETWORK=testnet`
   - `NEXT_PUBLIC_ARCIVE_MARKETPLACE_TESTNET=0x6E4dB190Dc257FeF579C7a943224B3a6B8f85e39`
   - `NEXT_PUBLIC_DECENDRIVE_PACKAGE_ID=<your package id>`
3. Build. The security headers in `vercel.json` ship automatically.

## Security limitations

ARCIVE went through two internal reviews (`docs/SECURITY-FINDINGS.md`, `docs/FINAL-QA-REPORT.md`).
Items that remain open and matter:

- **No external audit.** Both reviews are internal.
- **Mainnet private sharing is disabled** until a commercial Mainnet Seal credential, a
  server-side key-server proxy and a passing Mainnet end-to-end test exist.
- **Listing metadata (title, description) lives only in the seller's browser.** Buyers see
  `Listing #N` until the seller shares the metadata. Purchase and access still work across
  devices. See U-1 in `docs/MAINNET-READINESS.md`.
- **Walrus Testnet blobs can expire or be wiped.** For a kept demo file, re-upload if the
  blob is gone before the recording.
- **Public Sui and Arc RPCs are rate-limited** and will return HTTP 429 under bursts. The
  app retries with backoff; production needs a dedicated provider.
- **No formal security audit has been performed.** The code is not claimed to be free of
  vulnerabilities.

For the full list, see:

- `docs/FINAL-QA-REPORT.md`
- `docs/SECURITY-FINDINGS.md`
- `docs/CONTRACT-SECURITY.md`
- `docs/MAINNET-READINESS.md`

## Documentation

- `docs/ARCHITECTURE.md` — the full architecture
- `docs/ARC-PAYMENTS.md` — payment flow and contract
- `docs/ACCESS-MARKETPLACE.md` — dual-signed access claims
- `docs/VERIFICATION-CENTRE.md` — what each check proves and does not prove
- `docs/CONTRACT-SECURITY.md` — contract review and pause semantics
- `docs/SECURITY-FINDINGS.md` — findings table
- `docs/FINAL-QA-REPORT.md` — Phase 08 release review
- `docs/MAINNET-READINESS.md` — what is required to turn Mainnet private flows on
- `docs/HACKATHON-SUBMISSION.md` — submission details
- `docs/RELEASE-REPORT.md` — final release status

## License

See `LICENSE` if present. Otherwise all rights reserved by the author for the duration of
the hackathon; a permissive license will be added after judging.

---

Built by Somtiee for the ARC × WALRUS hackathon.
