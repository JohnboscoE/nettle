// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {ACL_ADDRESS} from "@fhevm/forge/_host/ForgeFhevmDeploy.sol";
import {Nettle} from "../src/Nettle.sol";
import {NettleFixture} from "./helpers/NettleFixture.sol";

/// Exports the host ACL's real events over a full 5-desk settled round (publishTotals = true) as
/// web/src/audit/recorded-31337.json, the input of the site's "audit it yourself" panel (format:
/// .superpowers/sdd/2026-12-17-nettle-site/acl-audit-format.md). Same recording approach and scope as
/// NettleAclTest (logs from createRound through Settled; fixture minting excluded).
///
/// Event field mapping (identical to NettleAclTest's decode of the IACL events):
///   Allowed(address indexed caller, address indexed account, bytes32 handle)
///     caller = topics[1], account = topics[2], handle = abi.decode(data, bytes32)
///   AllowedForDecryption(address indexed caller, bytes32[] handlesList)
///     caller = topics[1], handles = abi.decode(data, bytes32[])
///
/// Handles (and therefore the file's bytes) are not guaranteed identical between runs or when contracts change;
/// the structure and the 70 / 4 counts are asserted below.
contract NettleAclExportTest is NettleFixture {
    bytes32 internal constant ALLOWED_SIG = keccak256("Allowed(address,address,bytes32)");
    bytes32 internal constant ALLOWED_DECRYPT_SIG = keccak256("AllowedForDecryption(address,bytes32[])");
    uint256 internal constant N = 5;
    string internal constant OUT = "web/src/audit/recorded-31337.json";
    /// Ordinary test runs write to the git-ignored cache so `forge test` never dirties the committed evidence file.
    /// Regenerate the committed file with: EXPORT_ACL=true forge test --match-test test_exportRecordedAclEvents
    string internal constant TMP = "cache/acl-export-check.json";

    function _hex(address a) internal pure returns (string memory) {
        return vm.toLowercase(vm.toString(a));
    }

    function test_exportRecordedAclEvents() public {
        vm.recordLogs();
        uint256 r = _openRound(N, true);
        _submitMatrix(r, _demoMatrix());
        _reconcileAll(r);
        _finalizeReconciliation(r);
        _computeAll(r);
        _settleAll(r);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(uint8(nettle.phaseOf(r)), uint8(Nettle.Phase.Settled));

        string memory events = "";
        uint256 count;
        address[] memory codeAddrs = new address[](16);
        uint256 nCode;
        codeAddrs[nCode++] = address(nettle);
        codeAddrs[nCode++] = address(token);
        for (uint256 k = 0; k < logs.length; k++) {
            Vm.Log memory l = logs[k];
            if (l.emitter != ACL_ADDRESS) continue;
            string memory obj;
            if (l.topics[0] == ALLOWED_SIG) {
                address caller = address(uint160(uint256(l.topics[1])));
                address account = address(uint160(uint256(l.topics[2])));
                bytes32 handle = abi.decode(l.data, (bytes32));
                obj = string.concat(
                    '{"kind":"Allowed","caller":"', _hex(caller), '","account":"', _hex(account),
                    '","handle":"', vm.toString(handle), '"}'
                );
                if (account.code.length > 0) nCode = _addUnique(codeAddrs, nCode, account);
            } else if (l.topics[0] == ALLOWED_DECRYPT_SIG) {
                address caller = address(uint160(uint256(l.topics[1])));
                bytes32[] memory hs = abi.decode(l.data, (bytes32[]));
                string memory arr = "";
                for (uint256 h = 0; h < hs.length; h++) {
                    arr = string.concat(arr, h == 0 ? "" : ",", '"', vm.toString(hs[h]), '"');
                }
                obj = string.concat('{"kind":"AllowedForDecryption","caller":"', _hex(caller), '","handles":[', arr, "]}");
            } else {
                continue;
            }
            events = string.concat(events, count == 0 ? "" : ",", obj);
            count++;
        }
        assertGt(count, 100, "too few ACL events recorded");

        string memory contracts = "";
        for (uint256 i = 0; i < nCode; i++) {
            contracts = string.concat(contracts, i == 0 ? "" : ",", '"', _hex(codeAddrs[i]), '"');
        }
        string memory members = "";
        for (uint256 i = 0; i < N; i++) {
            members = string.concat(members, i == 0 ? "" : ",", '"', _hex(desks[i]), '"');
        }
        string memory json = string.concat(
            '{"source":"recorded-local","chainId":', vm.toString(block.chainid),
            ',"nettle":"', _hex(address(nettle)), '","token":"', _hex(address(token)),
            '","round":', vm.toString(r),
            ',"members":[', members, '],"publishTotals":true,"contracts":[', contracts,
            '],"eventCount":', vm.toString(count), ',"events":[', events, "]}"
        );
        string memory path = vm.envOr("EXPORT_ACL", false) ? OUT : TMP;
        vm.writeJson(json, path);

        _assertExportedAudit(path);
    }

    function _addUnique(address[] memory set, uint256 len, address a) internal pure returns (uint256) {
        for (uint256 i = 0; i < len; i++) if (set[i] == a) return len;
        set[len] = a;
        return len + 1;
    }

    struct Tally {
        bytes32[] pairKeys;
        uint256 pairs;
        bytes32[] pub;
        uint256 nPub;
        uint256[] perMember;
    }

    /// Re-reads the written file and re-derives the audit result so the export cannot drift from NettleAclTest.
    function _assertExportedAudit(string memory path) internal view {
        string memory json = vm.readFile(path);
        assertEq(vm.parseJsonUint(json, ".chainId"), 31337);
        assertEq(vm.parseJsonString(json, ".source"), "recorded-local");
        assertEq(vm.parseJsonAddressArray(json, ".members").length, N);
        uint256 count = vm.parseJsonUint(json, ".eventCount");
        Tally memory t = Tally(new bytes32[](count), 0, new bytes32[](16), 0, new uint256[](N));
        for (uint256 k = 0; k < count; k++) _tally(json, string.concat(".events[", vm.toString(k), "]"), t);
        assertEq(t.pairs, 70, "distinct (handle, EOA) pairs");
        for (uint256 m = 0; m < N; m++) assertEq(t.perMember[m], 14, "pairs per member");
        assertEq(t.nPub, 4, "publicly decryptable handles");
    }

    function _tally(string memory json, string memory p, Tally memory t) internal pure {
        if (keccak256(bytes(vm.parseJsonString(json, string.concat(p, ".kind")))) == keccak256("Allowed")) {
            address account = vm.parseJsonAddress(json, string.concat(p, ".account"));
            if (_inList(vm.parseJsonAddressArray(json, ".contracts"), account)) return;
            bytes32 key = keccak256(abi.encode(vm.parseJsonBytes32(json, string.concat(p, ".handle")), account));
            for (uint256 q = 0; q < t.pairs; q++) if (t.pairKeys[q] == key) return;
            t.pairKeys[t.pairs++] = key;
            address[] memory ms = vm.parseJsonAddressArray(json, ".members");
            for (uint256 m = 0; m < N; m++) if (ms[m] == account) t.perMember[m]++;
        } else {
            bytes32[] memory hs = vm.parseJsonBytes32Array(json, string.concat(p, ".handles"));
            for (uint256 h = 0; h < hs.length; h++) {
                bool seen;
                for (uint256 q = 0; q < t.nPub; q++) if (t.pub[q] == hs[h]) seen = true;
                if (!seen) t.pub[t.nPub++] = hs[h];
            }
        }
    }

    function _inList(address[] memory list, address a) internal pure returns (bool) {
        for (uint256 i = 0; i < list.length; i++) if (list[i] == a) return true;
        return false;
    }
}
