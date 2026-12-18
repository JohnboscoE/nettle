// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, euint64, ebool, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @notice Day-1 cost probe. Measures gas per FHE op and the HCU depth ceiling. Not part of the product.
contract OpProbe is ZamaBscConfig {
    euint64 private base;
    euint64 private other;
    ebool private flag;
    euint64 public last;
    mapping(uint256 => euint64) public slots;
    mapping(address => euint64) public stored;

    constructor() {
        base = FHE.asEuint64(1000);
        other = FHE.asEuint64(500);
        FHE.allowThis(base);
        FHE.allowThis(other);
        flag = FHE.eq(base, base);
        FHE.allowThis(flag);
    }

    /// @notice k sequential encrypted-encrypted mins: every op depends on the previous one (HCU depth probe).
    function chainMin(uint256 k) external {
        euint64 x = base;
        for (uint256 i = 0; i < k; i++) {
            x = FHE.min(x, other);
        }
        last = x;
        FHE.allowThis(x);
    }

    /// @notice k sequential encrypted-encrypted adds (HCU depth of the submitRow accumulation).
    function chainAdd(uint256 k) external {
        euint64 x = base;
        for (uint256 i = 0; i < k; i++) {
            // base 1000 plus k copies of 500 cannot wrap a uint64 for any k a transaction can reach.
            x = FHE.add(x, other);
        }
        last = x;
        FHE.allowThis(x);
    }

    /// @notice k sequential ebool ands (HCU depth of the reconcileRow accumulation).
    function chainAnd(uint256 k) external {
        ebool acc = flag;
        for (uint256 i = 0; i < k; i++) {
            acc = FHE.and(acc, flag);
        }
        FHE.allowThis(acc);
    }

    /// @notice One enc-enc euint64 eq (first op of reconcileRow's chain).
    function opEq() external {
        ebool r = FHE.eq(base, other);
        FHE.allowThis(r);
    }

    /// @notice One scalar euint64 min (the clamp that starts submitRow's chain).
    function opMinScalar() external {
        euint64 r = FHE.min(base, uint64(1e15));
        last = r;
        FHE.allowThis(r);
    }

    /// @notice k independent adds, each of depth 1, into separate slots (per-op gas without depth).
    /// Uses a scalar operand so every handle is distinct (identical operands would give identical handles).
    function fanAdd(uint256 k) external {
        for (uint256 i = 0; i < k; i++) {
            // base (1000) + small i cannot wrap a uint64; i < 2^64 so the cast is lossless.
            // forge-lint: disable-next-line(unsafe-typecast)
            euint64 r = FHE.add(base, uint64(i + 1));
            slots[i] = r;
            FHE.allowThis(r);
        }
    }

    /// @notice Stores an input for the caller so it can user-decrypt it (relayer round-trip target).
    function store(externalEuint64 v, bytes calldata proof) external {
        euint64 h = FHE.fromExternal(v, proof);
        stored[msg.sender] = h;
        FHE.allowThis(h);
        FHE.allow(h, msg.sender);
    }
}
