// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {TestUSD} from "../../src/TestUSD.sol";
import {NettleHarness} from "../harness/NettleHarness.sol";

abstract contract NettleFixture is TestFhevm {
    TestUSD internal token;
    NettleHarness internal nettle;
    address[8] internal desks;
    uint256[8] internal deskKeys;
    uint32 internal constant WINDOW = 1 days;

    function setUp() public virtual override {
        super.setUp();
        token = new TestUSD();
        nettle = new NettleHarness(token);
        for (uint256 i = 0; i < 8; i++) {
            (desks[i], deskKeys[i]) = makeAddrAndKey(string.concat("desk", vm.toString(i)));
            token.mint(desks[i], uint64(token.MINT_CAP()));
        }
    }

    function _members(uint256 n) internal view returns (address[] memory m) {
        m = new address[](n);
        for (uint256 i = 0; i < n; i++) m[i] = desks[i];
    }

    function _openRound(uint256 n, bool publishTotals) internal returns (uint256 r) {
        r = nettle.createRound(_members(n), publishTotals, WINDOW);
        for (uint256 i = 0; i < n; i++) {
            vm.startPrank(desks[i]);
            token.setOperator(address(nettle), type(uint48).max);
            nettle.accept(r);
            vm.stopPrank();
        }
    }
}
