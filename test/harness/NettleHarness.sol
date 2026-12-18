// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Nettle} from "../../src/Nettle.sol";
import {euint64} from "@fhevm/solidity/lib/FHE.sol";
import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// Test-only; later tasks add accessors for internal handles.
contract NettleHarness is Nettle {
    constructor(IERC7984 token_) Nettle(token_) {}

    /// Test-only: jump a round to any phase (resets the deadline).
    function forcePhase(uint256 r, Phase p) external {
        _setPhase(r, rounds[r], p);
    }

    function exposeOwes(uint256 r, address p) external returns (euint64 h) {
        h = rounds[r].owes[p];
        FHE.makePubliclyDecryptable(h);
    }

    function exposeOwed(uint256 r, address p) external returns (euint64 h) {
        h = rounds[r].owed[p];
        FHE.makePubliclyDecryptable(h);
    }

    function exposeDebtorClaim(uint256 r, address d, address c) external returns (euint64 h) {
        h = rounds[r].debtorClaim[d][c];
        FHE.makePubliclyDecryptable(h);
    }

    function exposeCreditorClaim(uint256 r, address d, address c) external returns (euint64 h) {
        h = rounds[r].creditorClaim[d][c];
        FHE.makePubliclyDecryptable(h);
    }

    function exposeTotalGross(uint256 r) external returns (euint64 h) {
        h = rounds[r].totalGross;
        FHE.makePubliclyDecryptable(h);
    }

    /// Test-only: make Nettle's own token balance publicly decryptable and return it.
    function exposePoolBalance() external returns (euint64 h) {
        h = token.confidentialBalanceOf(address(this));
        FHE.makePubliclyDecryptable(h);
    }
}
