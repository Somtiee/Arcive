// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {Address} from "@openzeppelin/contracts/utils/Address.sol";

/**
 * @title ArciveMarketplace
 * @notice Non-custodial access-listing marketplace for ARCIVE on the Arc EVM chain.
 *
 * ARCIVE spans two independent chains: Arc (EVM) for payments, and Sui (Walrus + Seal) for storage
 * and off-chain access control. This contract covers only the payment side: buyers pay the seller
 * directly in USDC; the storage layer separately observes `PurchaseCompleted` and grants the buyer
 * access via Seal/Morse on Sui. The contract therefore makes NO cryptographic cross-chain delivery
 * guarantee — see docs/ARC-PAYMENTS.md for the trust boundary.
 *
 * ## Currency
 *
 * Arc's native gas token is USDC itself (docs.arc.io: "Arc denominates all transaction fees in USDC,
 * the native gas token"). `msg.value` in this contract is therefore 18-decimal USDC — the same
 * balance that `balanceOf(address)` on the official Arc USDC ERC-20 at
 * 0x3600000000000000000000000000000000000000 would show as a 6-decimal value. Internally every
 * price, protocol fee and payout is accounted in native 18-decimal USDC. The 6-decimal ERC-20 view
 * is never read, written or trusted by this contract.
 *
 * ## Settlement model
 *
 * Non-custodial direct settlement (Approach A in the Phase 05 brief):
 *   purchase() atomically forwards the buyer's payment to the seller, minus an optional protocol
 *   fee. The contract never holds funds between calls; a non-zero contract balance can only exist
 *   transiently inside a single transaction's call frame. No escrow, no refunds, no timeouts — the
 *   payment side is finalised the instant `purchase()` returns. Access delivery is a separate,
 *   application-layer concern.
 *
 * ## Listings
 *
 * A listing is an immutable seller + content binding (contentDigest, storageNetwork, morseEntry)
 * with a mutable price and active flag. Buyers may purchase an active listing repeatedly — the same
 * buyer can purchase the same listing any number of times, and each purchase is recorded as a
 * distinct record. This matches ARCIVE's model: a purchase pays for one access grant on Sui, and
 * buying again is how a user extends or re-obtains access. The storage layer deduplicates grants.
 *
 * ## Content binding
 *
 * `contentDigest` is the application's content commitment (e.g. the Walrus blob ID hashed as
 * keccak256, or any opaque 32-byte identifier). `morseEntry` is the Morse entry ID or its hash.
 * This contract does NOT verify either; they are indexed into events so an off-chain indexer and
 * the Sui side can link an Arc purchase to an ARCIVE file record. The brief forbids putting
 * plaintext keys or confidential metadata on chain; nothing here attempts to.
 */
