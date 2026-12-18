// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FhevmHCUMeter} from "@fhevm/forge/IFhevm.sol";
import {console2} from "forge-std/console2.sol";
import {OpProbe} from "../../src/probe/OpProbe.sol";

contract OpProbeTest is TestFhevm {
    OpProbe probe;

    function setUp() public override {
        super.setUp();
        probe = new OpProbe();
    }

    function _gasChain(uint256 k) internal returns (uint256 g) {
        g = gasleft();
        probe.chainMin(k);
        g -= gasleft();
    }

    function _gasFan(uint256 k) internal returns (uint256 g) {
        g = gasleft();
        probe.fanAdd(k);
        g -= gasleft();
    }

    function test_gasPerOp() public {
        // isolate = true: each top-level call below is its own transaction.
        uint256 c1 = _gasChain(1);
        uint256 c10 = _gasChain(10);
        // k=40 exceeds the chained HCU depth ceiling (see test_chainedHcuCeiling), so the chain probe tops out at 20.
        uint256 c20 = _gasChain(20);
        uint256 f1 = _gasFan(1);
        uint256 f10 = _gasFan(10);
        uint256 f40 = _gasFan(40);

        uint256 chainSlope = (c20 - c1) / 19;
        uint256 fanSlope = (f40 - f1) / 39;
        console2.log("chainMin gas k=1,10,20:", c1, c10, c20);
        console2.log("fanAdd   gas k=1,10,40:", f1, f10, f40);
        console2.log("chained gas/op (slope):", chainSlope);
        console2.log("independent gas/op (slope):", fanSlope);
        assertGt(chainSlope, 0);
        assertGt(fanSlope, 0);
    }

    /// @dev Runs one call and returns the HCU meter reading for it (meter is reset first).
    function _hcu(bytes memory data) internal returns (uint256 total, uint256 depth) {
        resetHCU();
        (bool ok,) = address(probe).call(data);
        require(ok, "probe call failed");
        FhevmHCUMeter memory m = lastHCU();
        return (m.transaction, m.maxHandle);
    }

    /// @notice Per-op HCU from the host meter: total HCU and the deepest handle (sequential depth) of one call.
    function test_hcuPerOp() public {
        (uint256 t1, uint256 d1) = _hcu(abi.encodeCall(OpProbe.chainMin, (1)));
        (uint256 t10, uint256 d10) = _hcu(abi.encodeCall(OpProbe.chainMin, (10)));
        (uint256 a10, uint256 ad10) = _hcu(abi.encodeCall(OpProbe.chainAdd, (10)));
        (uint256 n10, uint256 nd10) = _hcu(abi.encodeCall(OpProbe.chainAnd, (10)));
        (uint256 f10, uint256 fd10) = _hcu(abi.encodeCall(OpProbe.fanAdd, (10)));
        console2.log("chainMin k=1  total/depth HCU:", t1, d1);
        console2.log("chainMin k=10 total/depth HCU:", t10, d10);
        console2.log("chainAdd k=10 total/depth HCU:", a10, ad10);
        console2.log("chainAnd k=10 total/depth HCU:", n10, nd10);
        console2.log("fanAdd   k=10 total/depth HCU:", f10, fd10);
        assertGt(t10, t1);
        assertGt(d10, d1);
    }

    function _tryChain(uint256 k) external {
        probe.chainMin(k);
    }

    function _ok(uint256 k) internal returns (bool) {
        // Each attempt is a separate top-level external call, so it is its own transaction.
        try this._tryChain(k) {
            return true;
        } catch {
            return false;
        }
    }

    function test_chainedHcuCeiling() public {
        uint256 lo = 1; // known good
        uint256 hi = 2000;
        require(_ok(lo), "k=1 must succeed");
        if (_ok(hi)) {
            lo = hi;
        } else {
            while (hi - lo > 1) {
                uint256 mid = (lo + hi) / 2;
                if (_ok(mid)) lo = mid;
                else hi = mid;
            }
        }
        console2.log("largest chainMin(k) without revert:", lo);
        assertGe(lo, 1);
        assertTrue(lo == 2000 || !_ok(lo + 1));
    }
}
