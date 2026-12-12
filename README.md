# ARCIVE

**Private storage. Programmable access. Verifiable payments.**

ARCIVE is a wallet-native drive where people sell access to their files for USDC. The file lives on
**Walrus**, it is registered on **Sui** through **Morse**, private files are encrypted with **Seal**, and
the buyer pays the creator on **Arc**. Every step leaves a record on chain, and anyone can re-check it.

**Live on Arc Mainnet and Walrus Mainnet.** A real file was uploaded, listed and sold there on
12 December 2026 (proof below).

> **Private files on Mainnet are waiting on one thing: a Seal API key.**
> Seal's Mainnet key servers need an API key, and ARCIVE does not have one yet. Until it does, private
> (encrypted) files are switched off on Mainnet, and public files are live. Private files already work
> end to end on **Testnet**, as long as Walrus Testnet is accepting uploads. Private files go live on
> Mainnet as soon as we have the key. Details:
> [Private files and the Seal API key](#private-files-and-the-seal-api-key).

| | |
|---|---|
| Live app | **https://arcivev1.vercel.app** |
| Source | https://github.com/Somtiee/Arcive |
| Built for | The Arc + Walrus Challenge: move USDC on Arc, store content on Walrus through Morse |

![ARCIVE: pay in USDC on Arc, store on Walrus](docs/media/arcive-demo.png)

---

## Contents

1. [The problem](#the-problem)
2. [What ARCIVE does](#what-arcive-does)
3. [Proof: live on Mainnet](#proof-live-on-mainnet)
4. [Features](#features)
5. [How it works](#how-it-works)
6. [How we built it](#how-we-built-it)
7. [Testing and quality](#testing-and-quality)
8. [Run it yourself](#run-it-yourself)
9. [Security and known limits](#security-and-known-limits)
10. [Documentation](#documentation)

---

## The problem

A cloud drive makes the provider the account. If the provider shuts down, gets a legal order or
changes its terms, your files and every sharing rule go with them. Selling access to a file is worse:
a platform holds the file, takes the payment, decides who gets in and keeps a cut.

Decentralised storage solves where the bytes live. It usually leaves the rest to a server: who you
are, who may open the file, and whether someone paid.

## What ARCIVE does

ARCIVE hands each job to the network that already does it well, and keeps them independent so each
can be checked on its own:

| Job | Where it lives | Why there |
|---|---|---|
| Identity and payments | **Arc** wallet (EVM) | Native USDC, so you pay once, in dollars, with no swap |
| Storage identity | A linked **Sui** wallet, or the built-in **ARCIVE key** | Owns storage objects and pays Walrus fees |
| File registry | **Morse** on Sui | One on-chain record per file: owner, blob, recipients |
| Content | **Walrus** | Decentralised, content-addressed blob storage |
| Encryption | **Seal** | Threshold key servers; only listed Sui addresses can decrypt |
| Sale and settlement | `ArciveMarketplace` on **Arc** | Non-custodial: USDC goes straight to the seller in one transaction |
| Proof | **Verification Centre** and shareable receipts | Re-checks every step live against the chains, with sources |

ARCIVE runs no database of its own and never holds a key, a file or a payment.

## Proof: live on Mainnet

These are real records made by the project owner's own wallets on 12 December 2026. Anyone can open
them.

| Step | Network | Record |
|---|---|---|
| Marketplace contract | Arc Mainnet (chain 5042) | [`0xd62AC61231B0237F46A942fB6d16F56eA66394C9`](https://explorer.arc.io/address/0xd62AC61231B0237F46A942fB6d16F56eA66394C9), deployed from the owner's wallet with the app's `/deploy` page, tx [`0xbdd5fbe5…690ac7`](https://explorer.arc.io/tx/0xbdd5fbe554566ff449447e814a92e40488d4210fbd12948af734c2ffc2690ac7) |
| Upload | Sui Mainnet | Tx [`AbEhdxrG…yLyy1Q`](https://suiscan.xyz/mainnet/tx/AbEhdxrGJ63UWdd1Qb1N6YWKXVW7uYp1aT47f1yLyy1Q), signed by the seller's ARCIVE key |
| Morse entry | Sui Mainnet | [`0x99099f6d…befca521`](https://suiscan.xyz/mainnet/object/0x99099f6d808338c2692e35a40161c6f7833a27e2a0093aa6e1ce86f9befca521) |
| File | Walrus Mainnet | Blob [`N_mJirZkCxmozyTO47cH51Duf3aW1fv6vmGdL0ibIng`](https://aggregator.walrus-mainnet.walrus.space/v1/blobs/N_mJirZkCxmozyTO47cH51Duf3aW1fv6vmGdL0ibIng): a 384,717-byte PNG, the artwork "Tidal Archive No. 01" |
| Listing #0 | Arc Mainnet | 0.1 USDC, public file. Tx [`0x8a2eec1f…a12a7a`](https://explorer.arc.io/tx/0x8a2eec1f4dc274a4d124452dd3e24bf586bd7c123fff2948cfb99f18b6a12a7a) |
| Purchase #0 | Arc Mainnet | Tx [`0xe3dacd70…d2db5d`](https://explorer.arc.io/tx/0xe3dacd7015aded8dbe90f5773b44fa345703ffbae67a67360bc4456d74d2db5d), block 36025256: 0.1 USDC from the buyer, settled to the seller in the same transaction |

How the pieces tie together: the listing stores `keccak256(blobId)` as its content digest and a hash
of the Morse entry as its commitment. ARCIVE finds the Morse file on Sui from that commitment and
checks that its Walrus blob hashes to the listing's digest before anyone pays. The app's public receipt
page re-ran every check against Arc, Sui and Walrus Mainnet, and each came back verified.

**Network status:**

| | Testnet | Mainnet |
|---|---|---|
| Public files: upload, list, sell, download | Yes | **Yes, live** |
| ARCIVE key and Wallet tab | Yes | Yes |
| Private (Seal-encrypted) files and paid private access | Yes, end to end (needs Walrus Testnet to be accepting uploads) | **Not yet: waiting on a Seal Mainnet API key** |

Arc and Sui always switch together. ARCIVE never pairs Arc Mainnet with Walrus Testnet.

### Private files and the Seal API key

**Why private files are off on Mainnet:** ARCIVE encrypts private files with Seal. Seal's key servers
hold the decryption keys and release them only to authorised wallets. On Testnet those key servers are
open to anyone. On Mainnet they need an **API key**, and ARCIVE does not have one yet. The Mainnet
setup that Morse ships with lists no Seal key servers, so without a key there is nothing to encrypt
against.

So that nobody loses access to a file, ARCIVE does not upload a private file it could not decrypt
later. On Mainnet:
- The private upload option shows "coming soon".
- Public files work fully: upload, list, sell and download.

**What works today on Testnet:** the full private flow runs end to end on Testnet:
1. Seal encrypts the file in the browser, and Walrus stores only the ciphertext.
2. The creator lists the file on Arc, and the buyer pays in USDC.
3. The seller authorises the buyer's Sui address on Morse, and Seal releases the key to that wallet
   only. A wallet that was never authorised is refused.

This needs Walrus Testnet to accept uploads. Walrus Testnet stopped accepting new uploads from about
21:30 UTC on 11 December 2026. While it is down, private (and public) uploads on Testnet fail, but
existing files can still be read. Switch to Testnet in the app (the network chip in the top bar) to
try it when Walrus Testnet is up.

**What happens when we get the key:** the app already has the place for it:
1. The key goes in `SEAL_MAINNET_API_KEY`, a server-only variable that never reaches the browser.
2. A small server-side proxy sends Seal requests with the key attached.
3. We run the private flow end to end on Mainnet, then switch private files on.

No change to the marketplace contract or the Morse integration is needed. Private files go live on
Mainnet as soon as we have the key.

## Features

### Storage
- **Upload to Walrus through Morse.** Every upload is read back from Walrus and checked before it
  counts as done.
- **Private files (Testnet):** Seal encrypts the file in your browser before anything leaves the
  machine. Walrus only ever stores ciphertext.
- **Public files:** stored as-is, and labelled honestly. Anyone with the blob ID can read a public file.
- **Share, revoke, restore and trash**, with the recipient list kept on Sui by Morse.
- **Recovery:** your files are rebuilt from the chain on a new device. No ARCIVE server keeps the list.

### The ARCIVE key: no Sui wallet needed
- Sign one message with your Arc wallet, and ARCIVE derives your own Sui key from that signature. It
  is a normal Ed25519 Sui account.
- It appears as "ARCIVE Key" in the list of Sui wallets, so the whole app works with only an Arc
  wallet.
- The same Arc wallet always gives the same key, on any device. No seed phrase is stored anywhere.
- **Wallet tab:** see SUI and WAL balances, receive, send SUI or WAL, and view recent activity.
- **Export** the private key, behind a clear warning, to import it into any Sui wallet.
- **Unlink** it at once if you think it is exposed.
- **Replace** it. ARCIVE derives key #2, then:
  - moves your files' ownership, Walrus objects, WAL and SUI to it
  - re-authorises your encrypted files
  - re-links your profile

  You can do this up to 32 times.

### Access marketplace on Arc
- **List a file** for a USDC price on the `ArciveMarketplace` contract.
- **Buy** with one Arc transaction. The contract checks the exact price and refuses self-purchase,
  then sends the USDC to the seller in the same transaction.
- **Public files:** the buyer downloads at once, checked against the listing's on-chain digest.
- **Private files:** paying unlocks nothing on its own. The buyer signs an access claim with both
  wallets; the seller's app verifies the Arc purchase and authorises the buyer's Sui address on Morse.
  Only then does Seal release the key, and only to that wallet.
- **My purchases** and **My sales**, with every sale read back from the contract.

### Verification
- **Verification Centre:** for any file or purchase, it re-runs each check live and shows its source:
  - Arc: the transaction, the marketplace event, the contract record, buyer, seller and settlement
  - Sui: the Morse entry and who it authorises
  - Walrus: the blob and its storage window
  - Your browser: a decrypt test of your own files
- **Shareable receipts:** a link anyone can open. The page re-verifies everything from the chain and
  does not trust what the link claims. Wallet addresses are left out unless you choose to include them.
- **Activity timeline:** your marketplace events from Arc alongside your own storage history.

### Network and onboarding
- **Switch Testnet and Mainnet in the app.** Wallets, storage clients and caches reset on each switch.
- **Deploy your own marketplace** from `/deploy`, signed in your own wallet. It deploys the same
  compiled contract the Foundry suite tests.
- **Onboarding** connects the Arc wallet, sets up your profile and links Sui. The Sui wallet signs a
  message naming your Arc account, and ARCIVE verifies that signature before linking.

## How it works

```mermaid
flowchart LR
    subgraph Arc
      W[Arc wallet] -->|USDC purchase| MKT[ArciveMarketplace]
      MKT -->|settles USDC| SELLER[Seller]
    end
    subgraph Sui
      K[Sui wallet or ARCIVE key] -->|register file| MORSE[Morse registry]
      MORSE -->|recipient policy| SEAL[Seal key servers]
    end
    W -. one signature derives .-> K
    K -->|store blob| WAL[(Walrus)]
    MKT -->|listing commits to blob and Morse entry| MORSE
    VC[Verification Centre and receipts] --> MKT
    VC --> MORSE
    VC --> WAL
```

### Selling a public file (live on Mainnet)
1. The creator uploads. Morse registers the file on Sui and Walrus stores the bytes.
2. The creator lists it on Arc. The listing stores two hashes: one of the Walrus blob ID and one of
   the Morse entry.
3. A buyer opens the listing. ARCIVE finds the Morse file on Sui from the commitment and checks that
   its blob matches the listing.
4. The buyer pays. `ArciveMarketplace` sends the USDC to the seller in the same transaction.
5. The buyer downloads from Walrus, and ARCIVE checks the bytes against the blob ID.

### Selling a private file (Testnet)
1. Seal encrypts the file in the creator's browser, and Walrus stores the ciphertext.
2. The creator lists it on Arc, and the buyer pays.
3. The buyer signs an access claim with their Arc wallet and their Sui wallet.
4. The seller's app checks the purchase on Arc and the listing's commitment, then adds the buyer's Sui
   address to the file on Morse.
5. The buyer fetches the ciphertext, Seal releases the key to their wallet, and the file decrypts
   locally. A wallet that was never authorised is refused.

Payment on Arc and authorisation on Sui are deliberately separate. A purchase never silently unlocks
a file, and the UI says so.

## How we built it

ARCIVE started as **DecenDrive**, a Walrus file drive built in June 2026. It was rebuilt from that base
into ARCIVE in a sprint for this challenge, one phase at a time, each phase landing as its own commit:

| Phase | What shipped |
|---|---|
| Foundation | Removed third-party services; one network config as the single source of truth; audit docs |
| 02 Brand and design | The ARCIVE identity, design system, landing page and dashboard |
| 03 Identity | Arc-first onboarding, a linked Sui identity proven by signature, user profiles |
| 04 Storage engine | Morse and Walrus uploads with Seal encryption, read-back verification and recovery from chain |
| 05–07 Payments | `ArciveMarketplace` in Solidity on Arc, dual-signed access claims, the Verification Centre |
| 08 Quality gate | Internal security review, fixes, a QA report and a responsive and accessibility sweep |
| 09 Release | Vercel deployment, README, submission docs |
| Mainnet push | Network switching in the app; contract deploy from `/deploy`; the Arc Mainnet marketplace turned on |
| ARCIVE key | Sui storage with only an Arc wallet; then a Wallet tab to send, receive, export, unlink and replace |
| Public sales | Instant download for public listings, sales read from Arc, and a real Mainnet sale end to end |

Decisions that shaped it:
- **Nothing in between.** No ARCIVE server stores files, keys, payments or listings. The browser talks
  to Arc, Sui, Walrus and Seal directly. The only server routes are a Walrus read proxy and small
  network and capability helpers.
- **Honest labels.** Public files say they are public. Until we have a Seal Mainnet API key, Mainnet shows
  private storage as "coming soon" instead of pretending it works. Verification shows each check separately, not one green tick.
- **No hard-coded guesses.** Package IDs, endpoints and storage prices come from authoritative
  configuration or the chain, per network.
- **Recoverable by design.** Files, purchases, sales and the current ARCIVE key are all rediscovered
  from on-chain data on a new device.

**Stack:**
- Frontend: Next.js 16, React 19, Tailwind.
- Arc: wagmi and viem.
- Sui: `@mysten/sui`, `@mysten/dapp-kit`, `@mysten/walrus`, `@mysten/seal`, and `@arcadiasystems/morse-sdk`.
- Contract: Solidity with OpenZeppelin (`ReentrancyGuard`, `Ownable2Step`, `Pausable`), tested with Foundry.

## Testing and quality

| Suite | Result |
|---|---|
| Unit tests (vitest) | **143 passing** across 18 files: access claims, purchase verification, ARCIVE key derivation, receipt scrubbing, activity, listing-file lookup and more |
| Contract tests (Foundry) | **45 passing**: 30 unit, 13 adversarial and fuzz, 2 invariant |
| Live Testnet integration | `tests/integration/*` runs Sui, Walrus and Seal end to end with funded Testnet wallets |
| UI sweep | 156 production page renders across 6 widths and 2 themes (`docs/FINAL-QA-REPORT.md`) |
| Mainnet | A real upload, listing, purchase and download, re-verified on the public receipt page |

The contract's protocol fee is capped at 5% (500 bps) in code, and it is set to 0 on the Mainnet
marketplace. Purchases are non-reentrant and need the exact price. The owner can pause new listings and
purchases, but cannot move anyone's funds.

## Run it yourself

Requirements: Node.js 20.9 or newer. Foundry (`forge`) for the contract tests.

```bash
git clone https://github.com/Somtiee/Arcive.git
cd Arcive
npm install
cp .env.example .env.local      # set NEXT_PUBLIC_ARCIVE_NETWORK=testnet for every flow
npm run dev                     # http://localhost:3000
```

```bash
npm run typecheck    # tsc --noEmit
npm run lint         # eslint
npm test             # vitest run tests/unit
npm run verify:network          # read-only checks against the configured network
npx tsx scripts/verify-arc-purchase.ts <tx hash>   # check a real Arc purchase
cd contracts-evm && forge test  # contract suite
```

### Environment

See `.env.example` for the full annotated list. The important ones:

| Variable | Scope | Purpose |
|---|---|---|
| `NEXT_PUBLIC_ARCIVE_NETWORK` | public | Default network, `testnet` or `mainnet`. Users can switch in the app |
| `NEXT_PUBLIC_ARCIVE_MARKETPLACE_TESTNET` | public | Arc Testnet marketplace (default `0x6E4dB190Dc257FeF579C7a943224B3a6B8f85e39`) |
| `NEXT_PUBLIC_ARCIVE_MARKETPLACE_MAINNET` | public | Arc Mainnet marketplace (default `0xd62AC61231B0237F46A942fB6d16F56eA66394C9`) |
| `SEAL_MAINNET_API_KEY` | **server only** | Mainnet Seal credential, if you have one. Never prefix with `NEXT_PUBLIC_` |
| `SUI_DEPLOYER_PRIVATE_KEY` | **local only** | Sui deploy scripts. Never set it as a build-time variable |

The user's network choice lives in the `arcive-network` cookie and applies with a reload, so nothing
carries over from one network to the other.

### Deploy on Vercel

`vercel.json` is included, with security headers. Import the repo, set the variables above and build.

## Security and known limits

ARCIVE has had two internal reviews (`docs/SECURITY-FINDINGS.md`, `docs/FINAL-QA-REPORT.md`) and **no
external audit**. Use small amounts. What matters most:

- **Private files are off on Mainnet because ARCIVE has no Seal Mainnet API key yet.** They work end
  to end on Testnet whenever Walrus Testnet is accepting uploads. They will be switched on for Mainnet
  once we have a key and the private flow passes a Mainnet end-to-end test. See
  [Private files and the Seal API key](#private-files-and-the-seal-api-key).
- **The ARCIVE key is a hot wallet.** It exists in the browser tab while you use it. Anyone who gets
  your "ARCIVE key" signature controls the key, which is why the app warns before export and offers
  unlink and replace.
- **Listing titles live in the seller's browser.** Buyers see `Listing #N` with the file type and size
  read from Sui, not the seller's title. A shared listing index is planned.
- **The contract does not refund.** For private files, the seller still has to authorise the buyer
  after payment, and the UI says this before anyone pays.
- **Public RPCs are rate-limited.** The app retries with backoff; heavy use needs a dedicated provider.
- **Walrus Testnet can stall or wipe data.** It stopped accepting new blobs from about 21:30 UTC on
  11 December 2026; reads kept working.

Full detail: `docs/SECURITY-FINDINGS.md`, `docs/CONTRACT-SECURITY.md`, `docs/MAINNET-READINESS.md`.

## Documentation

| Doc | What it covers |
|---|---|
| `docs/ARCHITECTURE.md` | The full architecture |
| `docs/ARC-PAYMENTS.md` | Payment flow and the contract |
| `docs/ACCESS-MARKETPLACE.md` | Listings and dual-signed access claims |
| `docs/VERIFICATION-CENTRE.md` | What each check proves, and what it does not |
| `docs/CONTRACT-SECURITY.md` | Contract review and pause semantics |
| `docs/SECURITY-FINDINGS.md` | Findings table |
| `docs/FINAL-QA-REPORT.md` | Release review |
| `docs/MAINNET-READINESS.md` | What private files on Mainnet still need |
| `docs/DEMO-VIDEO-REPORT.md` | How the demo video was made, and where every on-chain record in it comes from |
| `docs/HACKATHON-SUBMISSION.md` | Submission details |

## License

All rights reserved by the author while the hackathon is judged. A permissive license will follow.

---

Built by [Somtiee](https://github.com/Somtiee) for the Arc + Walrus Challenge.
