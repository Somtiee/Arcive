# morse-verify

Isolated, read-only check of `@arcadiasystems/morse-sdk` 0.12.0 on Sui/Walrus Mainnet and Testnet. It has its own
`package.json`, because Morse pins `@mysten/sui` 2.39.1 / walrus 1.2.39 / seal 1.5.4, which conflict with the app.

```bash
npm install
npm run verify                    # no credentials
SEAL_API_KEY=... npm run verify   # also checks a commercial Mainnet Seal key (never printed)
```

It sends no transactions and uploads nothing. `INFO` lines are findings, such as "Mainnet Seal needs
credentials", not failures. Results and the verdict are in `../../docs/MAINNET-READINESS.md`.
