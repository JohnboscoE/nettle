// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {ebool} from "encrypted-types/EncryptedTypes.sol";
import {Nettle} from "../src/Nettle.sol";
import {NettleFixture} from "./helpers/NettleFixture.sol";

contract NettleReconcileTest is NettleFixture {
    function _cycle(uint256 n) internal pure returns (uint64[][] memory m) {
        m = new uint64[][](n);
        for (uint256 i = 0; i < n; i++) m[i] = new uint64[](n);
        m[0][1] = 100e6;
        m[1][2] = 100e6;
        m[2][0] = 100e6;
    }

    function test_matchingBooks_reachNetting() public {
        uint256 r = _openRound(5, false);
        _submitMatrix(r, _cycle(5));
        _reconcileAll(r);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.RevealPending));
        _finalizeReconciliation(r);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Netting));
    }

    function test_oneMismatch_fails() public {
        uint256 r = _openRound(4, false);
        // desk1 claims desk0 owes it 100e6 + 1
        _submitMatrixWithCreditorOverride(r, _cycle(4), 0, 1, 100e6 + 1);
        _reconcileAll(r);
        _finalizeReconciliation(r);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Failed));
    }

    function test_reconcile_beforeAllRowsReverts() public {
        uint256 r = _openRound(4, false);
        _submitAs(r, desks[0], new uint64[](4), true);
        vm.expectRevert(abi.encodeWithSelector(Nettle.WrongPhase.selector, Nettle.Phase.Reconciling, Nettle.Phase.Submitting));
        nettle.reconcileRow(r, desks[0]);
    }

    function test_reconcileRow_once() public {
        uint256 r = _openRound(4, false);
        _submitMatrix(r, _cycle(4));
        nettle.reconcileRow(r, desks[0]);
        vm.expectRevert(Nettle.AlreadyDone.selector);
        nettle.reconcileRow(r, desks[0]);
    }

    function test_reconcileRow_rejectsNonMember() public {
        uint256 r = _openRound(4, false);
        _submitMatrix(r, _cycle(4));
        vm.expectRevert(Nettle.NotMember.selector);
        nettle.reconcileRow(r, address(0xBEEF));
    }

    function test_reveal_onlyAfterAllRows() public {
        uint256 r = _openRound(4, false);
        _submitMatrix(r, _cycle(4));
        for (uint256 i = 0; i < 3; i++) nettle.reconcileRow(r, desks[i]);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Reconciling));
        ebool h = nettle.allMatchedOf(r);
        vm.expectPartialRevert(bytes4(0xb7ce73ed)); // CleartextErrorHandleNotAllowedForPublicDecryption
        this.tryDecrypt(h);
    }

    function tryDecrypt(ebool h) external {
        decryptPublicWithSignatures(h);
    }

    function test_finalize_wrongPhaseReverts() public {
        uint256 r = _openRound(4, false);
        _submitMatrix(r, _cycle(4));
        vm.expectRevert(abi.encodeWithSelector(Nettle.WrongPhase.selector, Nettle.Phase.RevealPending, Nettle.Phase.Reconciling));
        nettle.finalizeReconciliation(r, true, hex"");
    }

    function test_finalize_twiceReverts() public {
        uint256 r = _openRound(4, false);
        _submitMatrix(r, _cycle(4));
        _reconcileAll(r);
        (bool clear, bytes memory proof) = decryptPublicWithSignatures(nettle.allMatchedOf(r));
        nettle.finalizeReconciliation(r, clear, proof);
        vm.expectRevert(abi.encodeWithSelector(Nettle.WrongPhase.selector, Nettle.Phase.RevealPending, Nettle.Phase.Netting));
        nettle.finalizeReconciliation(r, clear, proof);
    }

    function test_finalize_badProofReverts() public {
        uint256 r = _openRound(4, false);
        _submitMatrix(r, _cycle(4));
        _reconcileAll(r);
        vm.expectRevert(abi.encodeWithSignature("KMSZeroSignature()"));
        nettle.finalizeReconciliation(r, true, hex"00");
    }

    function test_finalize_flippedCleartextReverts() public {
        uint256 r = _openRound(4, false);
        _submitMatrix(r, _cycle(4));
        _reconcileAll(r);
        (bool clear, bytes memory proof) = decryptPublicWithSignatures(nettle.allMatchedOf(r));
        assertTrue(clear);
        vm.expectPartialRevert(bytes4(keccak256("KMSInvalidSigner(address)")));
        nettle.finalizeReconciliation(r, false, proof);
    }

    function test_pairBit_readableByPairOnly() public {
        uint256 r = _openRound(4, false);
        _submitMatrix(r, _cycle(4));
        _reconcileAll(r);
        ebool h = nettle.pairMatchOf(r, desks[0], desks[1]);
        assertTrue(this.userDecrypt(h, deskKeys[0]));
        assertTrue(this.userDecrypt(h, deskKeys[1]));
        vm.expectRevert(); // reader not ACL-allowed; forge raises a library-specific error
        this.userDecrypt(h, deskKeys[2]);
        // never public
        vm.expectPartialRevert(bytes4(0xb7ce73ed));
        this.tryDecrypt(h);
    }

    function userDecrypt(ebool h, uint256 key) external returns (bool) {
        return decrypt(h, address(nettle), key);
    }

    function test_clampedEntriesStillMatch() public {
        uint256 r = _openRound(4, false);
        uint64[][] memory m = _cycle(4);
        m[0][1] = 2e15;
        _submitMatrix(r, m);
        _reconcileAll(r);
        _finalizeReconciliation(r);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Netting));
    }
}
