// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @dev Deployable only on BSC testnet (97) or a local chain (31337): the open, cleartext-amount mint must never
/// exist on a mainnet, where it would let anyone print the settlement asset. A base contract, listed first, so the
/// check runs before ZamaBscConfig's own constructor (which would otherwise revert first on unsupported chains).
/// Reverts with TestUSD's `WrongChain(uint256)` (same signature, encoded by hand so the error stays declared on TestUSD).
abstract contract TestnetOnly {
    constructor() {
        if (block.chainid != 97 && block.chainid != 31337) {
            bytes memory err = abi.encodeWithSignature("WrongChain(uint256)", block.chainid);
            assembly {
                revert(add(err, 32), mload(err))
            }
        }
    }
}

/// @notice Test-only confidential token Nettle settles in. Anyone may mint (capped per call).
/// @dev Mint amounts are public calldata; a production stablecoin's balances would not be.
contract TestUSD is TestnetOnly, ERC7984, ZamaBscConfig {
    uint64 public constant MINT_CAP = 1_000_000e6;

    error MintCapExceeded();
    error WrongChain(uint256 chainId);

    constructor() ERC7984("Nettle Test USD", "tUSD", "") {}

    function mint(address to, uint64 amount) external {
        if (amount > MINT_CAP) revert MintCapExceeded();
        _mint(to, FHE.asEuint64(amount));
    }
}
