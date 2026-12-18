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

    function test_expire_proposedFails() public {
        uint256 r = nettle.createRound(_members(4), false, WINDOW);
        vm.warp(nettle.deadlineOf(r) + 1);
        nettle.expire(r);
        assertTrue(nettle.phaseOf(r) == Nettle.Phase.Failed);
        vm.warp(nettle.deadlineOf(r) + 1);
        vm.expectRevert(Nettle.NotExpirable.selector);
        nettle.expire(r);
    }
}
