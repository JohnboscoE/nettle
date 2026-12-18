// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {OpProbe} from "../src/probe/OpProbe.sol";

/// @notice Day-1 chain-97 probe. Deploys OpProbe and runs chainMin(10), chainMin(40), fanAdd(10), fanAdd(40).
/// chainMin(40) is expected to REVERT on chain 97 if the HCU depth limit matches the local stack (ceiling k=22), so the
/// calls run through low-level `call` with an explicit gas limit: a revert is recorded in the broadcast receipts (status 0)
/// instead of aborting the script at simulation.
/// Run (human, funded DEPLOYER_PK):
///   forge script script/Probe.s.sol --rpc-url $BSC_TESTNET_RPC --broadcast
/// Then read `gasUsed` per transaction from broadcast/Probe.s.sol/97/run-latest.json (see docs/costs.md).
contract ProbeScript is Script {
    uint256 internal constant CALL_GAS = 12_000_000;

    function run() external {
        uint256 pk = vm.envUint("DEPLOYER_PK");
        vm.startBroadcast(pk);

        OpProbe probe = new OpProbe();
        console2.log("OpProbe:", address(probe));

        _call(address(probe), abi.encodeCall(OpProbe.chainMin, (10)), "chainMin(10)");
        _call(address(probe), abi.encodeCall(OpProbe.chainMin, (40)), "chainMin(40)");
        _call(address(probe), abi.encodeCall(OpProbe.fanAdd, (10)), "fanAdd(10)");
        _call(address(probe), abi.encodeCall(OpProbe.fanAdd, (40)), "fanAdd(40)");

        vm.stopBroadcast();
    }

    function _call(address target, bytes memory data, string memory label) internal {
        (bool ok,) = target.call{gas: CALL_GAS}(data);
        console2.log(label, ok ? "ok (simulated)" : "reverted (simulated)");
    }
}
