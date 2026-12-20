// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";
import {TestUSD} from "../src/TestUSD.sol";

/// Stand-in for Nettle: an operator that pulls a trivially-encrypted amount.
contract Puller is ZamaBscConfig {
    euint64 public lastTransferred;

    function pull(TestUSD token, address from, address to, uint64 amount) external {
        euint64 a = FHE.asEuint64(amount);
        FHE.allowTransient(a, address(token));
        lastTransferred = token.confidentialTransferFrom(from, to, a);
    }
}

contract TestUSDTest is TestFhevm {
    TestUSD token;
    Puller puller;
    address alice;
    uint256 aliceKey;
    address bob;
    uint256 bobKey;

    function setUp() public override {
        super.setUp();
        token = new TestUSD();
        puller = new Puller();
        (alice, aliceKey) = makeAddrAndKey("alice");
        (bob, bobKey) = makeAddrAndKey("bob");
    }

    function test_mint_ownerCanDecryptBalance() public {
        token.mint(alice, 500e6);
        assertEq(decrypt(token.confidentialBalanceOf(alice), address(token), aliceKey), uint64(500e6));
    }

    function test_mint_revertsAboveCap() public {
        uint64 over = token.MINT_CAP() + 1;
        vm.expectRevert(TestUSD.MintCapExceeded.selector);
        token.mint(alice, over);
    }

    function test_transferFrom_requiresOperator() public {
        token.mint(alice, 10e6);
        vm.expectRevert(abi.encodeWithSelector(ERC7984.ERC7984UnauthorizedSpender.selector, alice, address(puller)));
        puller.pull(token, alice, bob, 5e6);
    }

    function test_transferFrom_insufficientMovesZero() public {
        token.mint(alice, 10e6);
        vm.prank(alice);
        token.setOperator(address(puller), uint48(block.timestamp + 1 days));

        puller.pull(token, alice, bob, 20e6);

        assertEq(decrypt(puller.lastTransferred(), address(token), aliceKey), uint64(0));
        assertEq(decrypt(token.confidentialBalanceOf(alice), address(token), aliceKey), uint64(10e6));
        assertEq(decrypt(token.confidentialBalanceOf(bob), address(token), bobKey), uint64(0));
    }

    function test_constructor_refusesOtherChains() public {
        vm.chainId(56);
        vm.expectRevert(abi.encodeWithSelector(TestUSD.WrongChain.selector, 56));
        new TestUSD();
        vm.chainId(1);
        vm.expectRevert(abi.encodeWithSelector(TestUSD.WrongChain.selector, 1));
        new TestUSD();
        // the two supported chains deploy
        vm.chainId(97);
        assertEq(new TestUSD().symbol(), "tUSD");
        vm.chainId(31337);
        assertEq(new TestUSD().symbol(), "tUSD");
    }
}
