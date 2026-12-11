# CONTRACT-SECURITY

Security notes for `contracts-evm/src/ArciveMarketplace.sol`.

## Scope

The marketplace handles direct, non-custodial payments between a buyer and a seller on Arc. It
holds no funds between transactions, has no upgrade path, and makes no cross-chain claims. The
threat model is correspondingly narrow: a single transaction's atomic correctness and the integrity
of the per-listing / per-purchase records.

## Access control

- `Ownable2Step` (OpenZeppelin): ownership transfer requires both `transferOwnership` by the current
  owner and `acceptOwnership` by the incoming owner, preventing fat-finger transfers.
- `onlyOwner`: `setProtocolFee`, `setFeeRecipient`, `pause`, `unpause`. Nothing else.
- Listing modifications (`updateListing`, `deactivateListing`) check `l.seller == msg.sender` and
  revert with `NotSeller` otherwise. Owner has no privilege over seller listings.

## Reentrancy

- `nonReentrant` on `purchase`. The only external interactions in the contract are two
  `Address.sendValue` calls inside `purchase`, both after all state has been written
  (checks-effects-interactions).
- The test suite includes `ReentrantSeller` which tries to re-enter `purchase` from its `receive`
  fallback when paid; the reentrant call reverts on the guard, which bubbles up through
  `sendValue` and reverts the outer call — leaving no residual state.
- `feeRecipient` can also be set to a contract; a malicious fee recipient cannot steal funds
  because the `sendValue` to it is bounded by `fee` (≤5% of listing price) and happens inside the
  same guarded call frame.

## Input validation

- `price` must be `> 0` and `<= uint128.max`; both unit-tested and fuzz-tested.
- `createListing` checks pause state. Once a listing exists, it can still be updated / deactivated
  / purchased against (purchases are paused too); this matches the brief's "pause mechanism where
  justified" — we pause new activity but don't lock out state transitions, so sellers can still
  take listings down while paused.
- `purchase` checks: listing exists, listing active, caller is not the seller, exact payment.
- `IncorrectPayment` reverts on both underpayment and overpayment. Overpayment is treated as a
  caller mistake, not an accepted tip — refunding the excess would mean holding funds briefly or
  calling the buyer back, both strictly worse than reverting.

## Payment accounting

- All amounts stored as `uint128`; price range verified on entry.
- Protocol fee: `fee = (price * bps) / 10_000`, computed in `uint256` and cast back to `uint128`.
  `bps` is capped at `MAX_PROTOCOL_FEE_BPS = 500` by `setProtocolFee`, so `fee ≤ price * 5%`
  which comfortably fits in `uint128`.
- Seller amount: `price - fee`, always non-negative since `fee ≤ price`.
- Residual balance invariant: `address(this).balance == 0` after any call. Verified by the
  `invariant_NoResidualBalance` fuzz test with 64 runs × 32 depth across all four write functions.

## Pause

- `whenNotPaused` guards `createListing`, `updateListing`, `purchase`. `deactivateListing` is
  deliberately NOT paused so sellers can take listings down even during an incident.
- Reads are never paused.

## Duplicate purchases

- Allowed by design: the same buyer may purchase the same listing any number of times. Each
  purchase records a distinct `Purchase` struct and emits its own `PurchaseCompleted`. This fits
  ARCIVE's "buying = requesting access" model where a second purchase is an explicit intent (e.g.
  re-grant after loss of local Seal session).

## Content integrity

- The contract stores `contentDigest` (32 bytes) and `morseEntry` (32 bytes). It performs no
  cryptographic verification against Walrus or Sui. Trust in the binding is anchored off-chain:
  the application signs listings against ARCIVE's own file index, and the digest is a one-way
  function of the Walrus blob.
- Nothing confidential may be placed on chain. The comment at the top of the contract and in this
  file is the policy; the UI enforces it by hashing commitments before submission.

## External dependencies

- OpenZeppelin Contracts v5 (`ReentrancyGuard`, `Ownable2Step`, `Pausable`, `Address`). Pinned via
  `forge install` with a tracked commit; no transitive upgrades at build time.
- No other dependencies. No oracles, no callbacks, no cross-chain messaging.

## Upgradeability

- None. The contract is deployed as a plain contract; there is no proxy, no `UUPSUpgradeable`, no
  `TransparentUpgradeableProxy`. A future contract redeploys under a new address, and the client
  picks up the new address through `NEXT_PUBLIC_ARCIVE_MARKETPLACE_*`.
- Rationale: payment contracts are small, the brief explicitly discourages upgradeability without a
  compelling need, and an immutable contract is easier to audit and reason about.

## Known trade-offs

- **No refunds.** A buyer who paid for a listing whose off-chain Sui grant never arrives is
  dependent on ARCIVE or the seller to handle the case. This is the direct trade-off of Approach A
  (see `ARC-PAYMENTS.md`). It's an explicit design decision, not an oversight.
- **Protocol fee is mutable.** The owner can change `protocolFeeBps` between purchases (bounded
  at 5%). This is a straightforward owner privilege; its only user-visible effect is on the
  seller's payout, which the UI computes live from the listing price and current fee.
- **No seller / buyer allow- or deny-list.** Any Arc address can create listings or purchase. This
  is intentional for a public marketplace; moderation (if any) is an application-layer concern.

## Invariants verified by tests

- No residual balance after any call sequence.
- Sum of per-buyer purchase counts equals `nextPurchaseId`.
- Listing price is always `> 0` once created (zero prices revert on create and update).
- Protocol fee + seller amount always equal the full payment.
- Reentrant purchase attempts revert without state change.

## Audit guidance

If / when an external audit runs:

1. Start from the brief's security checklist (checks-effects-interactions, reentrancy, access
   control, payment validation, duplicate purchases, pause, event indexing, unauthorised changes,
   purchases of inactive listings) — every item is covered by a named test.
2. Verify the OpenZeppelin version pinned in `contracts-evm/lib/openzeppelin-contracts` against
   the latest advisory list. We use v5 APIs (`Ownable(initialOwner)` constructor, `Pausable`
   `EnforcedPause` errors) so an auditor can assume v5 semantics.
3. Confirm the fee cap holds across constructor, `setProtocolFee`, and `_computeFee`. All three
   paths are tested.
4. Inspect the `script/DeployArciveMarketplace.s.sol` flow to make sure a Mainnet deploy is not
   possible without an explicit `--rpc-url arc_mainnet` + authorised private key.
