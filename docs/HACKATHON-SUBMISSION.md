# ARCIVE — ARC × WALRUS hackathon submission

This file collects everything the official submission form asks for. Values that need your
input are called out with **`[YOU]`**. Do not substitute invented values.

Submission form: <https://docs.google.com/forms/d/e/1FAIpQLSeaaQ_brcgjl5z5l8mYRnrxJHPayEdNOtDE0P7l6MfS1sBbKA/viewform>

## 1. Project

- **Project name:** ARCIVE
- **Tagline:** Private storage. Programmable access. Verifiable payments.
- **Public repository:** <https://github.com/Somtiee/Arcive>
- **Live application:** <https://arcivev1.vercel.app/>
- **Primary network:** Arc Testnet + Sui / Walrus / Seal Testnet

## 2. Team and contact

- **Builder:** **`[YOU]`** your name as you want it to appear
- **Contact email:** **`[YOU]`** the email the organisers should use
- **Arc wallet address (hackathon-registered):** **`[YOU]`** 0x…
- **Sui wallet address:** **`[YOU]`** 0x… (the one linked to your Arc account during onboarding)

Do not paste a real private key here. Addresses are public; keys are not.

## 3. Project description

ARCIVE is a wallet-native drive that splits identity, storage, encryption and payment
across the chains that already do each one well.

A user signs in with their Arc wallet and links a Sui wallet. They upload a file through
Morse, which encrypts it with Seal and writes the ciphertext to Walrus. They list the file
for sale on Arc with a USDC price. A buyer pays on Arc with a single USDC transaction (Arc
charges gas in USDC natively, so there is no swap). The `Purchased` event lets the seller
verify the payment on chain. The buyer then signs a dual access claim — one signature from
their Sui wallet, one from their Arc wallet — and the seller authorises the buyer's Sui
address directly in the ARCIVE Move package. The buyer downloads the ciphertext from
Walrus, asks Seal to release the decryption key, and decrypts locally. The plaintext never
touches a server.

Arc, Sui/Walrus and Seal each do what they are designed to do, with no bridge. Settlement
and authorization are deliberately independent, so a payment that lands does not
automatically grant access, and nothing in the UI pretends it does. The Verification
Centre re-runs every check live against the real on-chain sources, so the "verified"
label is never cached.

Explicit non-claims:
- Mainnet private storage is disabled in code until a commercial Seal credential, a
  server-side key proxy and a passing Mainnet end-to-end test exist.
- There is no claim of atomic cross-chain settlement.
- Reviews are internal; there is no external audit.

## 4. Verified demo records

Phase 08 verified these against the live chains. Use these in the demo; do not invent
alternatives.

