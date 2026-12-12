// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, Vm} from "forge-std/Test.sol";
import {ArciveMarketplace} from "../src/ArciveMarketplace.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// Adversarial scenarios added in the Phase 08 audit.
contract ArciveMarketplaceAdversarialTest is Test {
    ArciveMarketplace internal market;

    address internal owner = address(0xA11CE);
    address internal fee = address(0xFEE);
    address internal seller = address(0xBEEF);
    address internal buyer = address(0xB0B);
    address internal attacker = address(0xBAD);

    bytes32 internal constant DIGEST = keccak256("content-digest-1");
    bytes32 internal constant MORSE = keccak256("morse-entry-1");

    bytes32 internal constant PURCHASE_COMPLETED_SIG =
        keccak256("PurchaseCompleted(uint256,uint256,address,address,bytes32,bytes32,uint128,uint128)");

    function setUp() public {
        market = new ArciveMarketplace(owner, fee, 250);
        vm.deal(buyer, 1_000 ether);
        vm.deal(attacker, 1_000 ether);
    }

    function _list(address who, uint256 price) internal returns (uint256 id) {
        vm.prank(who);
        id = market.createListing(price, 2, DIGEST, MORSE);
    }

    // A seller that refuses payment can only block its own listing; the buyer keeps their funds.
    function test_Purchase_RejectingSeller_RevertsAndBuyerKeepsFunds() public {
        RejectingReceiver bad = new RejectingReceiver();
        uint256 id = _list(address(bad), 1 ether);
        uint256 before = buyer.balance;
        vm.prank(buyer);
        vm.expectRevert();
        market.purchase{value: 1 ether}(id);
        assertEq(buyer.balance, before);
        assertEq(address(market).balance, 0);
        assertEq(market.nextPurchaseId(), 0);
    }

    // A fee recipient that refuses payment halts purchases (owner-controlled liveness risk), but
    // never traps or loses funds.
    function test_Purchase_RejectingFeeRecipient_RevertsAndBuyerKeepsFunds() public {
        RejectingReceiver bad = new RejectingReceiver();
        vm.prank(owner);
        market.setFeeRecipient(address(bad));
        uint256 id = _list(seller, 1 ether);
        uint256 before = buyer.balance;
        vm.prank(buyer);
        vm.expectRevert();
        market.purchase{value: 1 ether}(id);
        assertEq(buyer.balance, before);
        assertEq(address(market).balance, 0);
    }

    // A fee recipient that re-enters purchase() cannot double-spend: the guard reverts the whole tx.
    function test_Purchase_ReentrantFeeRecipient_CannotReenter() public {
        uint256 id = _list(seller, 1 ether);
        ReentrantReceiver re = new ReentrantReceiver(market);
        re.setTarget(id);
        vm.deal(address(re), 10 ether);
        vm.prank(owner);
        market.setFeeRecipient(address(re));
        vm.prank(buyer);
        vm.expectRevert();
        market.purchase{value: 1 ether}(id);
        assertEq(market.nextPurchaseId(), 0);
        assertEq(address(market).balance, 0);
    }

    // Any contract can emit a log with PurchaseCompleted's signature. It never creates a purchase in
    // the real contract, which is why the app must filter logs by emitter and read getPurchase back.
    function test_FakeEmitter_DoesNotCreateRealPurchase() public {
        uint256 id = _list(seller, 1 ether);
        FakeMarketplace fake = new FakeMarketplace();
        vm.recordLogs();
        fake.emitFakePurchase(0, id, attacker, seller, DIGEST, MORSE, 1 ether);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 1);
        assertEq(logs[0].topics[0], PURCHASE_COMPLETED_SIG);
        assertTrue(logs[0].emitter != address(market));
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.PurchaseNotFound.selector, 0));
        market.getPurchase(0);
    }

    function test_Purchase_NonexistentListingReverts() public {
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.ListingNotFound.selector, 99));
        market.purchase{value: 1 ether}(99);
    }

    function test_Pause_OnlyOwner() public {
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, attacker));
        market.pause();
        vm.prank(owner);
        market.pause();
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, attacker));
        market.unpause();
    }

    // Pausing must not stop a seller from withdrawing a listing.
    function test_Pause_DeactivateStillAllowed() public {
        uint256 id = _list(seller, 1 ether);
        vm.prank(owner);
        market.pause();
        vm.prank(seller);
        market.deactivateListing(id);
        assertFalse(market.getListing(id).active);
    }

    function test_Ownership_TransferNeedsAcceptance() public {
        vm.prank(owner);
        market.transferOwnership(attacker);
        assertEq(market.owner(), owner);
        vm.prank(address(0xCAFE));
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, address(0xCAFE)));
        market.acceptOwnership();
        vm.prank(attacker);
        market.acceptOwnership();
        assertEq(market.owner(), attacker);
    }

    // Updating the price of a deactivated listing must not make it purchasable again.
    function test_UpdateInactiveListing_StaysUnpurchasable() public {
        uint256 id = _list(seller, 1 ether);
        vm.startPrank(seller);
        market.deactivateListing(id);
        market.updateListing(id, 2 ether);
        vm.stopPrank();
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.ListingInactive.selector, id));
        market.purchase{value: 2 ether}(id);
    }

    // Known informational finding: offset + limit overflows for huge limits. The app always passes
    // small limits; documented in CONTRACT-SECURITY.md.
    function test_Page_OverflowingLimitReverts() public {
        uint256 id = _list(seller, 1 ether);
        vm.startPrank(buyer);
        market.purchase{value: 1 ether}(id);
        market.purchase{value: 1 ether}(id);
        vm.stopPrank();
        vm.expectRevert();
        market.getPurchaseHistory(buyer, 1, type(uint256).max);
        assertEq(market.getPurchaseHistory(buyer, 0, type(uint256).max).length, 2);
    }

    function testFuzz_FeeSplit_Conserves(uint128 price, uint16 bps) public {
        price = uint128(bound(price, 1, 1_000_000 ether));
        bps = uint16(bound(bps, 0, 500));
        vm.prank(owner);
        market.setProtocolFee(bps);
        uint256 id = _list(seller, price);
        vm.deal(buyer, price);
        uint256 sellerBefore = seller.balance;
        uint256 feeBefore = fee.balance;
        vm.prank(buyer);
        market.purchase{value: price}(id);
        uint256 toSeller = seller.balance - sellerBefore;
        uint256 toFee = fee.balance - feeBefore;
        assertEq(toSeller + toFee, price);
        assertLe(toFee * 10_000, uint256(price) * 500);
        assertEq(address(market).balance, 0);
        assertEq(buyer.balance, 0);
    }

    function testFuzz_NonSeller_CannotUpdateOrDeactivate(address caller, uint256 newPrice) public {
        vm.assume(caller != seller);
        newPrice = bound(newPrice, 1, type(uint128).max);
        uint256 id = _list(seller, 1 ether);
        vm.prank(caller);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.NotSeller.selector, id, caller, seller));
        market.updateListing(id, newPrice);
        vm.prank(caller);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.NotSeller.selector, id, caller, seller));
        market.deactivateListing(id);
    }

    function testFuzz_Purchase_WrongValueAlwaysReverts(uint256 value) public {
        uint256 id = _list(seller, 1 ether);
        vm.assume(value != 1 ether && value <= 1_000 ether);
        vm.prank(buyer);
        vm.expectRevert(abi.encodeWithSelector(ArciveMarketplace.IncorrectPayment.selector, uint128(1 ether), value));
        market.purchase{value: value}(id);
    }
}

contract RejectingReceiver {
    receive() external payable {
        revert("no");
    }
}

contract ReentrantReceiver {
    ArciveMarketplace internal immutable market;
    uint256 internal targetId;

    constructor(ArciveMarketplace _m) {
        market = _m;
    }

    function setTarget(uint256 id) external {
        targetId = id;
    }

    receive() external payable {
        market.purchase{value: 1 ether}(targetId);
    }
}

contract FakeMarketplace {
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

    function emitFakePurchase(
        uint256 purchaseId,
        uint256 listingId,
        address buyer,
        address seller,
        bytes32 digest,
        bytes32 morse,
        uint128 price
    ) external {
        emit PurchaseCompleted(purchaseId, listingId, buyer, seller, digest, morse, price, 0);
    }
}
