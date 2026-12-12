# ARCIVE final QA report (Phase 08)

Date: 2026-12-11. Branch `arcive/foundation`, on top of commit `37c0578`.

This is an internal release review by the development agent. It is **not** an external or formal security
audit, and it does not claim that ARCIVE is free of vulnerabilities. Severities use Critical, High, Medium,
Low and Informational. "Fixed" means changed in code and covered by a test or a live check named here.

## 1. Critical findings

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| P8-1 | Critical | **Forged or mismatched purchases could unlock paid files.** When a seller imported a buyer's access claim, the app accepted the first `PurchaseCompleted` log in the transaction from **any** contract. It did not check that the transaction succeeded, did not read the marketplace's own purchase record, and did not compare the claim's listing with the paid listing. A buyer could pay for a cheap listing (or deploy a contract that emits a fake event) and get the seller to authorize an expensive file. | **Fixed.** `verifyPurchaseOnChain` (`lib/arc/marketplace.ts`) is now the only way a purchase is accepted: successful receipt, transaction sent to the configured marketplace, exactly one `PurchaseCompleted` emitted **by the marketplace**, and agreement with `getPurchase()`. The claim's listing id must match. Covered by `tests/unit/purchase-verification.test.ts`, `tests/unit/access-claim.test.ts`, the Foundry test `test_FakeEmitter_DoesNotCreateRealPurchase`, and a live check against Arc Testnet (section 4). |

No unresolved Critical findings.

## 2. Fixed in Phase 08

| ID | Severity | Finding and fix |
| --- | --- | --- |
| P8-1 | Critical | See section 1. |
| P8-2 | High | Access claims had only a Sui signature, so anyone could name a real buyer's public Arc address and receive that buyer's access. Claims (v2) are now signed by the paying Arc wallet (EIP-191, verified with `verifyMessage`, which also handles smart-contract wallets) **and** the receiving Sui wallet. v1 claims are refused. |
| P8-3 | High | `/activity` stamped every Arc event with the current time (`Date.now()`). Times now come from Arc block headers; if a header can't be read, the row says "time unknown · block N". |
| P8-4 | Medium | The purchase state machine accepted any transition, and re-importing a claim reset "access granted". Now a transition table applies; records never move backwards. |
| P8-5 | Medium | The seller UI set "access granted" without checking Sui, and could add the same buyer twice. Membership is now read back from the Morse file first; existing members are not added again. |
| P8-6 | Medium | Wallet readiness was enforced only by disabled buttons. The storage engine now refuses to sign any Sui transaction or Seal session message unless readiness passes (service layer, not only UI). |
| P8-7 | Medium | Listing update/deactivate reported success for reverted transactions. Receipt status is now checked. |
| P8-8 | Medium | Shared receipts always published wallet addresses (the privacy setting was a no-op), and decoding only blocked a few top-level fields. Now: addresses and title off by default; strict whitelist decoding at every depth with pattern checks and a size cap; the receipt page re-verifies live and labels the sender's snapshot as unverified. |
| P8-9 | Medium | The Walrus expiry check was labelled as read from Sui but used the local index. It now reads the Blob object from Sui and the live epoch. |
| P8-10 | Medium | Buyer records kept `arcTxHash: null` (stale React state) and the seller stored the price as "0". Both now come from the verified on-chain purchase. |
| P8-11 | Medium | `/activity` and the dashboard's Purchases and Sales views crashed (React error #185, infinite update loop) because a store hook returned a new array on every read. Found in the browser pass. Snapshots are now cached; a regression test covers it. |
| P8-12 | Medium | Next.js 16.2.6 had published critical and high advisories (proxy bypass, App Router DoS, plus vulnerable `postcss` and `sharp`). Upgraded to 16.5.1 within major 16, with a matching `eslint-config-next`. |
| P8-13 | Low | Access-claim links put the claim in the query string, so server logs would record the buyer's Arc↔Sui link. It now travels in the URL fragment and is removed from the address bar after reading. |
| P8-14 | Low | `/api/blob` relayed responses of any size. Now capped (100 MiB upload limit + 8 MiB overhead), with a streaming check; larger responses return 413. |
| P8-15 | Low | The listing title defaulted to the private file name. It now starts empty and says it is public. |
| P8-16 | Low | Accessibility: onboarding overflowed horizontally at 375px, and so did the Settings network cards (a long Sui URL widened the grid). Four controls were under 24px tall, including the network view's "Check again" button. Light-theme success/warning text had 2.6–4.1:1 contrast and dark-theme primary-coloured text 3.65:1. All fixed (section 9). The receipt error page now has a heading, and a base `:focus-visible` outline covers controls that had none. |
| P8-17 | Informational | A tautological "verified" check (`arc.network`) was removed, along with dead components (`CreateListingForm`, `PurchaseFlow`) and two unused dependencies (`date-fns`, `@radix-ui/react-popover`). |
| P8-18 | Informational | The Verification Centre gained a real **decrypt test** that uses the viewer's Seal session, checks the plaintext digest and discards the plaintext. |

