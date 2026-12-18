// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @notice Test-only confidential token Nettle settles in. Anyone may mint (capped per call).
/// @dev Mint amounts are public calldata; a production stablecoin's balances would not be.
contract TestUSD is ERC7984, ZamaBscConfig {
    uint64 public constant MINT_CAP = 1_000_000e6;

    error MintCapExceeded();

    constructor() ERC7984("Nettle Test USD", "tUSD", "") {}

    function mint(address to, uint64 amount) external {
        if (amount > MINT_CAP) revert MintCapExceeded();
        _mint(to, FHE.asEuint64(amount));
    }
}
