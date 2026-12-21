// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {TestUSD} from "../src/TestUSD.sol";
import {Nettle} from "../src/Nettle.sol";

/// @notice Deploys TestUSD, then Nettle(token), on BSC testnet.
///   forge script script/Deploy.s.sol --rpc-url $BSC_TESTNET_RPC --broadcast --slow
contract DeployScript is Script {
    function run() external {
        vm.startBroadcast(vm.envUint("DEPLOYER_PK"));
        TestUSD token = new TestUSD();
        Nettle nettle = new Nettle(IERC7984(address(token)));
        vm.stopBroadcast();
        console2.log("TestUSD:", address(token));
        console2.log("Nettle:", address(nettle));
    }
}