## 3. Unresolved findings

| ID | Severity | Finding | Why open / plan |
| --- | --- | --- | --- |
| U-1 | Medium (functional) | Listing titles and descriptions exist only in the seller's browser. Buyers on any other device see `Listing #N` with the on-chain price. Purchase, authorization and access discovery still work across devices (they use the on-chain `morseEntry` commitment). | Needs a shared metadata channel (e.g. seller-Arc-signed metadata, verified against the on-chain seller and commitment). For the demo, the seller should tell buyers which listing number to buy. |
| U-2 | Medium (process) | The live Sui/Seal/Walrus integration suite (`npm run test:testnet`, 13 tests) was **not re-run in Phase 08**. Its funded wallet file from Phase 04 no longer exists, and creating and funding new wallets needs your approval. The storage code paths it covers did not change in Phase 08, except the new readiness gate in the browser engine, which the suite does not use. | Run it before the demo (section 12). |
| U-3 | Medium (process) | The browser-wallet steps of the end-to-end scenario (section 4) need real wallet extensions and were not automated. | Manual run before the demo (section 12). |
| U-4 | Low | Three moderate `npm audit` advisories in `css-what`, reached via `@mysten/dapp-kit` → `@vanilla-extract/css`. No fixed version exists. The affected code processes selectors the library ships, not user input. | Track upstream. |
| U-5 | Low | Contract CS-1 and CS-2: the owner can pause, change the fee (≤5%) and redirect fees; a fee recipient that rejects payments blocks purchases. | Mainnet: multisig owner, timelocked fee changes. No redeploy needed for Testnet. |
| U-6 | Informational | Contract CS-3: `_page` overflows for `offset + limit > 2^256`. View-only. | Fix in the next deployment; migration plan in `CONTRACT-SECURITY.md`. |
| U-7 | Low | Revocation cannot recall keys a recipient already received or plaintext they saved. | Inherent to Seal; stated in the UI and docs. |
| U-8 | Low | Large uploads are held fully in memory (Seal encrypts whole buffers); the limit is 100 MiB. | Acceptable for the demo; streaming encryption is future work. |

## 4. Test results

| Gate | Result |
| --- | --- |
| `npx tsc --noEmit` (typecheck) | Pass, 0 errors |
| `npm run lint` | Pass, 0 errors, 0 warnings. No `eslint-disable` directives added |
| `npm test` (vitest) | **128 passed**, 14 files |
| `npm run build` (Next 16.5.1, Turbopack) | Pass. Client bundle scanned: no secrets (only the `redactSecrets` pattern itself) |
| `forge build` / `forge test` | Pass, **45 passed** (section 5) |
| Live Arc Testnet verifier check (`npx tsx scripts/verify-arc-purchase.ts`) | **Pass** (below) |
| `npm run test:testnet` (live Sui/Seal/Walrus) | **Not run in Phase 08** (U-2). Last passed in Phase 04 |
| `npm audit --omit=dev` | 0 critical, 0 high, 3 moderate (U-4) |

New or rewritten tests use real cryptography and real ABI encoding rather than mocked success:
- `access-claim.test.ts`: real Ed25519 (Sui) and secp256k1 (Arc) keys. Attack cases: attacker's Sui key
  with the victim's Arc address → `arc_signature`; replaying the buyer's Arc signature with a different Sui
  recipient → `arc_signature`; cheap purchase naming an expensive listing → `listing_mismatch`; tampering,
  expiry, future dates, other networks, chains, marketplaces and purchases.
- `purchase-verification.test.ts`: ABI-encoded logs through the real decoder; the fake client only stands in
  for RPC transport. Reverted, wrong contract, foreign emitter, duplicate events, missing record, storage
  mismatch.
- `activity.test.ts`, `verification.test.ts`, `purchase-store.test.ts` (sections 7 and 9).

**Live Arc Testnet check** (read-only; RPC `rpc.testnet.arc.io`, chain id 5042002):

