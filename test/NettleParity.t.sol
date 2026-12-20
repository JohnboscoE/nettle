// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {NettleFixture} from "./helpers/NettleFixture.sol";

/// Parity between the Python sim (sim/nettle_sim.py via sim/export_vectors.py) and the contract.
/// Every case in test/vectors/sim_vectors.json runs through a real encrypted round (publishTotals = true);
/// each member's decrypted netDebit/netCredit and both public totals must equal the sim's to the unit.
contract NettleParityTest is NettleFixture {
    function test_parity_simVectors() public {
        string memory json = vm.readFile("test/vectors/sim_vectors.json");
        uint256 count = vm.parseJsonUint(json, ".caseCount");
        assertEq(count, 12, "vector file case count");
        for (uint256 c = 0; c < count; c++) {
            _runCase(json, string.concat(".cases[", vm.toString(c), "]"));
        }
    }

    function _runCase(string memory json, string memory p) internal {
        uint256 n = vm.parseJsonUint(json, string.concat(p, ".n"));
        uint64[][] memory m = new uint64[][](n);
        for (uint256 i = 0; i < n; i++) {
            string[] memory row =
                vm.parseJsonStringArray(json, string.concat(p, ".matrix[", vm.toString(i), "]"));
            m[i] = new uint64[](n);
            for (uint256 j = 0; j < n; j++) {
                // entries above uint64 never occur in the vectors; the clamp case uses uint64 max
                m[i][j] = uint64(vm.parseUint(row[j]));
            }
        }
        string[] memory nd = vm.parseJsonStringArray(json, string.concat(p, ".netDebit"));
        string[] memory nc = vm.parseJsonStringArray(json, string.concat(p, ".netCredit"));
        string memory name = vm.parseJsonString(json, string.concat(p, ".name"));

        uint256 r = _runToPayingIn(m, true);
        for (uint256 i = 0; i < n; i++) {
            (uint64 d, uint64 cr) = _netOf(r, i);
            assertEq(d, uint64(vm.parseUint(nd[i])), string.concat(name, ": netDebit ", vm.toString(i)));
            assertEq(cr, uint64(vm.parseUint(nc[i])), string.concat(name, ": netCredit ", vm.toString(i)));
        }
        (euint64 g, euint64 t) = nettle.totalsOf(r);
        assertEq(decryptPublic(g), uint64(vm.parseUint(vm.parseJsonString(json, string.concat(p, ".totalGross")))), string.concat(name, ": totalGross"));
        assertEq(decryptPublic(t), uint64(vm.parseUint(vm.parseJsonString(json, string.concat(p, ".totalNet")))), string.concat(name, ": totalNet"));
    }
}
