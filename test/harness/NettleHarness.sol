// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Nettle} from "../../src/Nettle.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// Test-only; later tasks add accessors for internal handles.
contract NettleHarness is Nettle {
    constructor(IERC7984 token_) Nettle(token_) {}

    /// Test-only: jump a round to any phase (resets the deadline).
    function forcePhase(uint256 r, Phase p) external {
        _setPhase(r, rounds[r], p);
    }
}
