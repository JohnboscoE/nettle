// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {console2} from "forge-std/console2.sol";
import {externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {NettleFixture} from "./helpers/NettleFixture.sol";

/// Gas budgets for the five hot functions (the two finalize calls are measured for docs/costs.md only). Each figure is
/// `vm.lastCallGas().gasTotalUsed` of one top-level call, which is its own transaction under `isolate = true`.
/// It agrees with a gasleft() delta to within 0.1%, but unlike gasleft() it also works for the finalize calls
/// (a gasleft() delta reads 0 there, as does vm.startSnapshotGas, because the host signature check meters outside
/// the caller). vm.startSnapshotGas was otherwise avoided: it writes snapshots/*.json into the repo.
///
/// Worst case is measured: publishTotals = true, and each figure is the MAX over all members of the round.
contract NettleCostTest is NettleFixture {
    uint256 internal constant TX_GAS_CAP = 16_777_216;
    uint256 internal constant LIMIT_70 = (TX_GAS_CAP * 70) / 100;

    // Budgets = 1.2 x the n = 5 measurement (submitRow 1,008,839; reconcileRow 811,351; computeNet 510,560;
    // payIn 612,621; payOut 462,755; docs/costs.md). submitRow and reconcileRow are O(n): the budget at n members
    // is BUDGET_*_N5 * n / 5. computeNet, payIn and payOut do not depend on n (measured flat from n=4 to n=8).
    uint256 internal constant BUDGET_SUBMIT_ROW_N5 = 1_210_607;
    uint256 internal constant BUDGET_RECONCILE_ROW_N5 = 973_622;
    uint256 internal constant BUDGET_COMPUTE_NET = 612_672;
    uint256 internal constant BUDGET_PAY_IN = 735_146;
    uint256 internal constant BUDGET_PAY_OUT = 555_306;

    struct Costs {
        uint256 submitRow;
        uint256 reconcileRow;
        uint256 finalizeReconciliation;
        uint256 computeNet;
        uint256 payIn;
        uint256 finalizePayIn;
        uint256 payOut;
    }

    /// Gas of the most recent top-level call (its own transaction under isolate = true).
    function _gas() private view returns (uint256) {
        return vm.lastCallGas().gasTotalUsed;
    }

    function _max(uint256 a, uint256 b) private pure returns (uint256) {
        return a > b ? a : b;
    }

    /// Ring matrix with a few chords so every member is both debtor and creditor; entries fixed so cost is stable.
    function _matrix(uint256 n) internal pure returns (uint64[][] memory m) {
        m = new uint64[][](n);
        for (uint256 i = 0; i < n; i++) m[i] = new uint64[](n);
        for (uint256 i = 0; i < n; i++) {
            m[i][(i + 1) % n] = 800_000e6;
            m[i][(i + 2) % n] = uint64(10_000e6 * (i + 1));
        }
    }

    function _measure(uint256 n) internal returns (Costs memory c) {
        uint256 r = _openRound(n, true);
        uint64[][] memory m = _matrix(n);
        for (uint256 i = 0; i < n; i++) {
            uint64[] memory drow = new uint64[](n);
            uint64[] memory crow = new uint64[](n);
            for (uint256 j = 0; j < n; j++) {
                drow[j] = m[i][j];
                crow[j] = m[j][i];
            }
            c.submitRow = _max(c.submitRow, _submitMeasured(r, i, drow, true));
            c.submitRow = _max(c.submitRow, _submitMeasured(r, i, crow, false));
        }
        for (uint256 i = 0; i < n; i++) {
            nettle.reconcileRow(r, desks[i]);
            c.reconcileRow = _max(c.reconcileRow, _gas());
        }
        (bool clear, bytes memory proof) = decryptPublicWithSignatures(nettle.allMatchedOf(r));
        nettle.finalizeReconciliation(r, clear, proof);
        c.finalizeReconciliation = _gas();
        for (uint256 i = 0; i < n; i++) {
            nettle.computeNet(r, desks[i]);
            c.computeNet = _max(c.computeNet, _gas());
        }
        for (uint256 i = 0; i < n; i++) {
            nettle.payIn(r, desks[i]);
            c.payIn = _max(c.payIn, _gas());
        }
        (clear, proof) = decryptPublicWithSignatures(nettle.allPaidOf(r));
        nettle.finalizePayIn(r, clear, proof);
        c.finalizePayIn = _gas();
        for (uint256 i = 0; i < n; i++) {
            nettle.payOut(r, desks[i]);
            c.payOut = _max(c.payOut, _gas());
        }
    }

    function _submitMeasured(uint256 r, uint256 i, uint64[] memory vals, bool debtorRow) internal returns (uint256 used) {
        (externalEuint64[] memory encs, bytes memory proof) = _encRow(vals, desks[i]); // outside the window
        vm.prank(desks[i]);
        nettle.submitRow(r, encs, proof, debtorRow);
        used = _gas();
    }

    function _check(uint256 n, string memory label) internal {
        Costs memory c = _measure(n);
        console2.log(label);
        console2.log("submitRow", c.submitRow);
        console2.log("reconcileRow", c.reconcileRow);
        console2.log("finalizeReconciliation", c.finalizeReconciliation);
        console2.log("computeNet", c.computeNet);
        console2.log("payIn", c.payIn);
        console2.log("finalizePayIn", c.finalizePayIn);
        console2.log("payOut", c.payOut);

        assertLe(c.submitRow, (BUDGET_SUBMIT_ROW_N5 * n) / 5, "submitRow budget");
        assertLe(c.reconcileRow, (BUDGET_RECONCILE_ROW_N5 * n) / 5, "reconcileRow budget");
        assertLe(c.computeNet, BUDGET_COMPUTE_NET, "computeNet budget");
        assertLe(c.payIn, BUDGET_PAY_IN, "payIn budget");
        assertLe(c.payOut, BUDGET_PAY_OUT, "payOut budget");

        assertLe(c.submitRow, LIMIT_70, "submitRow > 70% of tx cap");
        assertLe(c.reconcileRow, LIMIT_70, "reconcileRow > 70% of tx cap");
        assertLe(c.finalizeReconciliation, LIMIT_70, "finalizeReconciliation > 70% of tx cap");
        assertLe(c.computeNet, LIMIT_70, "computeNet > 70% of tx cap");
        assertLe(c.payIn, LIMIT_70, "payIn > 70% of tx cap");
        assertLe(c.finalizePayIn, LIMIT_70, "finalizePayIn > 70% of tx cap");
        assertLe(c.payOut, LIMIT_70, "payOut > 70% of tx cap");
    }

    function test_costs_n4() public {
        _check(4, "n=4");
    }

    function test_costs_n5() public {
        _check(5, "n=5");
    }

    function test_costs_n8() public {
        _check(8, "n=8");
    }
}