```
PASS  0x1a9c81701ca5764a9b6ca59434d77634b5200167f7f5639f98e17b5f45fee81a
      purchase #0 listing #0 block 76804346
      buyer 0xD01FDF30782457E18877E01b0B06DF4F80C3f7aC seller 0xAdF0e91930C6dd4B3CB1B67701FC0e1961D24614
      price 1000000000000000000 wei fee 0 wei
PASS  deployment tx (not a purchase): rejected (wrong_contract)
PASS  real purchase checked against another contract address: rejected (wrong_contract)
PASS  nonexistent tx hash: rejected (no receipt on chain)
```

The first attempt returned HTTP 429 from the public RPC. The script now retries, and it reports transport
errors as INCONCLUSIVE rather than as a passing rejection.

### End-to-end scenario status

| # | Step | Evidence |
| --- | --- | --- |
| 1 | User A connects Arc Testnet wallet | Manual (browser wallet). Network checks are unit-tested |
| 2 | User A links Sui Testnet wallet | Manual. Nonce-signed link; unit-tested readiness |
| 3 | Private upload through Morse | Live in Phase 04 (keypair signer); browser-wallet path manual |
| 4 | Encrypted with Seal | Live in Phase 04 (ciphertext ≠ plaintext, Seal id checked) |
| 5 | Walrus stores ciphertext | Live in Phase 04 (read-back verification) |
| 6 | Real Morse entry id returned | Live in Phase 04 (e.g. `0xfe27f959…94d9`) |
| 7 | Real Walrus blob id returned | Live in Phase 04 (e.g. `NhI0KhSu…UCs`) |
| 8 | User A creates paid listing | Live on Arc Testnet in Phase 05 (listing #0); browser flow manual |
| 9 | User B connects own wallets | Manual |
| 10 | User B buys with test USDC | Live on Arc Testnet in Phase 05 (tx `0x1a9c8170…e81a`) |
| 11 | App verifies the Arc receipt | **Live in Phase 08** (above) + unit tests |
| 12 | User A authorizes User B | Live in Phase 04 (`addRecipient`); claim → authorize UI path manual |
| 13 | Authorization tx succeeds | Live in Phase 04; Phase 08 reads membership back before "granted" |
| 14 | User B downloads | Live in Phase 04 (recipient retrieval) |
| 15 | User B decrypts | Live in Phase 04 (recipient decrypt) |
| 16 | Unauthorized wallet rejected | Live in Phase 04 (outsider denied by Seal) |
| 17 | Verification Centre shows real records | Live checks in Phase 08 code; manual pass with real records still to do |

Not all 17 steps have run as one continuous flow with two browser wallets. That run is the main remaining
demo-readiness action (section 12).

## 5. Contract results

`ArciveMarketplace.sol` (Solidity 0.8.26, OpenZeppelin 5.7.0), deployed on Arc Testnet at
`0x6E4dB190Dc257FeF579C7a943224B3a6B8f85e39`. Not deployed to Mainnet. Not redeployed in Phase 08.

- `forge test`: **45 passed, 0 failed**: 30 unit, 13 adversarial/fuzz (new
  `ArciveMarketplace.adversarial.t.sol`), 2 invariant.
- Covered: reentrancy through seller and fee recipient, rejecting payees, forged events from another
  contract, access control on every owner and seller function, two-step ownership, pause semantics, fee
  conservation (fuzz), wrong payment values (fuzz), non-seller updates (fuzz), no residual balance
  (invariant).
- Findings CS-1 to CS-6 (Low/Informational) are in `CONTRACT-SECURITY.md`. None needs a redeploy for the
  Testnet demo.

## 6. Storage security (Morse / Walrus)

Reviewed `lib/storage/*` and `app/api/blob`. No new storage vulnerabilities found.
- Private uploads require Seal and are refused on Mainnet in the adapter (`privateStorageSupported`), not
  only in the UI. There is no silent fallback to a public upload, and a direct Walrus write is never
  labelled as a Morse upload.
- Every upload is read back and checked (blob id + stored digest). Retrieval fails closed on any digest,
  size or blob-id mismatch.
- On-chain names are opaque and content types generic; real names stay in the owner's browser.
- Stored digest (of the ciphertext for Seal files) and content digest (of the plaintext) are kept separate
  and labelled separately in the UI and receipts. The plaintext digest is never published.
- Blob proxy: blob-id pattern, fixed aggregator list (no SSRF), now size-capped (P8-14), `no-store`
  upstream. The proxy is not trusted for integrity.
- Decrypted plaintext is never written to browser storage. Previews use object URLs that are revoked.

## 7. Seal

- Session keys are held in memory only, keyed by network and address, with a 30-minute TTL, and are cleared
  when the Sui account changes. Nothing key-related is in localStorage.
- `sealIdFromCiphertext` checks the package and the per-file prefix before decrypting.
- Phase 08 added the decrypt test, which is the only check that may mark Seal as working for a file.
- The receipt page never claims Seal will release a key, because it can't test that for a third party.
- Mainnet Seal stays disabled (commercial credential and key-server proxy needed; see `MAINNET-READINESS.md`).
- Revocation is forward-only (U-7).

## 8. Cross-chain (Arc payment → Sui access)

- **An Arc payment never grants Sui access by itself.** Access is granted only by the seller's
  `addRecipient`, and "access granted" is reported only after the buyer is read back from the file's
  on-chain member list.
- No client-supplied success flag is trusted: every purchase goes through `verifyPurchaseOnChain`.
- Claims need both wallets' signatures (P8-2). The seller authorizes only the file whose id hashes to the
  listing's on-chain `morseEntry`; the buyer's access check finds the file the same way.
- A manually entered Sui address is never treated as owned: the Sui wallet must sign the claim, and profile
  links are nonce-signed.
- Settlement is non-custodial with no refund method. Payment confirmed ≠ access granted, and the UI says so
  at each step.
- The access claim's 24-hour expiry limits replay; repeat imports are idempotent (state machine).

## 9. Responsive design and accessibility

Pages tested in the built-in browser against the **production build**:
- 13 pages: Landing, Onboarding, Dashboard (My files), Marketplace, Purchases, Sales, Shared with me, Trash,
  Network, Settings, Activity, Verification and Receipt.
- Widths 375, 390, 430, 768, 1024 and 1440 px, in light and dark themes: 156 page renders in the final pass.

A scripted audit checked each page for:
- horizontal overflow of the document and of individual elements;
- controls without an accessible name;
- tap targets under 24 px;
- WCAG AA text contrast;
- images without alt text;
- crashes.

Results:

| Check | First pass | Final pass (156 renders) | After the last fixes |
|---|---|---|---|
| Crashes | none | none | — |
| Horizontal overflow | Onboarding at 375 px (decorative blur) | Settings network cards at 375 px, both themes (a long Sui URL widened the grid by 1 px) | Fixed (`grid-cols-1`, `min-w-0`); re-checked at 375 px in both themes: 0 |
| Controls without a name | none | none | — |
| Tap targets under 24 px | "Skip for now", the breadcrumb home link, the mobile logo link, network "Check again" | none | — |
| Text contrast below AA | Light theme: success and warning text 2.6–4.1:1. Dark theme: primary-coloured text 3.65:1 | Landing "Recipient added" pill in dark theme, 2.43:1. This was a regression from the dark-theme primary-text fix | Fixed with a fixed indigo on the white pill; re-checked in both themes: 0 |
| One `h1` per page | Receipt error state had none | Every page has one `h1` | — |

The landing page reported two `h1`s in some light-theme renders. A direct count on the same build found one,
and the source has one, so this is a measurement artifact.

Keyboard focus: programmatic focus does not trigger `:focus-visible`, and real key presses could not be sent
while the browser pane was hidden. Rather than rely on per-component focus styles, a base-layer rule now gives
every link, button, summary, select, checkbox and focusable element a 2 px ring outline on `:focus-visible`. I
confirmed the rule is in the built CSS. A manual Tab-through is still part of section 12.

Limits of this pass:
- The pages were tested without connected wallets. Wallet modals, the upload dialog, share dialog and
  purchase dialog render only with connected wallets and were not opened by the script. They need the
  manual pass in section 12.
- Contrast is computed over solid backgrounds; text over gradients is skipped.

## 10. Performance and reliability

- Arc log scans are bounded (50,000 blocks, 5,000-block pages, at most 10 pages). Block-header reads are
  capped at 40 per refresh, deduplicated, and run five at a time. React Query deduplicates and caches requests
  (30 s stale time on activity).
- `/activity` was found crashing in an infinite render loop (P8-11) and fixed; the Purchases and Sales views
  shared the bug.
- History paging in the UI resets when filters change and clamps to the last page.
- The live verifier retries with backoff on HTTP 429. The public Arc RPC rate-limits bursts; production needs
  an indexer or dedicated RPC.
- The blob proxy streams with a cap and cancels the body of bad responses.
- No sensitive file content is cached: decrypted bytes stay in component memory only.

## 11. Mainnet limitations

- **Private (Seal) storage and paid private listings are disabled on Mainnet**, enforced in the storage
  adapter and the marketplace capabilities.
- The Arc marketplace is not deployed to Mainnet. Deploying it requires your explicit approval, a funded
  deployer and, before real use, a multisig owner.
- Public Mainnet uploads use the same code as Testnet but have never been run on Mainnet with real funds.
- DecenDrive legacy Mainnet files remain exposed (keys were published on chain); they can only be re-uploaded.
- Discovery and activity rely on the public RPCs (rate limits).

## 12. Testnet demo readiness

**Ready, with conditions.** The code paths for the full flow exist, are tested at the unit level with real
cryptography, and the Arc half was re-verified live. Before the demo:

1. **Fund and run the live storage suite.** Create two throwaway Testnet wallets (owner, recipient,
   outsider: three keypairs), fund them with Testnet SUI and WAL, save them as JSON, then run:
   ```powershell
   $env:ARCIVE_TESTNET_WALLETS = "C:\path\to\testnet-wallets.json"; npm run test:testnet
   ```
   All 13 tests must pass. I did not create or fund wallets without your approval.
2. **Run the 17-step scenario by hand with two browsers** (e.g. two Chrome profiles), each with its own Arc
   wallet (test USDC from https://faucet.circle.com) and its own Sui Testnet wallet:
   1. A: onboarding → connect Arc → link Sui (sign the nonce).
   2. A: upload a private file. Note the Morse id and blob id shown in the file details.
   3. A: Create listing on that file with a **public title**, price e.g. 0.5 USDC.
   4. B: onboarding with B's wallets → Marketplace → buy listing #N.
   5. B: sign the access claim with Sui, then with Arc. Copy the link and send it to A.
   6. A: open the link → the claim auto-imports → **Authorize buyer**. Confirm the Sui transaction.
   7. B: My purchases → **Check access on Sui** → state becomes Access granted → Download in Shared with me.
   8. C (a third Sui wallet): open the same file → Seal must refuse.
   9. A and B: Verification Centre → select the purchase and file → all checks verified. Run the decrypt
      test → verified. Copy a receipt link and open it in a private window: the live checks must pass.
3. **Check the wallet dialogs at 375 px** during that run (connect modal, upload, share, purchase), and
   Tab through one page per layout (landing, dashboard, a dialog) to confirm the focus ring is visible.
4. Run `npx tsx scripts/verify-arc-purchase.ts <B's purchase tx>` to confirm the new purchase from the
   command line.

## 13. Release blockers

**For the Testnet demo:** no code blockers. Items 1 and 2 of section 12 are verification steps that must
pass. If either fails, treat it as a blocker.

**For Mainnet:**
1. Commercial Seal credential, server-side key-server proxy, and a funded Mainnet encrypt/decrypt test.
2. Approved Arc Mainnet deployment with a multisig owner (and the CS-3 fix).
3. A shared listing-metadata channel (U-1).
4. An indexer or dedicated RPC for discovery and activity.
5. An external security audit of the contract and the cross-chain authorization flow.

## Release assessment

ARCIVE is in a credible state for a **Testnet** hackathon demo. Phase 08 found and fixed one Critical and two
High issues in the payment-to-access path. The worst would have let a forged or cheaper purchase unlock a paid
file. It also fixed a crash in three views that was only visible in the browser, and moved Next.js off versions
with critical advisories. All gates pass: typecheck, lint, 128 unit tests, the build, 45 contract tests, and a
live Arc verification.

What is **not** proven in this phase: the live Seal/Walrus suite (last green in Phase 04) and a single
continuous two-wallet browser run of the 17 steps. Those must pass before the demo is called verified.

ARCIVE is **not** ready for Mainnet private storage or paid private listings, and both are disabled there.

**Exact remaining actions before deployment:**
1. Fund throwaway Testnet wallets and run `npm run test:testnet` (13/13 must pass).
2. Do the two-browser 17-step run in section 12, including the 375 px wallet-dialog check.
3. Commit and push the Phase 08 changes (not done yet; awaiting your go-ahead).
4. Deploy the web app with `NEXT_PUBLIC_ARCIVE_NETWORK=testnet` and the other `NEXT_PUBLIC_*` values set for
   Testnet (marketplace address `0x6E4dB190Dc257FeF579C7a943224B3a6B8f85e39`). If the variable is unset the app
   falls back to the **Mainnet** profile, where the demo flows are disabled. The local QA build in section 9
   ran on that default. Then repeat step 9 of the manual run against the deployed URL.
