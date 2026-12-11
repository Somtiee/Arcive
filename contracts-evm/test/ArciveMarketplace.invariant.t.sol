// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test, StdInvariant} from "forge-std/Test.sol";
import {ArciveMarketplace} from "../src/ArciveMarketplace.sol";

/**
 * @title Accounting invariant: contract holds no funds between transactions.
 * @dev   The handler exercises createListing, updateListing, deactivateListing and purchase.
 *        After any sequence of these, address(market).balance must be zero.
 */
contract MarketplaceHandler is Test {
    ArciveMarketplace public market;
    address public feeRecipient;
    address[] public sellers;
    address[] public buyers;
    uint256[] public liveListings;

    constructor(ArciveMarketplace _m, address _fee) {
        market = _m;
        feeRecipient = _fee;
        for (uint160 i = 1; i <= 4; ++i) {
            sellers.push(address(0xA000 + i));
            buyers.push(address(0xB000 + i));
            vm.deal(buyers[i - 1], 1_000_000 ether);
        }
    }

    function createListing(uint8 sellerIdx, uint128 price) external {
        if (price == 0) return;
        if (price > 100 ether) price = uint128(100 ether);
        address s = sellers[sellerIdx % sellers.length];
        vm.prank(s);
        uint256 id = market.createListing(price, 1, keccak256(abi.encode("c", price, s)), keccak256(abi.encode("m", price, s)));
        liveListings.push(id);
    }

    function purchase(uint8 buyerIdx, uint16 listingIdx) external {
        if (liveListings.length == 0) return;
        uint256 id = liveListings[listingIdx % liveListings.length];
        ArciveMarketplace.Listing memory l;
        try market.getListing(id) returns (ArciveMarketplace.Listing memory got) {
            l = got;
        } catch {
            return;
        }
        if (!l.active) return;
        address b = buyers[buyerIdx % buyers.length];
        if (b == l.seller) return;
        vm.prank(b);
        market.purchase{value: l.price}(id);
    }

    function updateListing(uint16 listingIdx, uint128 newPrice) external {
        if (liveListings.length == 0 || newPrice == 0) return;
        if (newPrice > 100 ether) newPrice = uint128(100 ether);
        uint256 id = liveListings[listingIdx % liveListings.length];
        ArciveMarketplace.Listing memory l;
        try market.getListing(id) returns (ArciveMarketplace.Listing memory got) {
            l = got;
        } catch {
            return;
        }
        vm.prank(l.seller);
        market.updateListing(id, newPrice);
    }

    function deactivateListing(uint16 listingIdx) external {
        if (liveListings.length == 0) return;
        uint256 id = liveListings[listingIdx % liveListings.length];
        ArciveMarketplace.Listing memory l;
        try market.getListing(id) returns (ArciveMarketplace.Listing memory got) {
            l = got;
        } catch {
            return;
        }
        if (!l.active) return;
        vm.prank(l.seller);
        market.deactivateListing(id);
    }
}

contract ArciveMarketplaceInvariantTest is StdInvariant, Test {
    ArciveMarketplace internal market;
    MarketplaceHandler internal handler;
    address internal owner = address(0xA11CE);
    address internal fee = address(0xFEE);

    function setUp() public {
        market = new ArciveMarketplace(owner, fee, 250);
        handler = new MarketplaceHandler(market, fee);
        bytes4[] memory selectors = new bytes4[](4);
        selectors[0] = MarketplaceHandler.createListing.selector;
        selectors[1] = MarketplaceHandler.purchase.selector;
        selectors[2] = MarketplaceHandler.updateListing.selector;
        selectors[3] = MarketplaceHandler.deactivateListing.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
        targetContract(address(handler));
    }

    /// @notice The marketplace never retains funds between transactions.
    function invariant_NoResidualBalance() public view {
        assertEq(address(market).balance, 0, "marketplace must hold no funds");
    }

    /// @notice Purchase count views agree with the stored nextPurchaseId.
    function invariant_PurchaseCountMatchesId() public view {
        uint256 total = market.nextPurchaseId();
        // Sum buyer-indexed counts across the handler's buyer set.
        uint256 sum;
        for (uint256 i = 0; i < 4; ++i) {
            // forge-lint: disable-next-line(unsafe-typecast) i is bounded by the 4-step loop.
            sum += market.buyerPurchaseCount(address(uint160(0xB000 + i + 1)));
        }
        assertEq(sum, total, "per-buyer counts must sum to total");
    }
}
