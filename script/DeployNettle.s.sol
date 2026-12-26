// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {Nettle} from "../src/Nettle.sol";

/// @notice Deploys Nettle against an existing ERC-7984 token, e.g. the hackathon's cUSDCMock on BSC testnet.
///   TOKEN=0xbD875FBC6048461f703691793049Da082CeF9e78 forge script script/DeployNettle.s.sol \
///     --rpc-url $BSC_TESTNET_RPC --broadcast --slow --with-gas-price 100000000
contract DeployNettleScript is Script {
    function run() external {
        IERC7984 token = IERC7984(vm.envAddress("TOKEN"));
        vm.startBroadcast(vm.envUint("DEPLOYER_PK"));
        Nettle nettle = new Nettle(token);
        vm.stopBroadcast();
        console2.log("token:", address(token));
        console2.log("Nettle:", address(nettle));
    }
}
