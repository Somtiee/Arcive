// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, Vm} from "forge-std/Test.sol";
import {ArciveMarketplace} from "../src/ArciveMarketplace.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

contract ArciveMarketplaceTest is Test {
    ArciveMarketplace internal market;

    address internal owner = address(0xA11CE);
    address internal fee = address(0xFEE);
    address internal seller = address(0xBEEF);
    address internal buyer = address(0xB0B);
    address internal buyer2 = address(0xB0B2);

    bytes32 internal constant DIGEST = keccak256("content-digest-1");
    bytes32 internal constant MORSE = keccak256("morse-entry-1");
    uint32 internal constant WALRUS_TESTNET = 2;

    event ListingCreated(
        uint256 indexed listingId,
        address indexed seller,
        bytes32 indexed contentDigest,
        uint32 storageNetwork,
        bytes32 morseEntry,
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

    function setUp() public {
        market = new ArciveMarketplace(owner, fee, 0);
        vm.deal(buyer, 1_000 ether);
        vm.deal(buyer2, 1_000 ether);
    }

    // -----------------------------------------------------------------------
    // Listing creation
    // -----------------------------------------------------------------------

    function test_CreateListing_Succeeds() public {
        vm.prank(seller);
        vm.expectEmit(true, true, true, true, address(market));
        emit ListingCreated(0, seller, DIGEST, WALRUS_TESTNET, MORSE, 1 ether);
        uint256 id = market.createListing(1 ether, WALRUS_TESTNET, DIGEST, MORSE);
        assertEq(id, 0);

        ArciveMarketplace.Listing memory l = market.getListing(0);
        assertEq(l.seller, seller);
        assertEq(uint256(l.price), 1 ether);
        assertEq(l.storageNetwork, WALRUS_TESTNET);
        assertEq(l.contentDigest, DIGEST);
        assertEq(l.morseEntry, MORSE);
        assertTrue(l.active);
    }

    function test_CreateListing_RevertsOnZeroPrice() public {
        vm.prank(seller);
        vm.expectRevert(ArciveMarketplace.ZeroPrice.selector);
        market.createListing(0, WALRUS_TESTNET, DIGEST, MORSE);
    }

    function test_CreateListing_RevertsOnOverflow() public {
        vm.prank(seller);
        vm.expectRevert(ArciveMarketplace.PriceOverflow.selector);
        market.createListing(uint256(type(uint128).max) + 1, WALRUS_TESTNET, DIGEST, MORSE);
    }

    function test_CreateListing_PausedBlocks() public {
        vm.prank(owner);
        market.pause();
        vm.prank(seller);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        market.createListing(1 ether, WALRUS_TESTNET, DIGEST, MORSE);
    }

    // -----------------------------------------------------------------------
    // Listing update / deactivate
    // -----------------------------------------------------------------------

    function test_UpdateListing_OnlySeller() public {
        uint256 id = _mkListing(1 ether);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.NotSeller.selector, id, buyer, seller));
        market.updateListing(id, 2 ether);
    }

    function test_UpdateListing_UpdatesPrice() public {
        uint256 id = _mkListing(1 ether);
        vm.prank(seller);
        market.updateListing(id, 3 ether);
        assertEq(uint256(market.getListing(id).price), 3 ether);
    }

    function test_UpdateListing_RevertsOnZero() public {
        uint256 id = _mkListing(1 ether);
        vm.prank(seller);
        vm.expectRevert(ArciveMarketplace.ZeroPrice.selector);
        market.updateListing(id, 0);
    }

    function test_DeactivateListing_Succeeds() public {
        uint256 id = _mkListing(1 ether);
        vm.prank(seller);
        market.deactivateListing(id);
        assertFalse(market.getListing(id).active);
    }

    function test_DeactivateListing_OnlySeller() public {
        uint256 id = _mkListing(1 ether);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.NotSeller.selector, id, buyer, seller));
        market.deactivateListing(id);
    }

    function test_DeactivateListing_IdempotentReverts() public {
        uint256 id = _mkListing(1 ether);
        vm.startPrank(seller);
        market.deactivateListing(id);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.ListingInactive.selector, id));
        market.deactivateListing(id);
        vm.stopPrank();
    }

    function test_GetListing_RevertsMissing() public {
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.ListingNotFound.selector, 42));
        market.getListing(42);
    }

    // -----------------------------------------------------------------------
    // Purchases
    // -----------------------------------------------------------------------

    function test_Purchase_Succeeds_NoFee_ForwardsToSeller() public {
        uint256 id = _mkListing(1 ether);
        uint256 sellerBefore = seller.balance;
        uint256 feeBefore = fee.balance;

        vm.expectEmit(true, true, true, true, address(market));
        emit PurchaseCompleted(0, id, buyer, seller, DIGEST, MORSE, uint128(1 ether), 0);
        vm.prank(buyer);
        uint256 pid = market.purchase{value: 1 ether}(id);

        assertEq(pid, 0);
        assertEq(seller.balance - sellerBefore, 1 ether, "seller received full price");
        assertEq(fee.balance, feeBefore, "no fee charged");
        assertEq(address(market).balance, 0, "contract holds no funds");

        ArciveMarketplace.Purchase memory p = market.getPurchase(pid);
        assertEq(p.listingId, id);
        assertEq(p.buyer, buyer);
        assertEq(p.seller, seller);
        assertEq(uint256(p.price), 1 ether);
        assertEq(uint256(p.protocolFee), 0);
        assertEq(p.contentDigest, DIGEST);
        assertEq(p.morseEntry, MORSE);
    }

    function test_Purchase_WithProtocolFee_SplitsCorrectly() public {
        vm.prank(owner);
        market.setProtocolFee(250); // 2.5%
        uint256 id = _mkListing(1 ether);

        uint256 sellerBefore = seller.balance;
        uint256 feeBefore = fee.balance;

        vm.prank(buyer);
        market.purchase{value: 1 ether}(id);

        uint256 expectedFee = (1 ether * 250) / 10_000;
        assertEq(fee.balance - feeBefore, expectedFee, "fee recipient paid");
        assertEq(seller.balance - sellerBefore, 1 ether - expectedFee, "seller paid remainder");
        assertEq(address(market).balance, 0, "contract holds no funds");
    }

    function test_Purchase_RevertsOnWrongAmount() public {
        uint256 id = _mkListing(1 ether);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.IncorrectPayment.selector, uint128(1 ether), 0.5 ether));
        market.purchase{value: 0.5 ether}(id);
    }

    function test_Purchase_RevertsOnOverpay() public {
        uint256 id = _mkListing(1 ether);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.IncorrectPayment.selector, uint128(1 ether), 2 ether));
        market.purchase{value: 2 ether}(id);
    }

    function test_Purchase_RevertsOnInactive() public {
        uint256 id = _mkListing(1 ether);
        vm.prank(seller);
        market.deactivateListing(id);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.ListingInactive.selector, id));
        market.purchase{value: 1 ether}(id);
    }

    function test_Purchase_RevertsOnSelfPurchase() public {
        uint256 id = _mkListing(1 ether);
        vm.deal(seller, 10 ether);
        vm.prank(seller);
        vm.expectRevert(ArciveMarketplace.SelfPurchase.selector);
        market.purchase{value: 1 ether}(id);
    }

    function test_Purchase_RepeatablePurchasesRecorded() public {
        uint256 id = _mkListing(1 ether);
        vm.prank(buyer);
        market.purchase{value: 1 ether}(id);
        vm.prank(buyer);
        market.purchase{value: 1 ether}(id);
        assertEq(market.buyerPurchaseCount(buyer), 2);
        assertEq(market.listingPurchaseCount(id), 2);
    }

    function test_Purchase_PriceChangeTakesEffect() public {
        uint256 id = _mkListing(1 ether);
        vm.prank(seller);
        market.updateListing(id, 2 ether);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.IncorrectPayment.selector, uint128(2 ether), 1 ether));
        market.purchase{value: 1 ether}(id);
    }

    function test_Purchase_PausedBlocks() public {
        uint256 id = _mkListing(1 ether);
        vm.prank(owner);
        market.pause();
        vm.prank(buyer);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        market.purchase{value: 1 ether}(id);
    }

    function test_Purchase_MultipleBuyersMultipleSellers() public {
        address seller2 = address(0xBEEF2);
        vm.prank(seller);
        uint256 a = market.createListing(1 ether, WALRUS_TESTNET, DIGEST, MORSE);
        vm.prank(seller2);
        uint256 b = market.createListing(2 ether, WALRUS_TESTNET, keccak256("d2"), keccak256("m2"));

        vm.prank(buyer);
        market.purchase{value: 1 ether}(a);
        vm.prank(buyer2);
        market.purchase{value: 2 ether}(b);
        vm.prank(buyer);
        market.purchase{value: 2 ether}(b);

        assertEq(market.sellerPurchaseCount(seller), 1);
        assertEq(market.sellerPurchaseCount(seller2), 2);
        assertEq(market.buyerPurchaseCount(buyer), 2);
        assertEq(market.buyerPurchaseCount(buyer2), 1);
    }

    // -----------------------------------------------------------------------
    // Reentrancy
    // -----------------------------------------------------------------------

    function test_Purchase_ReentrantSellerCannotReenter() public {
        ReentrantSeller mal = new ReentrantSeller(market);
        vm.prank(address(mal));
        uint256 id = market.createListing(1 ether, WALRUS_TESTNET, DIGEST, MORSE);
        mal.setTarget(id);

        // sendValue reverts if the recipient's fallback reverts (which it does when the reentrant
        // call reverts on nonReentrant). The whole purchase therefore reverts.
        vm.prank(buyer);
        vm.expectRevert();
        market.purchase{value: 1 ether}(id);

        // No purchase was recorded, no state changed.
        assertEq(market.nextPurchaseId(), 0);
        assertEq(market.listingPurchaseCount(id), 0);
    }

    // -----------------------------------------------------------------------
    // Views / paging
    // -----------------------------------------------------------------------

    function test_GetPurchaseHistory_Paged() public {
        uint256 id = _mkListing(1 ether);
        for (uint256 i = 0; i < 5; ++i) {
            vm.prank(buyer);
            market.purchase{value: 1 ether}(id);
        }

        uint256[] memory first = market.getPurchaseHistory(buyer, 0, 2);
        assertEq(first.length, 2);
        assertEq(first[0], 0);
        assertEq(first[1], 1);

        uint256[] memory mid = market.getPurchaseHistory(buyer, 2, 2);
        assertEq(mid.length, 2);
        assertEq(mid[0], 2);
        assertEq(mid[1], 3);

        uint256[] memory tail = market.getPurchaseHistory(buyer, 4, 10);
        assertEq(tail.length, 1);
        assertEq(tail[0], 4);

        uint256[] memory past = market.getPurchaseHistory(buyer, 5, 10);
        assertEq(past.length, 0);

        uint256[] memory zero = market.getPurchaseHistory(buyer, 0, 0);
        assertEq(zero.length, 0);
    }

    // -----------------------------------------------------------------------
    // Admin
    // -----------------------------------------------------------------------

    function test_SetProtocolFee_OnlyOwner() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, address(this)));
        market.setProtocolFee(100);
    }

    function test_SetProtocolFee_CapEnforced() public {
        vm.prank(owner);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.FeeTooHigh.selector, 501));
        market.setProtocolFee(501);
    }

    function test_SetFeeRecipient_OnlyOwner() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, address(this)));
        market.setFeeRecipient(address(0xCAFE));
    }

    function test_SetFeeRecipient_RejectsZero() public {
        vm.prank(owner);
        vm.expectRevert(ArciveMarketplace.ZeroFeeRecipient.selector);
        market.setFeeRecipient(address(0));
    }

    function test_Constructor_RejectsZeroFeeRecipient() public {
        vm.expectRevert(ArciveMarketplace.ZeroFeeRecipient.selector);
        new ArciveMarketplace(owner, address(0), 0);
    }

    function test_Constructor_RejectsFeeOverCap() public {
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.FeeTooHigh.selector, 501));
        new ArciveMarketplace(owner, fee, 501);
    }

    // -----------------------------------------------------------------------
    // Accounting invariant via fuzz
    // -----------------------------------------------------------------------

    function testFuzz_Purchase_NoResidualBalance(uint128 price, uint16 bps) public {
        price = uint128(bound(price, 1, type(uint128).max / 2));
        bps = uint16(bound(bps, 0, 500));

        vm.prank(owner);
        market.setProtocolFee(bps);

        vm.prank(seller);
        uint256 id = market.createListing(price, WALRUS_TESTNET, DIGEST, MORSE);

        vm.deal(buyer, uint256(price));
        uint256 sellerBefore = seller.balance;
        uint256 feeBefore = fee.balance;

        vm.prank(buyer);
        market.purchase{value: price}(id);

        uint256 expectedFee = (uint256(price) * bps) / 10_000;
        assertEq(fee.balance - feeBefore, expectedFee, "fee recipient correct");
        assertEq(seller.balance - sellerBefore, uint256(price) - expectedFee, "seller correct");
        assertEq(address(market).balance, 0, "no residual balance");
    }

    // -----------------------------------------------------------------------
    // Helpers
    // -----------------------------------------------------------------------

    function _mkListing(uint256 price) internal returns (uint256 id) {
        vm.prank(seller);
        id = market.createListing(price, WALRUS_TESTNET, DIGEST, MORSE);
    }
}

/// @dev Malicious seller contract that tries to re-enter purchase() when receiving funds.
contract ReentrantSeller {
    ArciveMarketplace internal immutable market;
    uint256 internal targetId;

    constructor(ArciveMarketplace _m) {
        market = _m;
    }

    function setTarget(uint256 id) external {
        targetId = id;
    }

    receive() external payable {
        // Attempt reentry. Guarded by nonReentrant => reverts, which bubbles up through sendValue.
        market.purchase{value: msg.value}(targetId);
    }
}
