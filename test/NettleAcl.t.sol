// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {console2} from "forge-std/console2.sol";
import {ACL_ADDRESS} from "@fhevm/forge/_host/ForgeFhevmDeploy.sol";
import {euint64, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {Nettle} from "../src/Nettle.sol";
import {NettleFixture} from "./helpers/NettleFixture.sol";

/// ACL audit. Decodes the host ACL's real events over a full 5-desk round (createRound through Settled) and
/// compares the (handle, EOA) pairs and the public-decryption marks against an independently built expectation.
///
/// Observable: `Allowed(caller, account, handle)` (persistent allow, FHE.allow / allowThis) and
/// `AllowedForDecryption(caller, handles[])` (FHE.makePubliclyDecryptable). NOT observable: `FHE.allowTransient`
/// (transient storage, no event). That is the one gap: a transient grant to an EOA cannot be seen here, but it also
/// cannot outlive its transaction, so it never yields decrypt rights.
///
/// Scope: logs are recorded from the round's first transaction (createRound) on. Fixture minting (setUp) is excluded,
/// so each desk's pre-round balance handle (allowed to that desk by the mint) is not in the set.
contract NettleAclTest is NettleFixture {
    bytes32 internal constant ALLOWED_SIG = keccak256("Allowed(address,address,bytes32)");
    bytes32 internal constant ALLOWED_DECRYPT_SIG = keccak256("AllowedForDecryption(address,bytes32[])");
    bytes32 internal constant TRANSFER_SIG = keccak256("ConfidentialTransfer(address,address,bytes32)");

    uint256 internal constant N = 5;

    // (handle, account) pair keys, deduplicated
    bytes32[] internal actualEoa;
    bytes32[] internal expectedEoa;
    bytes32[] internal actualPublic;
    bytes32[] internal expectedPublic;
    // for diagnostics: the pair behind each key
    mapping(bytes32 => bytes32) internal handleOf;
    mapping(bytes32 => address) internal accountOf;

    function _key(bytes32 handle, address account) internal returns (bytes32 k) {
        k = keccak256(abi.encode(handle, account));
        handleOf[k] = handle;
        accountOf[k] = account;
    }

    function _add(bytes32[] storage set, bytes32 k) internal {
        for (uint256 i = 0; i < set.length; i++) if (set[i] == k) return;
        set.push(k);
    }

    function _has(bytes32[] storage set, bytes32 k) internal view returns (bool) {
        for (uint256 i = 0; i < set.length; i++) if (set[i] == k) return true;
        return false;
    }

    function _expectBalance(uint256 i) internal {
        _add(expectedEoa, _key(euint64.unwrap(token.confidentialBalanceOf(desks[i])), desks[i]));
    }

    /// payIn then payOut, reading the paying or paid desk's balance handle after each step: those are the balance handles the
    /// token allowed to the owner. (Reads are view calls; no logs.)
    function _settleTrackingBalances(uint256 r) internal {
        address[] memory ms = nettle.membersOf(r);
        for (uint256 i = 0; i < N; i++) {
            nettle.payIn(r, ms[i]);
            _expectBalance(i);
        }
        _finalizePayIn(r);
        for (uint256 i = 0; i < N; i++) {
            nettle.payOut(r, ms[i]);
            _expectBalance(i);
        }
    }

    function _runAudit(bool publishTotals) internal returns (uint256 r) {
        vm.recordLogs();
        r = _openRound(N, publishTotals);
        _submitMatrix(r, _demoMatrix());
        _reconcileAll(r);
        _finalizeReconciliation(r);
        _computeAll(r);
        _settleTrackingBalances(r);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Settled));

        uint256 allowedEvents;
        uint256 publicEvents;
        for (uint256 k = 0; k < logs.length; k++) {
            Vm.Log memory l = logs[k];
            if (l.emitter == ACL_ADDRESS && l.topics[0] == ALLOWED_SIG) {
                allowedEvents++;
                address account = address(uint160(uint256(l.topics[2])));
                bytes32 handle = abi.decode(l.data, (bytes32));
                if (account.code.length == 0) _add(actualEoa, _key(handle, account));
            } else if (l.emitter == ACL_ADDRESS && l.topics[0] == ALLOWED_DECRYPT_SIG) {
                bytes32[] memory hs = abi.decode(l.data, (bytes32[]));
                for (uint256 h = 0; h < hs.length; h++) {
                    publicEvents++;
                    _add(actualPublic, _key(hs[h], address(0)));
                }
            } else if (l.emitter == address(token) && l.topics[0] == TRANSFER_SIG) {
                // transferred handle: OZ _update allows it to `from` and `to`
                address from = address(uint160(uint256(l.topics[1])));
                address to = address(uint160(uint256(l.topics[2])));
                bytes32 amt = l.topics[3];
                if (from.code.length == 0 && from != address(0)) _add(expectedEoa, _key(amt, from));
                if (to.code.length == 0 && to != address(0)) _add(expectedEoa, _key(amt, to));
            }
        }
        // the audit is meaningless if it saw nothing
        assertGt(allowedEvents, 100, "too few Allowed events observed");
        assertGt(publicEvents, 0, "no AllowedForDecryption observed");
        console2.log("Allowed events:", allowedEvents);
        console2.log("EOA (handle,account) pairs:", actualEoa.length);
        console2.log("AllowedForDecryption handles:", publicEvents);

        // independent expectation: per-member allow set (spec 7)
        for (uint256 i = 0; i < N; i++) {
            (euint64 d, euint64 c) = nettle.netOf(r, desks[i]);
            _add(expectedEoa, _key(euint64.unwrap(d), desks[i]));
            _add(expectedEoa, _key(euint64.unwrap(c), desks[i]));
            for (uint256 j = 0; j < N; j++) {
                if (i == j) continue;
                bytes32 pm = ebool.unwrap(nettle.pairMatchOf(r, desks[i], desks[j]));
                _add(expectedEoa, _key(pm, desks[i])); // debtor
                _add(expectedEoa, _key(pm, desks[j])); // creditor
            }
        }
        // public decryption set
        _add(expectedPublic, _key(ebool.unwrap(nettle.allMatchedOf(r)), address(0)));
        _add(expectedPublic, _key(ebool.unwrap(nettle.allPaidOf(r)), address(0)));
        if (publishTotals) {
            (euint64 g, euint64 t) = nettle.totalsOf(r);
            _add(expectedPublic, _key(euint64.unwrap(g), address(0)));
            _add(expectedPublic, _key(euint64.unwrap(t), address(0)));
        }
    }

    function _assertSameSet(bytes32[] storage actual, bytes32[] storage expected, string memory what) internal view {
        for (uint256 i = 0; i < actual.length; i++) {
            if (!_has(expected, actual[i])) {
                console2.log(string.concat("UNEXPECTED ", what));
                console2.logBytes32(handleOf[actual[i]]);
                console2.log(accountOf[actual[i]]);
                assertTrue(false, string.concat("unexpected ", what));
            }
        }
        for (uint256 i = 0; i < expected.length; i++) {
            if (!_has(actual, expected[i])) {
                console2.log(string.concat("MISSING ", what));
                console2.logBytes32(handleOf[expected[i]]);
                console2.log(accountOf[expected[i]]);
                assertTrue(false, string.concat("missing ", what));
            }
        }
        assertEq(actual.length, expected.length, string.concat(what, " size"));
    }

    function test_aclAllowSetIsExact() public {
        _runAudit(true);
        assertEq(actualPublic.length, 4, "public set {allMatched, allPaid, totalGross, totalNet}");
        _assertSameSet(actualEoa, expectedEoa, "EOA allow");
        _assertSameSet(actualPublic, expectedPublic, "public decryption");
        // no EOA outside the five members (desks 5..7 and any outsider) is allowed anything
        for (uint256 i = 0; i < actualEoa.length; i++) {
            address a = accountOf[actualEoa[i]];
            bool member;
            for (uint256 j = 0; j < N; j++) if (a == desks[j]) member = true;
            assertTrue(member, "non-member EOA allowed");
        }
    }

    function test_aclAllowSetIsExact_withoutPublishedTotals() public {
        _runAudit(false);
        assertEq(actualPublic.length, 2, "public set {allMatched, allPaid}");
        _assertSameSet(actualEoa, expectedEoa, "EOA allow");
        _assertSameSet(actualPublic, expectedPublic, "public decryption");
    }
}
