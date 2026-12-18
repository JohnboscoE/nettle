// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {EncryptedInput, LibEncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {Nettle} from "../src/Nettle.sol";
import {NettleFixture} from "./helpers/NettleFixture.sol";

contract NettleSettleTest is NettleFixture {
    using LibEncryptedInput for EncryptedInput;

    uint64 internal constant START = 1_000_000e6;

    function _zero(uint256 n) internal pure returns (uint64[][] memory m) {
        m = new uint64[][](n);
        for (uint256 i = 0; i < n; i++) m[i] = new uint64[](n);
    }

    /// desk i moves its whole balance to `to` (encrypted for the token).
    function _drain(uint256 i, address to) internal {
        TypedValue[] memory tv = new TypedValue[](1);
        tv[0] = tvUint64(START);
        EncryptedInput memory e = encryptValues(tv, address(token), desks[i]);
        vm.prank(desks[i]);
        token.confidentialTransfer(to, e.externalEuint64At(0), e.inputProof());
    }

    function _pick(uint256 r, uint256 n) internal returns (uint256 debtor) {
        debtor = type(uint256).max;
        for (uint256 i = 0; i < n; i++) {
            (uint64 d,) = _netOf(r, i);
            if (d > 0) return i;
        }
    }

    function test_settle_conservesValue() public {
        uint256 r = _runToPayingIn(_demoMatrix(), false);
        uint64[5] memory before_;
        uint64[5] memory d;
        uint64[5] memory c;
        for (uint256 i = 0; i < 5; i++) {
            before_[i] = _balanceOf(i);
            (d[i], c[i]) = _netOf(r, i);
        }
        _settleAll(r);
        for (uint256 i = 0; i < 5; i++) {
            assertEq(_balanceOf(i), before_[i] - d[i] + c[i]);
        }
        assertEq(_poolBalance(), 0);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Settled));
    }

    function test_settle_uniformTransferPattern() public {
        uint256 r = _runToPayingIn(_demoMatrix(), false);
        vm.recordLogs();
        _settleAll(r);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes32 sig = keccak256("ConfidentialTransfer(address,address,bytes32)");
        uint256[5] memory ins;
        uint256[5] memory outs;
        for (uint256 k = 0; k < logs.length; k++) {
            if (logs[k].emitter != address(token) || logs[k].topics[0] != sig) continue;
            address from = address(uint160(uint256(logs[k].topics[1])));
            address to = address(uint160(uint256(logs[k].topics[2])));
            for (uint256 i = 0; i < 5; i++) {
                if (to == address(nettle) && from == desks[i]) ins[i]++;
                else if (from == address(nettle) && to == desks[i]) outs[i]++;
            }
        }
        for (uint256 i = 0; i < 5; i++) {
            assertEq(ins[i], 1);
            assertEq(outs[i], 1);
        }
    }

    function test_shortFundedDebtor_unwinds() public {
        uint256 r = _runToPayingIn(_demoMatrix(), false);
        uint256 debtor = _pick(r, 5);
        assertTrue(debtor != type(uint256).max);
        uint64[5] memory before_;
        for (uint256 i = 0; i < 5; i++) before_[i] = _balanceOf(i);
        _drain(debtor, makeAddr("sink"));
        _payInAll(r);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.PaymentRevealPending));
        _finalizePayIn(r);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Refunding));
        vm.expectRevert(abi.encodeWithSelector(Nettle.WrongPhase.selector, Nettle.Phase.PayingOut, Nettle.Phase.Refunding));
        nettle.payOut(r, desks[0]);
        _refundAll(r);
        for (uint256 i = 0; i < 5; i++) {
            assertEq(_balanceOf(i), i == debtor ? 0 : before_[i]);
        }
        assertEq(_poolBalance(), 0);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Unwound));
    }

    function test_expiredOperator_refundsPaidMembers() public {
        uint256 r = _runToPayingIn(_demoMatrix(), false);
        // desk 2's operator approval expires shortly
        vm.prank(desks[2]);
        token.setOperator(address(nettle), uint48(block.timestamp + 1));
        vm.warp(block.timestamp + 2);
        uint64[5] memory before_;
        for (uint256 i = 0; i < 5; i++) before_[i] = _balanceOf(i);
        // the others pay in; desk 2's payIn reverts
        for (uint256 i = 0; i < 5; i++) {
            if (i == 2) continue;
            nettle.payIn(r, desks[i]);
        }
        vm.expectRevert();
        nettle.payIn(r, desks[2]);
        vm.warp(nettle.deadlineOf(r) + 1);
        nettle.expire(r);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Refunding));
        vm.expectRevert(Nettle.NotPaidIn.selector);
        nettle.refund(r, desks[2]); // never paid in
        vm.expectRevert(Nettle.NotPaidIn.selector);
        nettle.refund(r, desks[7]); // non-member
        for (uint256 i = 0; i < 5; i++) {
            if (i == 2) continue;
            nettle.refund(r, desks[i]);
        }
        for (uint256 i = 0; i < 5; i++) assertEq(_balanceOf(i), before_[i]);
        assertEq(_poolBalance(), 0);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Unwound));
    }

    function test_concurrentRounds_isolatedPool() public {
        // round 1: settles. round 2 (same 4 desks): one debtor short-funded -> unwinds.
        uint64[][] memory m1 = _zero(4);
        m1[0][1] = 300e6;
        m1[1][2] = 100e6; // net: d0 owes 300, d1 +200, d2 +100... computed via _netOf
        uint256 r1 = _runToPayingIn(m1, false);
        uint64[][] memory m2 = _zero(4);
        m2[3][0] = 500e6;
        m2[0][2] = 50e6;
        uint256 r2 = _runToPayingIn(m2, false);

        uint64[4] memory before_;
        uint64[4] memory d1;
        uint64[4] memory c1;
        for (uint256 i = 0; i < 4; i++) {
            before_[i] = _balanceOf(i);
            (d1[i], c1[i]) = _netOf(r1, i);
        }
        // r1 pays in fully; r2 pays in for everyone but desk 3's funds are gone by then
        _payInAll(r1);
        _finalizePayIn(r1);
        // desk 3 (debtor in r2) drains what it has left
        _drain(3, makeAddr("sink"));
        _payInAll(r2);
        _finalizePayIn(r2);
        assertEq(uint8(nettle.phaseOf(r2)), uint8(Nettle.Phase.Refunding));
        _payOutAll(r1);
        _refundAll(r2);
        assertEq(uint8(nettle.phaseOf(r1)), uint8(Nettle.Phase.Settled));
        assertEq(uint8(nettle.phaseOf(r2)), uint8(Nettle.Phase.Unwound));
        for (uint256 i = 0; i < 4; i++) {
            // desk 3 lost everything to the sink, so its r1 pay-in and r2 pay-in are both subject
            // to the drain order; check the others exactly: r1 arithmetic only.
            if (i == 3) continue;
            assertEq(_balanceOf(i), before_[i] - d1[i] + c1[i]);
        }
        assertEq(_poolBalance(), 0);
    }

    function test_payIn_once() public {
        uint256 r = _runToPayingIn(_demoMatrix(), false);
        nettle.payIn(r, desks[0]);
        vm.expectRevert(Nettle.AlreadyDone.selector);
        nettle.payIn(r, desks[0]);
        vm.expectRevert(Nettle.NotMember.selector);
        nettle.payIn(r, desks[7]);
        vm.expectRevert(Nettle.UnknownRound.selector);
        nettle.payIn(99, desks[0]);
    }

    function test_payOut_wrongPhase() public {
        uint256 r = _runToPayingIn(_demoMatrix(), false);
        vm.expectRevert(abi.encodeWithSelector(Nettle.WrongPhase.selector, Nettle.Phase.PayingOut, Nettle.Phase.PayingIn));
        nettle.payOut(r, desks[0]);
        vm.expectRevert(abi.encodeWithSelector(Nettle.WrongPhase.selector, Nettle.Phase.Refunding, Nettle.Phase.PayingIn));
        nettle.refund(r, desks[0]);
        vm.expectRevert(abi.encodeWithSelector(Nettle.WrongPhase.selector, Nettle.Phase.PaymentRevealPending, Nettle.Phase.PayingIn));
        nettle.finalizePayIn(r, true, "");
    }

    function test_payOut_once() public {
        uint256 r = _runToPayingIn(_demoMatrix(), false);
        _payInAll(r);
        _finalizePayIn(r);
        nettle.payOut(r, desks[0]);
        vm.expectRevert(Nettle.AlreadyDone.selector);
        nettle.payOut(r, desks[0]);
    }

    function test_refund_once() public {
        uint256 r = _runToPayingIn(_demoMatrix(), false);
        nettle.payIn(r, desks[0]);
        nettle.payIn(r, desks[1]);
        vm.warp(nettle.deadlineOf(r) + 1);
        nettle.expire(r);
        nettle.refund(r, desks[0]);
        vm.expectRevert(Nettle.AlreadyDone.selector);
        nettle.refund(r, desks[0]);
        nettle.refund(r, desks[1]);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Unwound));
    }

    function test_finalizePayIn_wrongClearValueReverts() public {
        uint256 r = _runToPayingIn(_demoMatrix(), false);
        _payInAll(r);
        (bool clear, bytes memory proof) = decryptPublicWithSignatures(nettle.allPaidOf(r));
        assertTrue(clear);
        vm.expectRevert();
        nettle.finalizePayIn(r, !clear, proof);
    }
}
