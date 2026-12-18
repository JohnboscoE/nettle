// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {Nettle} from "../src/Nettle.sol";
import {NettleFixture} from "./helpers/NettleFixture.sol";

/// Whole-round properties. Verification tests over code that already exists: they are not expected to be
/// RED first; the oracle is plaintext arithmetic on the generated matrix, never the contract's own handles.
contract NettlePropertiesTest is NettleFixture {
    uint64 internal constant MAX_ENTRY = 1e12;

    /// n x n matrix, zero diagonal, about 30% zero entries, others uniform in [1, 1e12].
    function _genMatrix(uint256 n, uint256 seed) internal pure returns (uint64[][] memory m) {
        m = new uint64[][](n);
        for (uint256 i = 0; i < n; i++) {
            m[i] = new uint64[](n);
            for (uint256 j = 0; j < n; j++) {
                if (i == j) continue;
                uint256 h = uint256(keccak256(abi.encode(seed, i, j)));
                if (h % 10 < 3) continue;
                m[i][j] = uint64(1 + (h >> 8) % MAX_ENTRY);
            }
        }
    }

    function _owes(uint64[][] memory m, uint256 i) internal pure returns (uint256 s) {
        for (uint256 j = 0; j < m.length; j++) s += m[i][j];
    }

    function _owed(uint64[][] memory m, uint256 i) internal pure returns (uint256 s) {
        for (uint256 j = 0; j < m.length; j++) s += m[j][i];
    }

    function _zeroMatrix(uint256 n) internal pure returns (uint64[][] memory m) {
        m = new uint64[][](n);
        for (uint256 i = 0; i < n; i++) m[i] = new uint64[](n);
    }

    function testFuzz_netsBalance(uint256 seed, uint8 nRaw) public {
        uint256 n = bound(nRaw, 4, 6);
        uint64[][] memory m = _genMatrix(n, seed);
        uint256 r = _runToPayingIn(m, false);
        uint256 sumDebit;
        uint256 sumCredit;
        for (uint256 i = 0; i < n; i++) {
            (uint64 d, uint64 c) = _netOf(r, i);
            sumDebit += d;
            sumCredit += c;
        }
        assertEq(sumDebit, sumCredit, "sum net debit != sum net credit");
    }

    function testFuzz_netDebitBoundedByOwes(uint256 seed, uint8 nRaw) public {
        uint256 n = bound(nRaw, 4, 6);
        uint64[][] memory m = _genMatrix(n, seed);
        uint256 r = _runToPayingIn(m, false);
        for (uint256 i = 0; i < n; i++) {
            (uint64 d, uint64 c) = _netOf(r, i);
            assertLe(d, _owes(m, i), "netDebit > owes");
            assertLe(c, _owed(m, i), "netCredit > owed");
            // exact against the plaintext oracle, and one side is always zero
            uint256 owes = _owes(m, i);
            uint256 owed = _owed(m, i);
            assertEq(d, owes > owed ? owes - owed : 0, "netDebit");
            assertEq(c, owed > owes ? owed - owes : 0, "netCredit");
        }
    }

    function testFuzz_settlementConserves(uint256 seed, uint8 nRaw) public {
        uint256 n = bound(nRaw, 4, 6);
        uint64[][] memory m = _genMatrix(n, seed);
        // A desk's net debit can reach 5e12 while the fixture mints 1e12; top up so payIn can always succeed
        // (a short desk would correctly unwind the round, which this test does not cover).
        for (uint256 i = 0; i < n; i++) {
            for (uint256 k = 0; k < 5; k++) token.mint(desks[i], uint64(token.MINT_CAP()));
        }
        uint256 r = _runToPayingIn(m, false);
        uint64[6] memory before_;
        for (uint256 i = 0; i < n; i++) before_[i] = _balanceOf(i);
        _settleAll(r);
        int256 sumDelta;
        for (uint256 i = 0; i < n; i++) {
            int256 delta = int256(uint256(_balanceOf(i))) - int256(uint256(before_[i]));
            (uint64 d, uint64 c) = _netOf(r, i);
            assertEq(delta, int256(uint256(c)) - int256(uint256(d)), "delta != credit - debit");
            sumDelta += delta;
        }
        assertEq(sumDelta, 0, "balance deltas do not sum to zero");
        assertEq(_poolBalance(), 0, "pool not empty");
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Settled));
    }

    /// Review focus 5: nobody owes anything.
    function test_allZeroRound_settles() public {
        uint256 n = 5;
        uint256 r = _openRound(n, true);
        _submitMatrix(r, _zeroMatrix(n));
        _reconcileAll(r);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.RevealPending));
        assertTrue(decryptPublic(nettle.allMatchedOf(r)), "all-zero round must reconcile true");
        _finalizeReconciliation(r);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Netting));
        _computeAll(r);

        uint64[5] memory before_;
        for (uint256 i = 0; i < n; i++) {
            (uint64 d, uint64 c) = _netOf(r, i);
            assertEq(d, 0, "net debit must be 0");
            assertEq(c, 0, "net credit must be 0");
            before_[i] = _balanceOf(i);
        }

        vm.recordLogs();
        _settleAll(r);
        Vm.Log[] memory logs = vm.getRecordedLogs();

        // every member transfers an encrypted 0 in and an encrypted 0 out
        bytes32 sig = keccak256("ConfidentialTransfer(address,address,bytes32)");
        uint256[5] memory ins;
        uint256[5] memory outs;
        for (uint256 k = 0; k < logs.length; k++) {
            if (logs[k].emitter != address(token) || logs[k].topics[0] != sig) continue;
            address from = address(uint160(uint256(logs[k].topics[1])));
            address to = address(uint160(uint256(logs[k].topics[2])));
            bytes32 amt = logs[k].topics[3];
            for (uint256 i = 0; i < n; i++) {
                if (from == desks[i] && to == address(nettle)) {
                    ins[i]++;
                    assertEq(decrypt(euint64.wrap(amt), address(token), deskKeys[i]), 0, "payIn amount");
                }
                if (from == address(nettle) && to == desks[i]) {
                    outs[i]++;
                    assertEq(decrypt(euint64.wrap(amt), address(token), deskKeys[i]), 0, "payOut amount");
                }
            }
        }
        for (uint256 i = 0; i < n; i++) {
            assertEq(ins[i], 1, "one transfer in per member");
            assertEq(outs[i], 1, "one transfer out per member");
            assertEq(_balanceOf(i), before_[i], "balance unchanged");
        }
        assertEq(_poolBalance(), 0);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Settled));
    }
}
