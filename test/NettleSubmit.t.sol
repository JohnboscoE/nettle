// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {Nettle} from "../src/Nettle.sol";
import {NettleFixture} from "./helpers/NettleFixture.sol";

contract NettleSubmitTest is NettleFixture {
    function _cycle(uint256 n) internal pure returns (uint64[][] memory m) {
        m = new uint64[][](n);
        for (uint256 i = 0; i < n; i++) m[i] = new uint64[](n);
        m[0][1] = 100e6; // A -> B
        m[1][2] = 100e6; // B -> C
        m[2][0] = 100e6; // C -> A
    }

    function _zeros(uint256 n) internal pure returns (uint64[] memory v) {
        v = new uint64[](n);
    }

    function test_submitRow_accumulates() public {
        uint256 r = _openRound(5, false);
        _submitMatrix(r, _cycle(5));
        assertEq(decryptPublic(nettle.exposeOwes(r, desks[0])), 100e6);
        assertEq(decryptPublic(nettle.exposeOwed(r, desks[0])), 100e6);
        assertEq(decryptPublic(nettle.exposeOwes(r, desks[3])), 0);
        assertEq(decryptPublic(nettle.exposeOwed(r, desks[3])), 0);
        assertEq(decryptPublic(nettle.exposeDebtorClaim(r, desks[0], desks[1])), 100e6);
        assertEq(decryptPublic(nettle.exposeCreditorClaim(r, desks[0], desks[1])), 100e6);
    }

    function test_submitRow_totalGross() public {
        uint256 r = _openRound(5, true);
        _submitMatrix(r, _cycle(5));
        assertEq(decryptPublic(nettle.exposeTotalGross(r)), 300e6);
    }

    function test_submitRow_clampsAboveMax() public {
        uint256 r = _openRound(4, false);
        uint64[] memory v = _zeros(4);
        v[1] = 2e15;
        _submitAs(r, desks[0], v, true);
        assertEq(decryptPublic(nettle.exposeDebtorClaim(r, desks[0], desks[1])), 1e15);
        assertEq(decryptPublic(nettle.exposeOwes(r, desks[0])), 1e15);
    }

    function test_submitRow_rejectsWrongLength() public {
        uint256 r = _openRound(4, false);
        (externalEuint64[] memory encs, bytes memory proof) = _encRow(_zeros(3), desks[0]);
        vm.prank(desks[0]);
        vm.expectRevert(Nettle.RowLengthMismatch.selector);
        nettle.submitRow(r, encs, proof, true);
    }

    function test_submitRow_once() public {
        uint256 r = _openRound(4, false);
        _submitAs(r, desks[0], _zeros(4), true);
        _submitAs(r, desks[0], _zeros(4), false); // other side is fine
        (externalEuint64[] memory encs, bytes memory proof) = _encRow(_zeros(4), desks[0]);
        vm.prank(desks[0]);
        vm.expectRevert(Nettle.AlreadyDone.selector);
        nettle.submitRow(r, encs, proof, true);
        vm.prank(desks[0]);
        vm.expectRevert(Nettle.AlreadyDone.selector);
        nettle.submitRow(r, encs, proof, false);
    }

    function test_submitRow_nonMember() public {
        uint256 r = _openRound(4, false);
        (externalEuint64[] memory encs, bytes memory proof) = _encRow(_zeros(4), desks[6]);
        vm.prank(desks[6]);
        vm.expectRevert(Nettle.NotMember.selector);
        nettle.submitRow(r, encs, proof, true);
    }

    function test_submitRow_wrongPhase() public {
        uint256 r = nettle.createRound(_members(4), false, WINDOW);
        (externalEuint64[] memory encs, bytes memory proof) = _encRow(_zeros(4), desks[0]);
        vm.prank(desks[0]);
        vm.expectRevert(abi.encodeWithSelector(Nettle.WrongPhase.selector, Nettle.Phase.Submitting, Nettle.Phase.Proposed));
        nettle.submitRow(r, encs, proof, true);
    }

    function test_submitRow_revertsOnForeignProof() public {
        uint256 r = _openRound(4, false);
        uint64[] memory v = _zeros(4);
        v[2] = 5e6;
        (externalEuint64[] memory encs, bytes memory proof) = _encRow(v, desks[1]); // B's row
        vm.prank(desks[0]); // sent by A
        vm.expectRevert();
        nettle.submitRow(r, encs, proof, true);
        // A can still submit afterwards: no state change from the failed call
        _submitAs(r, desks[0], _zeros(4), true);
        assertEq(decryptPublic(nettle.exposeOwes(r, desks[0])), 0);
    }

    function test_lastRowStartsReconciling() public {
        uint256 r = _openRound(4, false);
        uint64[][] memory m = new uint64[][](4);
        for (uint256 i = 0; i < 4; i++) m[i] = new uint64[](4);
        for (uint256 i = 0; i < 4; i++) {
            _submitAs(r, desks[i], m[i], true);
            _submitAs(r, desks[i], m[i], false);
            if (i < 3) assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Submitting));
        }
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Reconciling));
    }

    function test_submitRow_eventHasNoCounterparty() public {
        uint256 r = _openRound(4, true);
        uint64[][] memory m = _cycle(4);
        vm.recordLogs();
        _submitMatrix(r, m);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 seen;
        for (uint256 i = 0; i < logs.length; i++) {
            if (logs[i].emitter != address(nettle)) continue;
            bytes32 t = logs[i].topics[0];
            assertTrue(t == Nettle.RowSubmitted.selector || t == Nettle.PhaseChanged.selector, "unexpected event");
            if (t == Nettle.RowSubmitted.selector) {
                assertEq(logs[i].topics.length, 3); // sig, r, member
                assertEq(logs[i].data.length, 32); // isDebtorRow only
                seen++;
            }
        }
        assertEq(seen, 8);
    }
}
