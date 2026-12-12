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
- `feeRecipient` can also be set to a contract. A malicious fee recipient cannot steal funds: the
  `sendValue` to it is bounded by `fee` (≤5% of listing price) and runs inside the same guarded
  call frame. A reentrant fee recipient is covered by
  `test_Purchase_ReentrantFeeRecipient_CannotReenter`.
- A fee recipient (or seller) that **rejects** native USDC makes the purchase revert. For a
  seller this only blocks their own listings. For the fee recipient it blocks **every** purchase
  while the fee is non-zero (see Findings, CS-2).

## Input validation

- `price` must be `> 0` and `<= uint128.max`; both unit-tested and fuzz-tested.
- `createListing`, `updateListing` and `purchase` are blocked while paused. `deactivateListing` is
  not, so sellers can still take listings down during an incident (tested by
  `test_Pause_DeactivateStillAllowed`).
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
  verification against Walrus or Sui and cannot: Arc has no view of Sui state.
- `morseEntry` is `keccak256(normalized Morse file id)`, a commitment rather than the id itself, so
  the listing does not publish which Sui object it sells. The app checks the commitment in both
  directions: the seller authorizes only the file whose id hashes to the purchased listing's
  `morseEntry`, and the buyer's access check accepts only a shared file whose id matches it.
- The seller chooses both values. Nothing on chain stops a seller listing a commitment to a file
  they never share; the buyer's protection is the access check above, and refunds are off-chain.
- Nothing confidential may be placed on chain. The comment at the top of the contract and in this
  file is the policy; the UI enforces it by hashing commitments before submission.

## External dependencies

- OpenZeppelin Contracts v5.7.0 (`cab19933…`) and forge-std v1.17.0 (`f3dae6e6…`), pinned in the
  tracked `contracts-evm/foundry.lock`. The `lib/` directory itself is not committed, so a fresh
  clone must install them before building:

  ```
  cd contracts-evm
  forge install OpenZeppelin/openzeppelin-contracts@v5.7.0 foundry-rs/forge-std@v1.17.0 --no-git
  ```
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
- A `PurchaseCompleted` event emitted by another contract does not create a purchase record
  (`test_FakeEmitter_DoesNotCreateRealPurchase`). The app additionally ignores events from other emitters.
- Listing price is always `> 0` once created (zero prices revert on create and update).
- Protocol fee + seller amount always equal the full payment.
- Reentrant purchase attempts revert without state change.

## Phase 08 review (2026-12-11)

Internal review only. This is not an external audit.

**Tests.** `forge test`: 45 passed, 0 failed.
- 30 unit tests in `ArciveMarketplace.t.sol`.
- 13 adversarial and fuzz tests in `ArciveMarketplace.adversarial.t.sol` (new): rejecting seller,
  rejecting fee recipient, reentrant fee recipient, forged `PurchaseCompleted` from another
  contract, nonexistent listing, pause/unpause access control, deactivation while paused,
  two-step ownership, updating an inactive listing, history paging overflow, and fuzzing of
  fee conservation, non-seller updates and wrong payment values.
- 2 invariant tests.

**Findings.** None requires a redeployment for the Testnet demo.

| ID | Severity | Finding | Status |
| --- | --- | --- | --- |
| CS-1 | Low | The owner can pause purchases, change the fee (up to 5%) and redirect fees at any time. A fee change can land between a buyer reading the price and paying. The buyer still pays exactly the listed price; only the seller's share changes. | Documented. For Mainnet the owner should be a multisig with a timelock on `setProtocolFee` / `setFeeRecipient` |
| CS-2 | Low | A fee recipient that rejects native USDC makes every purchase revert while the fee is above zero. Only the owner can set it, and the owner can fix it by setting a new recipient or a zero fee. | Documented. Tested by `test_Purchase_RejectingFeeRecipient_RevertsAndBuyerKeepsFunds` |
| CS-3 | Informational | `_page(offset, limit)` computes `offset + limit` before clamping, so `limit = type(uint256).max` with a non-zero offset reverts with an arithmetic overflow instead of returning the tail. View-only; callers pass small limits. | Documented by `test_Page_OverflowingLimitReverts`. Fix (`limit > len - offset ? len : offset + limit`) belongs in the next deployment |
| CS-4 | Informational | Arc's native USDC is backed by the USDC ERC-20 at `0x3600…0000`, which can block addresses. A blocked seller or fee recipient cannot be paid, so purchases from or to it revert. | Documented. Outside the contract's control |
| CS-5 | Informational | Repeat purchases of the same listing by the same buyer are allowed and each charges the full price. | By design. The UI shows existing purchases before paying |
| CS-6 | Informational | `forge install` dependencies are pinned in `foundry.lock` but `lib/` is not committed. | Documented above |

**Migration plan if CS-3 is fixed.** Deploy a new marketplace, point
`NEXT_PUBLIC_ARCIVE_MARKETPLACE_TESTNET` at it and redeploy the app. Listings do not migrate: sellers
re-create them. Old purchases stay readable on the old contract, and verification is pinned to the
configured address, so receipts for old purchases must be checked against the old address. No
automatic upgrade or redeploy was performed.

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
