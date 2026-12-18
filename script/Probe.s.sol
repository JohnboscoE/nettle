// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {OpProbe} from "../src/probe/OpProbe.sol";

/// @notice Day-1 chain-97 probe. Deploys OpProbe and makes only calls that are expected to SUCCEED
/// (chainMin(10), chainMin(20), fanAdd(10), fanAdd(40), opEq, opMinScalar), so the forge --broadcast simulation
/// does not abort on a reverting transaction. fanAdd(40) runs on a second fresh OpProbe: handles are deterministic and
/// ACL/storage persist per probe, so reusing one probe would make fanAdd(40) rewrite fanAdd(10)'s slots and read low.
/// Run (human, funded DEPLOYER_PK):
///   forge script script/Probe.s.sol:ProbeScript --rpc-url $BSC_TESTNET_RPC --broadcast
/// Then read `gasUsed` per transaction from broadcast/Probe.s.sol/97/run-latest.json (see docs/costs.md).
contract ProbeScript is Script {
    function run() external {
        uint256 pk = vm.envUint("DEPLOYER_PK");
        vm.startBroadcast(pk);

        OpProbe probe = new OpProbe();
        console2.log("OpProbe:", address(probe));

        probe.chainMin(10);
        probe.chainMin(20);
        probe.fanAdd(10);

        OpProbe fresh = new OpProbe();
        console2.log("OpProbe (fresh, for fanAdd(40)):", address(fresh));
        fresh.fanAdd(40);

        probe.opEq();
        probe.opMinScalar();

        vm.stopBroadcast();
    }
}

/// @notice Separate, over-limit demonstration: chainMin(40) is expected to exceed the 5,000,000 HCU depth limit
/// (local ceiling is k=22) and REVERT on chain 97. A normal --broadcast would abort in its pre-flight simulation on the
/// revert, so this must be run with --skip-simulation and an explicit gas limit. Expected result: a mined transaction
/// with status 0 (not yet observed on chain 97; if it is not mined, the node rejected it at estimation instead).
///   export PROBE_ADDRESS=0x...   # OpProbe printed by ProbeScript
///   forge script script/Probe.s.sol:ProbeOverLimit --rpc-url $BSC_TESTNET_RPC --broadcast --skip-simulation --gas-limit 12000000
contract ProbeOverLimit is Script {
    function run() external {
        uint256 pk = vm.envUint("DEPLOYER_PK");
        OpProbe probe = OpProbe(vm.envAddress("PROBE_ADDRESS"));
        vm.startBroadcast(pk);
        probe.chainMin(40);
        vm.stopBroadcast();
    }
}