- **ArciveMarketplace (Arc Testnet):** `0x6E4dB190Dc257FeF579C7a943224B3a6B8f85e39`
  - Deploy tx: `0xb756e1d0ddba61a235d1abbe41ccb9516540581a6f68d289dd48e0805f7df361`
  - Smoke purchase tx: `0x1a9c81701ca5764a9b6ca59434d77634b5200167f7f5639f98e17b5f45fee81a`
    (listing #0, purchase #0, block 76804346)
  - Smoke buyer: `0xD01FDF30782457E18877E01b0B06DF4F80C3f7aC`
  - Seller / owner: `0xAdF0e91930C6dd4B3CB1B67701FC0e1961D24614`
- **ArciveMarketplace (Arc Mainnet, chain 5042):** `0xd62AC61231B0237F46A942fB6d16F56eA66394C9`
  - Listing #0: 0.1 USDC, public file. Purchase #0: Arc tx
    `0xe3dacd7015aded8dbe90f5773b44fa345703ffbae67a67360bc4456d74d2db5d` (block 36025256),
    0.1 USDC settled to the seller.
- **Walrus blob id (Mainnet):** `N_mJirZkCxmozyTO47cH51Duf3aW1fv6vmGdL0ibIng`
- **Morse entry id (Sui Mainnet):** `0x99099f6d808338c2692e35a40161c6f7833a27e2a0093aa6e1ce86f9befca521`,
  uploaded in Sui tx `AbEhdxrGJ63UWdd1Qb1N6YWKXVW7uYp1aT47f1yLyy1Q`

The Morse and Walrus ids change per upload, by design. The submission form wants a real,
current one — do the demo upload first, then paste the ids it shows in the file details.

## 5. Two-minute demo video script

Target length: 2:00. Adjust to the actual pace of the running app.

**0:00 – 0:12 — Problem and pitch.** Open on the ARCIVE landing page.
> "Cloud drives make the provider the account. ARCIVE is a drive where your wallet is the
> account. Private storage on Walrus. Programmable access on Sui. Payments on Arc."

**0:12 – 0:28 — Connect both wallets.** On the Onboarding page.
> "I connect my Arc wallet. I link my Sui wallet. Arc handles payment in USDC. Sui owns
> the storage and the access policy."

**0:28 – 0:48 — Upload a private file.** On My files, upload a small file (10–200 KB works
best for a clean recording).
> "Morse encrypts it with Seal. Walrus stores the ciphertext. Nothing ever leaves this
> browser unencrypted."
Pause on the file details panel so the Morse entry id and Walrus blob id are visible.

**0:48 – 1:03 — Show the real ids.** Hover the Morse entry id and the Walrus blob id. Open
the Walrus explorer in a second tab if there's time, and resolve the blob.
> "That's the real Walrus blob. The ciphertext is on the network, not on our server."

**1:03 – 1:20 — Create a paid listing.** Create listing, set a USDC price, public title.
Switch to a second browser profile with a buyer wallet funded with Testnet USDC.
> "The buyer sees my public title, not my private filename. They pay USDC on Arc — one
> transaction, native USDC gas, no swap."
Confirm the purchase transaction.

**1:20 – 1:36 — Verify and authorise.** Show the `Purchased` event in the transaction.
Back in the seller's window, open the claim link, authorise the buyer's Sui address.
> "The seller verifies the payment on Arc. The buyer signed a dual claim with Sui and Arc.
> The seller authorises the buyer's Sui address — on Sui, not on a server."

**1:36 – 1:48 — Download and decrypt.** In the buyer's window, open Shared with me,
download, decrypt.
> "Buyer downloads the ciphertext from Walrus and decrypts in the browser. Still no server
> in the middle."

**1:48 – 2:00 — Verification Centre and close.** Open the Verification Centre for the
file, click the decrypt test, show the green checks.
> "Every step is re-checked live against the real chains. That's ARCIVE."
Cut to the ARCIVE logo and tagline.

## 6. Demo checklist (do this before you record)

- [ ] Two separate browser profiles (A: seller, B: buyer).
- [ ] A's Arc wallet funded with Testnet USDC (<https://faucet.circle.com>). Linked Sui wallet.
- [ ] B's Arc wallet funded with Testnet USDC. Its own linked Sui wallet.
- [ ] A small plaintext file ready to upload (the recording won't hang on upload).
- [ ] The live Vercel URL loads with `NEXT_PUBLIC_ARCIVE_NETWORK=testnet`.
- [ ] One rehearsal end-to-end with no ad-libs to prove nothing regressed since deploy.
- [ ] Note the Morse entry id and the Walrus blob id from the rehearsal and keep them
      ready for the submission form (or do a fresh one on camera and note those).

## 7. Submission form checklist

Before clicking submit:

- [ ] Project name: ARCIVE
- [ ] Repository URL: <https://github.com/Somtiee/Arcive>
- [x] Live app URL: <https://arcivev1.vercel.app/>
- [ ] Demo video URL (YouTube/Vimeo/Loom): **`[YOU]`** upload the 1:46 cut (see `docs/DEMO-VIDEO-REPORT.md`)
- [ ] Project description: paste section 3 (keep within the character limit)
- [ ] Arc wallet address: **`[YOU]`**
- [x] Walrus blob id: `N_mJirZkCxmozyTO47cH51Duf3aW1fv6vmGdL0ibIng` (Mainnet)
- [ ] Contact email: **`[YOU]`**

Do not submit until the demo URL is live and plays and the live Vercel URL loads for you
in a private window.

## 8. One-paragraph description (for use anywhere with a tight limit)

> ARCIVE is a wallet-native drive that splits identity, storage, encryption and payment
> across the chains that do each best. Files are encrypted with Seal and stored on Walrus;
> access is a recipient-set policy on Sui; payments are a single USDC transaction on Arc.
> Settlement and authorization are deliberately independent and both auditable on chain.
> The Verification Centre re-runs every check live against the real chains, so nothing
> that looks verified is cached.
