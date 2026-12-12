# ARCIVE — Phase 09 release report

Date: 2026-12-12. Branch: `arcive/foundation`. Head: `9604b7f` plus the Phase 09 docs
commit (release engineering, README, Vercel config, env example, this report).

## 1. Final application status

ARCIVE is in a credible state for the ARC × WALRUS **Testnet** hackathon demo. All
automated gates pass. The full two-browser 17-step scenario still needs a manual run with
funded wallets, and the live Vercel URL is pending the user's Vercel authorization.

## 2. Live deployment URL

**NOT VERIFIED.** Vercel deployment is prepared (`vercel.json`, env variables listed in
`.env.example`, Next.js 16.5.1 build passes locally). The actual push to Vercel requires
the repository owner to authorize a Vercel project. Instructions in `README.md` §
Deployment.

## 3. GitHub repository

- **LIVE:** <https://github.com/Somtiee/Arcive>
- Current remote on this checkout: `arcive` → that repo. (The repo also has an `origin`
  remote pointing at the author's old DecenDrive repository; never push to that one.)

## 4. Build

- **TESTED.** `next build` passes with Turbopack on Next.js 16.5.1 and React 19.2.6.
- No secrets in the client bundle (the bundle scanner matched only the `redactSecrets`
  regex itself).
- 12 static pages generated.

## 5. Typecheck

- **TESTED.** `tsc --noEmit` passes with 0 errors.

## 6. Lint

- **TESTED.** `eslint .` passes with 0 errors and 0 warnings. No `eslint-disable`
  directives have been added to silence findings.

## 7. Unit tests

- **TESTED.** `vitest run tests/unit` — **128 passed**, 14 files.

## 8. Smart contract tests

- **TESTED.** `forge test` — **45 passed**:
  - 30 unit
  - 13 adversarial / fuzz
  - 2 invariant

## 9. Integration tests

- **NOT VERIFIED.** `npm run test:testnet` was not run in Phase 08 or Phase 09. It needs
  funded Testnet wallets. Last green: Phase 04.

## 10. Testnet capability matrix

| Capability                           | Status        |
| ------------------------------------ | ------------- |
| Arc Testnet wallet connect           | IMPLEMENTED, TESTED (unit)  |
| Linked Sui Testnet wallet            | IMPLEMENTED, TESTED (unit)  |
| Morse upload → Walrus Testnet        | IMPLEMENTED, tested live in Phase 04 |
| Seal Testnet encrypt/decrypt         | IMPLEMENTED, tested live in Phase 04 |
| ArciveMarketplace purchase (USDC)    | IMPLEMENTED, **LIVE** (real tx below) |
| On-chain purchase verification       | IMPLEMENTED, TESTED, **LIVE** (verifier script) |
| Dual Sui + Arc access claim          | IMPLEMENTED, TESTED (unit)  |
| Sui authorize buyer                  | IMPLEMENTED, tested live in Phase 04 |
| Walrus retrieve + Seal unseal        | IMPLEMENTED, tested live in Phase 04 |
| Verification Centre                  | IMPLEMENTED, TESTED (unit)  |
| Activity / analytics                 | IMPLEMENTED, TESTED (unit)  |
| Responsive / a11y                    | TESTED (156 renders)        |

## 11. Mainnet capability matrix

| Capability                           | Status        |
| ------------------------------------ | ------------- |
| Arc Mainnet wallet connect           | IMPLEMENTED (not demonstrated) |
| Sui Mainnet wallet connect           | IMPLEMENTED (not demonstrated) |
| Walrus Mainnet public storage        | IMPLEMENTED (not demonstrated) |
| Walrus Mainnet public retrieval      | IMPLEMENTED (not demonstrated) |
| Seal Mainnet encrypt / private share | **BLOCKED** (no validated credential; disabled in code) |
| ArciveMarketplace on Arc Mainnet     | **BLOCKED** (no deployment authorized) |

## 12. Verified contract and transaction records

- **ArciveMarketplace on Arc Testnet (chain id 5042002):**
  `0x6E4dB190Dc257FeF579C7a943224B3a6B8f85e39`
  - Deploy tx: `0xb756e1d0ddba61a235d1abbe41ccb9516540581a6f68d289dd48e0805f7df361`
- **Smoke purchase (verified end-to-end):**
  tx `0x1a9c81701ca5764a9b6ca59434d77634b5200167f7f5639f98e17b5f45fee81a` —
  listing #0, purchase #0, block 76804346.
- **No Arc Mainnet contract.** Never invent one.

## 13. Morse entry id / Walrus blob id

**NOT VERIFIED in Phase 09.** These are per-upload values and the submission requires a
fresh demo upload. The brief forbids inventing or reusing stale values. The hackathon
submission template (`docs/HACKATHON-SUBMISSION.md`) marks them `[YOU]` for you to fill
in from the demo recording.

## 14. Remaining limitations

- No external security audit.
- Mainnet private sharing disabled until commercial Seal credential, server-side key proxy
  and Mainnet end-to-end test (see `docs/MAINNET-READINESS.md`).
- Listing metadata (title, description) is seller-local — buyers see `Listing #N` across
  devices until the seller shares the metadata string (U-1).
- Walrus Testnet blobs can expire or be wiped. Re-upload before recording the demo.
- Public Sui/Arc RPCs are rate-limited. Production needs a dedicated provider.
- 3 moderate `npm audit` advisories in `css-what` through `@mysten/dapp-kit`'s build-time
  CSS tooling; no fix available.
- Phase 08 contract items CS-1…CS-6 documented but not redeployed (would require a Mainnet
  redeploy; see `docs/CONTRACT-SECURITY.md`).

## 15. Security status

| Category        | Status                                        |
| --------------- | --------------------------------------------- |
| Critical        | 0 open (1 fixed in Phase 08)                 |
| High            | 0 open (2 fixed in Phase 08)                 |
| Medium          | 1 open (listing metadata is seller-local)    |
| Low             | 3 open (`css-what` advisories, no fix available) |
| External audit  | NOT PERFORMED                                 |

Full list: `docs/SECURITY-FINDINGS.md` and `docs/FINAL-QA-REPORT.md`.

## 16. Demo readiness

| Item                                             | Status        |
| ------------------------------------------------ | ------------- |
| Landing, dashboard, marketplace, verification pages | IMPLEMENTED, TESTED (156 responsive renders) |
| Mobile layout (375 / 390 / 430)                  | TESTED        |
| Light and dark theme                             | TESTED        |
| Live demo URL                                    | NOT VERIFIED (awaiting Vercel deploy) |
| Rehearsed two-browser 17-step run                | NOT VERIFIED (awaiting funded wallets) |
| Demo video recorded                              | NOT VERIFIED  |
| Demo script                                      | IMPLEMENTED (`docs/HACKATHON-SUBMISSION.md` §5) |

## 17. Submission readiness

| Item                                     | Status        |
| ---------------------------------------- | ------------- |
| Project name, tagline, description       | IMPLEMENTED (`docs/HACKATHON-SUBMISSION.md`) |
| Public GitHub repo                       | LIVE          |
| README                                   | IMPLEMENTED   |
| Env example and Vercel config            | IMPLEMENTED   |
| Live app URL                             | NOT VERIFIED  |
| Demo video                               | NOT VERIFIED  |
| Morse entry id / Walrus blob id          | NOT VERIFIED (need a fresh demo upload) |
| Arc wallet address for the form          | USER ACTION   |
| Submission form filled                   | USER ACTION   |

## Remaining user actions

1. Fund two throwaway Arc Testnet wallets (test USDC from <https://faucet.circle.com>).
2. Create two Sui Testnet wallets, each with a small SUI balance for gas.
3. Run `npm run test:testnet` (13/13 must pass).
4. Authorize a Vercel project against the repo, add the env variables from `.env.example`,
   deploy, and paste the URL into `docs/HACKATHON-SUBMISSION.md` and this file.
5. Record the two-minute demo against that URL. Note the real Morse entry id and Walrus
   blob id it produces; paste them into `docs/HACKATHON-SUBMISSION.md`.
6. Push Phase 08 and Phase 09 commits to the `arcive` remote.
7. Submit the form.

## Classification key

- **IMPLEMENTED** — code is present and reviewed.
- **TESTED** — exercised by an automated test in this session.
- **LIVE** — confirmed against the live chain in this session.
- **NOT VERIFIED** — needed, but not yet proven here. Not the same as broken.
- **BLOCKED** — a precondition is not met. Documented in `docs/MAINNET-READINESS.md`.
