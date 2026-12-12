# ARCIVE hackathon demo video: production report

**Final cut:** `release-assets/videos/ARCIVE-Hackathon-Demo.mp4` (kept out of git; `release-assets/` is ignored)

| Property | Value |
|---|---|
| Length | 1:46.00 (limit 1:59) |
| Picture | 1920×1080, 30 fps, H.264 High, yuv420p, CRF 15 |
| Sound | AAC-LC 48 kHz stereo, 320 kb/s |
| Loudness | −16.0 LUFS integrated, −1.4 dBFS true peak, 6.2 LU range (two-pass EBU R128) |
| Captions | Burned in, plus `release-assets/subtitles/ARCIVE-Demo.srt` |
| Script | `release-assets/narration/ARCIVE-Demo-Script.md` (timed, one section per scene) |
| Thumbnail | `release-assets/thumbnails/ARCIVE-Demo-Thumbnail.png` (1920×1080) |
| Project | `release-assets/production/demo-project/` (`plan.json` is the single source of the cut) |

## What the video shows, and where each piece comes from

| Time | Scene | Source | Network |
|---|---|---|---|
| 0:00 | Opening title | Compositor animation | none |
| 0:09 | 01 One Arc wallet, no Sui wallet | Screen recording of the app: a new browser profile connects an Arc wallet, picks **ARCIVE Key** as its Sui wallet and links it | Arc Testnet + Sui Testnet |
| 0:30 | 02 The Wallet tab | Same recording: the Wallet tab sends 0.001 SUI. Sui Testnet tx `GBrUBhfvUSvWpdZraDEwJ2ybUR7LfsnitJSDjrSQLyCu` (success, 20:03:29 UTC) | Sui Testnet |
| 0:45 | 03 Live on Mainnet | Screen recording, no wallet connected: Marketplace → listing #0, showing the file ARCIVE found on Sui and the "File matches the listing on Arc" check | Arc Mainnet + Sui Mainnet, read-only |
| 1:02 | 04 Anyone can re-check it | Screen recording of the public receipt page re-verifying purchase #0 live (every check came back Verified) | Arc + Sui + Walrus Mainnet, read-only |
| 1:16 | 05 Public explorers | Screenshots of explorer.arc.io (purchase tx) and suiscan.xyz (Morse upload tx) | Mainnet |
| 1:25 | 06 The file, from Walrus | The PNG fetched from Walrus Mainnet by its blob ID, shown with its IDs | Walrus Mainnet |
| 1:30 | End card | Tagline, URLs, stack | none |

### Mainnet records shown (all made by the project owner's own wallets on 2026-12-12)

- Marketplace (Arc Mainnet, chain 5042): `0xd62AC61231B0237F46A942fB6d16F56eA66394C9`
- Upload (Sui Mainnet, 19:25:57 UTC): tx `AbEhdxrGJ63UWdd1Qb1N6YWKXVW7uYp1aT47f1yLyy1Q`, signed by the seller's ARCIVE key `0x19c87c88c150b3cfadd0fd86aa9b6bfddd9e1fccfa30e87b57bfbfb3ec867591`
- Morse entry: `0x99099f6d808338c2692e35a40161c6f7833a27e2a0093aa6e1ce86f9befca521`
- Walrus blob ID: `N_mJirZkCxmozyTO47cH51Duf3aW1fv6vmGdL0ibIng`. Its keccak256 equals listing #0's `contentDigest`. The blob is a 384,717-byte PNG, SHA-256 `7aa4e6784c2f7623eba2915fdc1be9610039fb950327775b1e28709a32643033`.
- Listing #0: 0.1 USDC, public file, seller `0xD4d3E342902766344075D06c94391e61A9bB7e60`
- Purchase #0: buyer `0xED638d2de9E7b6E8D06514A161bb2cEFf28bfCDd`, Arc tx `0xe3dacd7015aded8dbe90f5773b44fa345703ffbae67a67360bc4456d74d2db5d`, block 36025256. Settlement: 0.1 USDC to the seller, fee 0.

Each one was read back from the chain before it went into the video.

## Honesty notes

- **No transaction was faked, sped up or simulated.** Footage plays in real time. Two jump cuts in the Testnet recording (the profile step, and 4.6 s of typing an address) are labelled on screen with how much was skipped.
- **The Testnet footage uses a test signer.** The Arc wallet in scenes 01–02 is "Demo Signer (Testnet)", a throwaway Testnet key injected into the recording browser. It shows on screen under that name. It signs real Testnet messages and transactions; it does not fake approvals.
- **The Mainnet footage is read-only.** The recording browser connected no wallet and signed nothing on Mainnet. The upload, listing and purchase were made earlier by the project owner from their own wallets.
- **The receipt in scene 04 was built from public identifiers.** It is a share link holding the purchase tx, listing and purchase numbers, Morse entry, Walrus blob ID and the file's SHA-256, with no claimed results (`overall: not-checked`, no checks). Everything marked Verified on screen is the page's own live re-check against Arc, Sui and Walrus.
- **One badge in scene 03 is outdated.** The listing dialog was recorded on a local build from just before commit 62be897. That build shows a "Payment pending" badge before anyone pays; the live app no longer shows it. Nothing else differs.
- **Encrypted files are narrated, not shown.** The line at 1:31 says private files are encrypted with Seal and open only for buyers the seller authorises. That flow is implemented and was tested end to end on Testnet earlier. It is not filmed here because Walrus Testnet stopped accepting writes from about 21:30 UTC on Dec 11, and an encrypted Mainnet upload would spend the owner's WAL.
- **Music and sound are original.** The score and effects are synthesised by `tools/audio.py`: no samples, no third-party music.
- **The narration is synthetic.** It uses Kokoro-82M (Apache-2.0), run locally. The TTS input respells ARCIVE, Sui, USDC and WAL so they are pronounced right; captions use the real spelling.

## Rebuild

```sh
cd release-assets/production/demo-project
node tools/scene-key.mjs        # Testnet recording (needs .demo-keys personas and the local server on :3100)
node tools/scene-mainnet.mjs    # Mainnet read-only recording
PYTHONPATH=D:/ARCIVE/.demo-keys/pylib python tools/tts.py narration/tts-input.json narration/takes af_heart 1.0
cp narration/takes/*.wav narration/48k/
node tools/assemble.mjs         # plan.json -> timeline, cues, SRT, script
sh tools/finish.sh renders/final.mp4
```