contract ArciveMarketplace is ReentrancyGuard, Ownable2Step, Pausable {
    using Address for address payable;

    // ---------------------------------------------------------------------
    // Types
    // ---------------------------------------------------------------------

    /// @dev Packed into a single struct; status is a uint8 to allow future expansion without a new field.
    struct Listing {
        address seller;
        uint128 price; // native 18-decimal USDC
        uint64 createdAt; // block.timestamp at creation
        uint32 storageNetwork; // application-defined enum (e.g. 1=walrus-mainnet, 2=walrus-testnet)
        bool active;
        bytes32 contentDigest; // opaque content commitment / digest (e.g. hashed Walrus blob ID)
        bytes32 morseEntry; // Morse entry ID or hash thereof
    }

    struct Purchase {
        uint256 listingId;
        address buyer;
        address seller;
        uint128 price; // amount buyer actually paid (excluding fee)
        uint128 protocolFee; // fee skimmed into feeRecipient at the moment of purchase
        uint64 purchasedAt;
        bytes32 contentDigest; // snapshotted from listing at purchase time
        bytes32 morseEntry; // snapshotted
    }

    // ---------------------------------------------------------------------
    // Constants
    // ---------------------------------------------------------------------

    /// @notice Hard cap on the protocol fee, in basis points (5%).
    uint16 public constant MAX_PROTOCOL_FEE_BPS = 500;
    uint16 public constant BPS_DENOMINATOR = 10_000;

    // ---------------------------------------------------------------------
    // Storage
    // ---------------------------------------------------------------------

    uint256 public nextListingId;
    uint256 public nextPurchaseId;

    uint16 public protocolFeeBps;
    address public feeRecipient;

    mapping(uint256 => Listing) private _listings;
    mapping(uint256 => Purchase) private _purchases;

    /// @notice Purchase IDs indexed by buyer, in purchase order.
    mapping(address => uint256[]) private _purchasesByBuyer;
    /// @notice Purchase IDs indexed by seller, in purchase order.
    mapping(address => uint256[]) private _purchasesBySeller;
    /// @notice Purchase IDs indexed by listing, in purchase order.
    mapping(uint256 => uint256[]) private _purchasesByListing;

    // ---------------------------------------------------------------------
    // Events
    // ---------------------------------------------------------------------

    event ListingCreated(
        uint256 indexed listingId,
        address indexed seller,
        bytes32 indexed contentDigest,
        uint32 storageNetwork,
        bytes32 morseEntry,
        uint128 price
    );
    event ListingUpdated(uint256 indexed listingId, address indexed seller, uint128 oldPrice, uint128 newPrice);
    event ListingDeactivated(uint256 indexed listingId, address indexed seller);

    /// @dev Emitted before funds are moved. In the direct-settlement model this is immediately
    ///      followed by PurchaseCompleted + PaymentSettled in the same transaction; the separate
    ///      event lets indexers correlate pending UI state with the final settlement.
    event PurchaseInitiated(
        uint256 indexed purchaseId,
        uint256 indexed listingId,
        address indexed buyer,
        uint128 price
    );

    event PurchaseCompleted(
        uint256 indexed purchaseId,
        uint256 indexed listingId,
        address indexed buyer,
        address seller,
        bytes32 contentDigest,
        bytes32 morseEntry,
        uint128 price,
        uint128 protocolFee
    );

    event PaymentSettled(
        uint256 indexed purchaseId,
        address indexed seller,
        address indexed feeRecipient,
        uint128 sellerAmount,
        uint128 protocolFee
    );

    event ProtocolFeeUpdated(uint16 oldBps, uint16 newBps);
    event FeeRecipientUpdated(address indexed oldRecipient, address indexed newRecipient);

    // ---------------------------------------------------------------------
    // Errors
    // ---------------------------------------------------------------------

    error ZeroPrice();
    error PriceOverflow();
    error ListingNotFound(uint256 listingId);
    error PurchaseNotFound(uint256 purchaseId);
    error NotSeller(uint256 listingId, address caller, address seller);
    error ListingInactive(uint256 listingId);
    error IncorrectPayment(uint128 expected, uint256 received);
    error SelfPurchase();
    error FeeTooHigh(uint16 bps);
    error ZeroFeeRecipient();
    error ZeroAddress();

    // ---------------------------------------------------------------------
    // Construction
    // ---------------------------------------------------------------------

    constructor(address initialOwner, address initialFeeRecipient, uint16 initialFeeBps) Ownable(initialOwner) {
        if (initialOwner == address(0)) revert ZeroAddress();
        if (initialFeeRecipient == address(0)) revert ZeroFeeRecipient();
        if (initialFeeBps > MAX_PROTOCOL_FEE_BPS) revert FeeTooHigh(initialFeeBps);
        feeRecipient = initialFeeRecipient;
        protocolFeeBps = initialFeeBps;
    }

    // ---------------------------------------------------------------------
    // Listing management
    // ---------------------------------------------------------------------

    /**
     * @notice Create a new listing owned by msg.sender.
     * @param price Access price in native 18-decimal USDC. Must be > 0 and fit in uint128.
     * @param storageNetwork Application-defined storage-network enum.
     * @param contentDigest Opaque 32-byte content commitment. Never a key, never plaintext.
     * @param morseEntry Morse entry ID or hash. Never confidential metadata.
     */
    function createListing(
        uint256 price,
        uint32 storageNetwork,
        bytes32 contentDigest,
        bytes32 morseEntry
    ) external whenNotPaused returns (uint256 listingId) {
        if (price == 0) revert ZeroPrice();
        if (price > type(uint128).max) revert PriceOverflow();

        listingId = nextListingId++;
        // forge-lint: disable-start(unsafe-typecast)
        // price fits in uint128 (checked above); block.timestamp fits in uint64 until year ~584942417355.
        _listings[listingId] = Listing({
            seller: msg.sender,
            price: uint128(price),
            createdAt: uint64(block.timestamp),
            storageNetwork: storageNetwork,
            active: true,
            contentDigest: contentDigest,
            morseEntry: morseEntry
        });

        emit ListingCreated(listingId, msg.sender, contentDigest, storageNetwork, morseEntry, uint128(price));
        // forge-lint: disable-end(unsafe-typecast)
    }

    /**
     * @notice Change the price of an existing listing. Content binding cannot be changed; create a
     *         new listing for a new file.
     */
    function updateListing(uint256 listingId, uint256 newPrice) external whenNotPaused {
        Listing storage l = _mustExist(listingId);
        if (l.seller != msg.sender) revert NotSeller(listingId, msg.sender, l.seller);
        if (newPrice == 0) revert ZeroPrice();
        if (newPrice > type(uint128).max) revert PriceOverflow();

        uint128 old = l.price;
        // forge-lint: disable-start(unsafe-typecast)
        // newPrice fits in uint128 (checked above).
        l.price = uint128(newPrice);
        emit ListingUpdated(listingId, msg.sender, old, uint128(newPrice));
        // forge-lint: disable-end(unsafe-typecast)
    }

    /**
     * @notice Deactivate a listing so no new purchases can be made. Idempotent-safe: re-calling on
     *         an already inactive listing reverts, to make UX clearer. Previous purchases remain.
     */
    function deactivateListing(uint256 listingId) external {
        Listing storage l = _mustExist(listingId);
        if (l.seller != msg.sender) revert NotSeller(listingId, msg.sender, l.seller);
        if (!l.active) revert ListingInactive(listingId);
        l.active = false;
        emit ListingDeactivated(listingId, msg.sender);
    }

    // ---------------------------------------------------------------------
    // Purchase
    // ---------------------------------------------------------------------

    /**
     * @notice Purchase access to a listing. Caller sends exactly listing.price native-USDC.
     *         Funds are forwarded in-call: seller receives price - protocolFee, feeRecipient
     *         receives protocolFee. The contract holds no funds across transactions.
     *
     * Reentrancy: guarded. The two `sendValue` calls below are the only external interactions and
     * run AFTER all state has been written (checks-effects-interactions).
     */
    function purchase(uint256 listingId) external payable nonReentrant whenNotPaused returns (uint256 purchaseId) {
        Listing storage l = _mustExist(listingId);
        if (!l.active) revert ListingInactive(listingId);
        if (l.seller == msg.sender) revert SelfPurchase();
        uint128 price = l.price;
        if (msg.value != uint256(price)) revert IncorrectPayment(price, msg.value);

        // Snapshot content binding so the purchase record is immutable even if the listing's price
        // changes later. Content digest / morseEntry are fixed-at-creation on the listing side, but
        // snapshotting makes the Purchase struct self-contained for indexers.
        bytes32 digest = l.contentDigest;
        bytes32 morse = l.morseEntry;
        address seller = l.seller;

        uint128 fee = _computeFee(price);
        uint128 sellerAmount = price - fee;

        purchaseId = nextPurchaseId++;
        _purchases[purchaseId] = Purchase({
            listingId: listingId,
            buyer: msg.sender,
            seller: seller,
            price: price,
            protocolFee: fee,
            // forge-lint: disable-next-line(unsafe-typecast) block.timestamp fits in uint64 for all practical time.
            purchasedAt: uint64(block.timestamp),
            contentDigest: digest,
            morseEntry: morse
        });
        _purchasesByBuyer[msg.sender].push(purchaseId);
        _purchasesBySeller[seller].push(purchaseId);
        _purchasesByListing[listingId].push(purchaseId);

        emit PurchaseInitiated(purchaseId, listingId, msg.sender, price);
        emit PurchaseCompleted(purchaseId, listingId, msg.sender, seller, digest, morse, price, fee);

        // Interactions (checks-effects-interactions done above).
        address feeTo = feeRecipient;
        if (fee > 0) {
            payable(feeTo).sendValue(fee);
        }
        payable(seller).sendValue(sellerAmount);

        emit PaymentSettled(purchaseId, seller, feeTo, sellerAmount, fee);
    }

    // ---------------------------------------------------------------------
    // Views
    // ---------------------------------------------------------------------

    function getListing(uint256 listingId) external view returns (Listing memory) {
        Listing memory l = _listings[listingId];
        if (l.seller == address(0)) revert ListingNotFound(listingId);
        return l;
    }

    function getPurchase(uint256 purchaseId) external view returns (Purchase memory) {
        Purchase memory p = _purchases[purchaseId];
        if (p.buyer == address(0)) revert PurchaseNotFound(purchaseId);
        return p;
    }

    /**
     * @notice Paged view of a buyer's purchase history. Returns up to `limit` IDs starting at
     *         `offset`. Use nextPurchaseIdFor* views (via array length) to page safely.
     */
    function getPurchaseHistory(address buyer, uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory ids)
    {
        return _page(_purchasesByBuyer[buyer], offset, limit);
    }

    function getSellerHistory(address seller, uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory ids)
    {
        return _page(_purchasesBySeller[seller], offset, limit);
    }

    function getListingHistory(uint256 listingId, uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory ids)
    {
        return _page(_purchasesByListing[listingId], offset, limit);
    }

    function buyerPurchaseCount(address buyer) external view returns (uint256) {
        return _purchasesByBuyer[buyer].length;
    }

    function sellerPurchaseCount(address seller) external view returns (uint256) {
        return _purchasesBySeller[seller].length;
    }

    function listingPurchaseCount(uint256 listingId) external view returns (uint256) {
        return _purchasesByListing[listingId].length;
    }

    // ---------------------------------------------------------------------
    // Admin
    // ---------------------------------------------------------------------

    function setProtocolFee(uint16 newBps) external onlyOwner {
        if (newBps > MAX_PROTOCOL_FEE_BPS) revert FeeTooHigh(newBps);
        uint16 old = protocolFeeBps;
        protocolFeeBps = newBps;
        emit ProtocolFeeUpdated(old, newBps);
    }

    function setFeeRecipient(address newRecipient) external onlyOwner {
        if (newRecipient == address(0)) revert ZeroFeeRecipient();
        address old = feeRecipient;
        feeRecipient = newRecipient;
        emit FeeRecipientUpdated(old, newRecipient);
    }

    /// @notice Pause new listings, updates and purchases. Existing purchase records are untouched.
    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    // ---------------------------------------------------------------------
    // Internal helpers
    // ---------------------------------------------------------------------

    function _mustExist(uint256 listingId) internal view returns (Listing storage l) {
        l = _listings[listingId];
        if (l.seller == address(0)) revert ListingNotFound(listingId);
    }

    function _computeFee(uint128 price) internal view returns (uint128) {
        uint16 bps = protocolFeeBps;
        if (bps == 0) return 0;
        // price is uint128; price * bps fits in uint256 safely. Divide-then-cast is uint128-bounded.
        uint256 fee = (uint256(price) * uint256(bps)) / uint256(BPS_DENOMINATOR);
        // bps <= 500 (checked in setProtocolFee) so fee <= price * 5% < price <= uint128.max.
        // forge-lint: disable-next-line(unsafe-typecast)
        return uint128(fee);
    }

    function _page(uint256[] storage src, uint256 offset, uint256 limit)
        internal
        view
        returns (uint256[] memory out)
    {
        uint256 len = src.length;
        if (offset >= len || limit == 0) {
            return new uint256[](0);
        }
        uint256 end = offset + limit;
        if (end > len) end = len;
        uint256 n = end - offset;
        out = new uint256[](n);
        for (uint256 i = 0; i < n; ++i) {
            out[i] = src[offset + i];
        }
    }
}
