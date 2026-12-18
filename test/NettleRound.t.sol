// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Nettle} from "../src/Nettle.sol";
import {NettleFixture} from "./helpers/NettleFixture.sol";

contract NettleRoundTest is NettleFixture {
    function test_createRound_rejectsTooFew() public {
        vm.expectRevert(Nettle.BadMemberCount.selector);
        nettle.createRound(_members(3), false, WINDOW);
    }

    function test_createRound_rejectsTooMany() public {
        uint256 n = nettle.MAX_MEMBERS() + 1;
        address[] memory m = new address[](n);
        for (uint256 i = 0; i < n; i++) m[i] = makeAddr(string.concat("x", vm.toString(i)));
        vm.expectRevert(Nettle.BadMemberCount.selector);
        nettle.createRound(m, false, WINDOW);
    }

    function test_createRound_rejectsDuplicate() public {
        address[] memory m = _members(4);
        m[3] = m[0];
        vm.expectRevert(Nettle.DuplicateMember.selector);
        nettle.createRound(m, false, WINDOW);
    }

    function test_createRound_rejectsZeroAddress() public {
        address[] memory m = _members(4);
        m[2] = address(0);
        vm.expectRevert(Nettle.ZeroAddress.selector);
        nettle.createRound(m, false, WINDOW);
    }

    function test_accept_onlyMembers() public {
        uint256 r = nettle.createRound(_members(4), false, WINDOW);
        vm.prank(desks[5]);
        vm.expectRevert(Nettle.NotMember.selector);
        nettle.accept(r);
    }

    function test_accept_once() public {
        uint256 r = nettle.createRound(_members(4), false, WINDOW);
        vm.prank(desks[0]);
        nettle.accept(r);
        vm.prank(desks[0]);
        vm.expectRevert(Nettle.AlreadyDone.selector);
        nettle.accept(r);
    }

    function test_lastAcceptOpensSubmission() public {
        uint256 r = nettle.createRound(_members(4), true, WINDOW);
        for (uint256 i = 0; i < 4; i++) {
            assertTrue(nettle.phaseOf(r) == Nettle.Phase.Proposed);
            vm.prank(desks[i]);
            nettle.accept(r);
        }
        assertTrue(nettle.phaseOf(r) == Nettle.Phase.Submitting);
    }

    function test_openRoundHelper() public {
        uint256 r = _openRound(5, false);
        assertTrue(nettle.phaseOf(r) == Nettle.Phase.Submitting);
        assertEq(nettle.membersOf(r).length, 5);
        assertEq(nettle.operatorOf(r), address(this));
    }

    function test_operatorMayBeMember() public {
        address[] memory m = _members(4);
        vm.prank(desks[0]);
        uint256 r = nettle.createRound(m, false, WINDOW);
        assertEq(nettle.operatorOf(r), desks[0]);
        for (uint256 i = 0; i < 4; i++) {
            vm.prank(desks[i]);
            nettle.accept(r);
        }
        assertTrue(nettle.phaseOf(r) == Nettle.Phase.Submitting);
    }

    function test_expire_beforeDeadlineReverts() public {
        uint256 r = nettle.createRound(_members(4), false, WINDOW);
        vm.warp(nettle.deadlineOf(r));
        vm.expectRevert(Nettle.DeadlineNotPassed.selector);
        nettle.expire(r);
    }

    function test_expire_terminalPhaseRevertsNotExpirableBeforeDeadline() public {
        uint256 r = nettle.createRound(_members(4), false, WINDOW);
        nettle.forcePhase(r, Nettle.Phase.Settled);
        assertLe(block.timestamp, nettle.deadlineOf(r));
        vm.expectRevert(Nettle.NotExpirable.selector);
        nettle.expire(r);
        uint256 r2 = nettle.createRound(_members(4), false, WINDOW);
        nettle.forcePhase(r2, Nettle.Phase.Failed);
        vm.expectRevert(Nettle.NotExpirable.selector);
        nettle.expire(r2);
    }

    function test_roundCount() public {
        assertEq(nettle.roundCount(), 0);
        nettle.createRound(_members(4), false, WINDOW);
        nettle.createRound(_members(4), false, WINDOW);
        assertEq(nettle.roundCount(), 2);
    }

    function test_expire_proposedFails() public {
        uint256 r = nettle.createRound(_members(4), false, WINDOW);
        vm.warp(nettle.deadlineOf(r) + 1);
        nettle.expire(r);
        assertTrue(nettle.phaseOf(r) == Nettle.Phase.Failed);
        vm.warp(nettle.deadlineOf(r) + 1);
        vm.expectRevert(Nettle.NotExpirable.selector);
        nettle.expire(r);
    }

    function test_expire_unknownRoundReverts() public {
        vm.warp(block.timestamp + 10 days);
        vm.expectRevert(Nettle.UnknownRound.selector);
        nettle.expire(0);
    }

    function test_createRound_bornProposedAfterExpireAttempt() public {
        vm.warp(block.timestamp + 10 days);
        try nettle.expire(0) {} catch {}
        uint256 r = nettle.createRound(_members(4), false, WINDOW);
        assertTrue(nettle.phaseOf(r) == Nettle.Phase.Proposed);
        vm.prank(desks[0]);
        nettle.accept(r);
    }

    function test_accept_afterExpireReverts() public {
        uint256 r = nettle.createRound(_members(4), false, WINDOW);
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(desks[i]);
            nettle.accept(r);
        }
        vm.warp(nettle.deadlineOf(r) + 1);
        nettle.expire(r);
        vm.prank(desks[3]);
        vm.expectRevert(abi.encodeWithSelector(Nettle.WrongPhase.selector, Nettle.Phase.Proposed, Nettle.Phase.Failed));
        nettle.accept(r);
        assertTrue(nettle.phaseOf(r) == Nettle.Phase.Failed);
    }

    function test_deadlineResetsOnTransition() public {
        uint256 r = nettle.createRound(_members(4), false, WINDOW);
        for (uint256 i = 0; i < 3; i++) {
            vm.prank(desks[i]);
            nettle.accept(r);
        }
        vm.warp(block.timestamp + 5 hours);
        vm.prank(desks[3]);
        nettle.accept(r);
        assertEq(nettle.deadlineOf(r), block.timestamp + WINDOW);
        vm.warp(nettle.deadlineOf(r) + 1);
        nettle.expire(r);
        assertEq(nettle.deadlineOf(r), block.timestamp + WINDOW);
    }

    function test_expire_allPhases() public {
        Nettle.Phase F = Nettle.Phase.Failed;
        // forced PayingIn / PaymentRevealPending have no pay-ins, so expire goes straight to Unwound (R13)
        Nettle.Phase R = Nettle.Phase.Unwound;
        // 0 = expect NotExpirable
        Nettle.Phase[12] memory result = [F, F, F, F, Nettle.Phase.Netting, R, R, Nettle.Phase.PayingOut, Nettle.Phase.Refunding, Nettle.Phase.Settled, Nettle.Phase.Unwound, Nettle.Phase.Failed];
        for (uint256 i = 0; i < 12; i++) {
            uint256 r = nettle.createRound(_members(4), false, WINDOW);
            nettle.forcePhase(r, Nettle.Phase(i));
            vm.warp(nettle.deadlineOf(r) + 1);
            bool expirable = (i <= 3) || i == 5 || i == 6;
            if (expirable) {
                nettle.expire(r);
                assertTrue(nettle.phaseOf(r) == result[i]);
            } else {
                vm.expectRevert(Nettle.NotExpirable.selector);
                nettle.expire(r);
                assertTrue(nettle.phaseOf(r) == Nettle.Phase(i));
            }
        }
    }

    function test_expire_partialPayIn_refundsThenUnwinds() public {
        uint64[][] memory m = _demoMatrix();
        uint256 r = _runToPayingIn(m, false);
        uint64[3] memory before_;
        for (uint256 i = 0; i < 3; i++) before_[i] = _balanceOf(i);
        for (uint256 i = 0; i < 3; i++) nettle.payIn(r, desks[i]);
        vm.warp(nettle.deadlineOf(r) + 1);
        nettle.expire(r);
        assertTrue(nettle.phaseOf(r) == Nettle.Phase.Refunding);
        for (uint256 i = 0; i < 3; i++) {
            assertTrue(nettle.phaseOf(r) == Nettle.Phase.Refunding);
            nettle.refund(r, desks[i]);
        }
        assertTrue(nettle.phaseOf(r) == Nettle.Phase.Unwound);
        for (uint256 i = 0; i < 3; i++) assertEq(_balanceOf(i), before_[i]);
    }
}
