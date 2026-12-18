// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {Nettle} from "../src/Nettle.sol";
import {NettleFixture} from "./helpers/NettleFixture.sol";

contract NettleNetTest is NettleFixture {
    function _zero(uint256 n) internal pure returns (uint64[][] memory m) {
        m = new uint64[][](n);
        for (uint256 i = 0; i < n; i++) m[i] = new uint64[](n);
    }

    function _reconciled(uint64[][] memory m, bool publish) internal returns (uint256 r) {
        r = _openRound(m.length, publish);
        _submitMatrix(r, m);
        _reconcileAll(r);
        _finalizeReconciliation(r);
    }

    function test_threeCycle_netsZero() public {
        uint64[][] memory m = _zero(4);
        m[0][1] = 100e6;
        m[1][2] = 100e6;
        m[2][0] = 100e6;
        uint256 r = _runToPayingIn(m, false);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.PayingIn));
        for (uint256 i = 0; i < 4; i++) {
            (uint64 d, uint64 c) = _netOf(r, i);
            assertEq(d, 0);
            assertEq(c, 0);
        }
    }

    function test_briefExample_creditor() public {
        // desk0 owes 500e6 (to desk1), is owed 1200e6 (from desk2 and desk3)
        uint64[][] memory m = _zero(4);
        m[0][1] = 500e6;
        m[2][0] = 700e6;
        m[3][0] = 500e6;
        uint256 r = _runToPayingIn(m, false);
        (uint64 d, uint64 c) = _netOf(r, 0);
        assertEq(d, 0);
        assertEq(c, 700e6);
    }

    function test_demoMatrix_headline() public {
        uint256 r = _runToPayingIn(_demoMatrix(), true);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.PayingIn));
        (euint64 gross, euint64 net) = nettle.totalsOf(r);
        assertEq(decryptPublic(gross), uint64(4_200_000e6));
        assertEq(decryptPublic(net), uint64(180_000e6));
        // A -80k, B -80k, C +100k, D -20k, E +80k (debit = owes net, credit = owed net)
        (uint64 d, uint64 c) = _netOf(r, 0);
        assertEq(d, 80_000e6);
        assertEq(c, 0);
        (d, c) = _netOf(r, 1);
        assertEq(d, 80_000e6);
        assertEq(c, 0);
        (d, c) = _netOf(r, 2);
        assertEq(d, 0);
        assertEq(c, 100_000e6);
        (d, c) = _netOf(r, 3);
        assertEq(d, 20_000e6);
        assertEq(c, 0);
        (d, c) = _netOf(r, 4);
        assertEq(d, 0);
        assertEq(c, 80_000e6);
    }

    function test_net_ownerOnly() public {
        uint256 r = _runToPayingIn(_demoMatrix(), true);
        (euint64 d, euint64 c) = nettle.netOf(r, desks[0]);
        // owner can read
        assertEq(this.userDecrypt(d, deskKeys[0]), uint64(80_000e6));
        // another member cannot
        vm.expectPartialRevert(bytes4(keccak256("CleartextErrorUserNotAuthorizedForDecrypt(bytes32,address)")));
        this.userDecrypt(d, deskKeys[1]);
        vm.expectPartialRevert(bytes4(keccak256("CleartextErrorUserNotAuthorizedForDecrypt(bytes32,address)")));
        this.userDecrypt(c, deskKeys[1]);
        // an outsider cannot
        (, uint256 outsiderKey) = makeAddrAndKey("outsider");
        vm.expectPartialRevert(bytes4(keccak256("CleartextErrorUserNotAuthorizedForDecrypt(bytes32,address)")));
        this.userDecrypt(d, outsiderKey);
        // never public
        vm.expectPartialRevert(bytes4(0xb7ce73ed));
        this.tryPublic(d);
        vm.expectPartialRevert(bytes4(0xb7ce73ed));
        this.tryPublic(c);
    }

    function test_totals_privateWhenNotPublished() public {
        uint256 r = _runToPayingIn(_demoMatrix(), false);
        (euint64 gross, euint64 net) = nettle.totalsOf(r);
        assertEq(euint64.unwrap(gross), bytes32(0));
        assertEq(euint64.unwrap(net), bytes32(0));
        vm.expectRevert();
        this.tryPublic(gross);
        vm.expectRevert();
        this.tryPublic(net);
        // nets themselves are still computed and private
        (uint64 d,) = _netOf(r, 0);
        assertEq(d, 80_000e6);
    }

    function test_totals_privateUntilLastNet() public {
        uint256 r = _reconciled(_demoMatrix(), true);
        for (uint256 i = 0; i < 4; i++) nettle.computeNet(r, desks[i]);
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Netting));
        (euint64 gross, euint64 net) = nettle.totalsOf(r);
        vm.expectPartialRevert(bytes4(0xb7ce73ed));
        this.tryPublic(gross);
        vm.expectPartialRevert(bytes4(0xb7ce73ed));
        this.tryPublic(net);
        nettle.computeNet(r, desks[4]);
        assertEq(decryptPublic(gross), uint64(4_200_000e6));
    }

    function test_computeNet_once() public {
        uint256 r = _reconciled(_demoMatrix(), false);
        nettle.computeNet(r, desks[0]);
        vm.expectRevert(Nettle.AlreadyDone.selector);
        nettle.computeNet(r, desks[0]);
    }

    function test_computeNet_wrongPhase() public {
        uint256 r = _openRound(4, false);
        vm.expectRevert(
            abi.encodeWithSelector(Nettle.WrongPhase.selector, Nettle.Phase.Netting, Nettle.Phase.Submitting)
        );
        nettle.computeNet(r, desks[0]);
    }

    function test_computeNet_rejectsNonMemberAndUnknownRound() public {
        uint256 r = _reconciled(_demoMatrix(), false);
        vm.expectRevert(Nettle.NotMember.selector);
        nettle.computeNet(r, address(0xBEEF));
        vm.expectRevert(Nettle.UnknownRound.selector);
        nettle.computeNet(r + 1, desks[0]);
    }

    function userDecrypt(euint64 h, uint256 key) external returns (uint64) {
        return decrypt(h, address(nettle), key);
    }

    function tryPublic(euint64 h) external returns (uint64) {
        return decryptPublic(h);
    }
}
