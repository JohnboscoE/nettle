// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {FHE, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {EncryptedInput, LibEncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

contract Adder is ZamaBscConfig {
    euint64 public sum;

    function add(externalEuint64 a, externalEuint64 b, bytes calldata proof) external {
        // Sum of two inputs each <= 3 here; wrap is impossible for the smoke values.
        sum = FHE.add(FHE.fromExternal(a, proof), FHE.fromExternal(b, proof));
        FHE.allowThis(sum);
        FHE.makePubliclyDecryptable(sum);
    }
}

contract SmokeTest is TestFhevm {
    using LibEncryptedInput for EncryptedInput;

    Adder adder;
    address alice = address(0xA11CE);

    function setUp() public override {
        super.setUp();
        adder = new Adder();
    }

    function test_bscConfigWorksLocally() public {
        EncryptedInput memory e = encryptValues(tvUint64(2), tvUint64(3), address(adder), alice);
        vm.prank(alice);
        adder.add(e.externalEuint64At(0), e.externalEuint64At(1), e.inputProof());
        assertEq(decryptPublic(adder.sum()), uint64(5));
    }
}
