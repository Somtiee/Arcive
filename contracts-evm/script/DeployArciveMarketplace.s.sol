// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {ArciveMarketplace} from "../src/ArciveMarketplace.sol";

/**
 * @notice Deploys ArciveMarketplace. Testnet-first.
 *
 * Usage (Testnet):
 *   forge script script/DeployArciveMarketplace.s.sol \
 *     --rpc-url arc_testnet --broadcast --slow --private-key $DEPLOYER_PRIVATE_KEY
 *
 * Mainnet deploys MUST be explicitly authorised by the user. Never run with --broadcast on
 * arc_mainnet without that authorisation (the brief requires this).
 *
 * Reads from env:
 *   DEPLOYER_PRIVATE_KEY            (passed via --private-key; this script does not read it)
 *   MARKETPLACE_FEE_RECIPIENT       Treasury (default: broadcaster)
 *   MARKETPLACE_FEE_BPS             Protocol fee in bps, capped at 500 (default: 0)
 */
contract DeployArciveMarketplace is Script {
    function run() external returns (ArciveMarketplace market) {
        uint256 feeBps = vm.envOr("MARKETPLACE_FEE_BPS", uint256(0));
        require(feeBps <= 500, "fee bps > 500");

        vm.startBroadcast();
        address broadcaster = msg.sender;
        address feeRecipient = vm.envOr("MARKETPLACE_FEE_RECIPIENT", broadcaster);

        // forge-lint: disable-next-line(unsafe-typecast) feeBps <= 500, checked above.
        market = new ArciveMarketplace(broadcaster, feeRecipient, uint16(feeBps));
        vm.stopBroadcast();

        console.log("ArciveMarketplace deployed at:", address(market));
        console.log("Owner:", broadcaster);
        console.log("Fee recipient:", feeRecipient);
        console.log("Protocol fee bps:", feeBps);
        console.log("Chain id:", block.chainid);
    }
}
