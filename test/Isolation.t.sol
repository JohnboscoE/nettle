// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

contract IsolationHolder is ZamaBscConfig {
    euint64 private h;

    constructor() {
        h = FHE.asEuint64(7);
        FHE.allowThis(h);
    }

    /// @dev Grants a transient (this-transaction-only) ACL permission.
    function grantTransient(address other) external {
        FHE.allowTransient(h, other);
    }

    /// @dev Grants and checks within one call (positive control).
    function grantAndCheck(address other) external returns (bool) {
        FHE.allowTransient(h, other);
        return FHE.isAllowed(h, other);
    }

    function isAllowedFor(address other) external view returns (bool) {
        return FHE.isAllowed(h, other);
    }
}

/// @notice Canary for `isolate = true` in foundry.toml. Cost and ACL tests assume every top-level call is its
/// own transaction (transient ACL grants reset between calls). If isolation were off,
/// this test fails, flagging that ACL assertions in other tests are no longer valid. Note: the HCU depth check and
/// `lastHCU()` are NOT usable as canaries here (verified: depth does not accumulate across calls even with
/// isolate off, and `lastHCU()` is a cheat-level meter that is not reset by isolation).
contract IsolationTest is TestFhevm {
    IsolationHolder holder;
    address other = address(0xBEEF);

    function setUp() public override {
        super.setUp();
        holder = new IsolationHolder();
    }

    function test_transientAllowIsVisibleWithinSameCall() public {
        assertTrue(holder.grantAndCheck(other), "allowTransient is a no-op: canary would be vacuous");
    }

    function test_transientAllowDoesNotSurviveTopLevelCall() public {
        holder.grantTransient(other);
        // Later top-level call == later transaction: the transient grant is gone.
        assertFalse(holder.isAllowedFor(other), "transient ACL grant leaked across top-level calls");
    }
}
