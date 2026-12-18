// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {TestFhevm} from "@fhevm/forge/TestFhevm.sol";
import {EncryptedInput, LibEncryptedInput} from "@fhevm/forge/LibEncryptedInput.sol";
import {TypedValue} from "@fhevm/forge/TypedValue.sol";
import {externalEuint64, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {TestUSD} from "../../src/TestUSD.sol";
import {NettleHarness} from "../harness/NettleHarness.sol";

abstract contract NettleFixture is TestFhevm {
    using LibEncryptedInput for EncryptedInput;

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

    /// Encrypt `vals` (one handle each, one shared proof) for (nettle, who).
    function _encRow(uint64[] memory vals, address who)
        internal
        returns (externalEuint64[] memory encs, bytes memory proof)
    {
        TypedValue[] memory tv = new TypedValue[](vals.length);
        for (uint256 i = 0; i < vals.length; i++) tv[i] = tvUint64(vals[i]);
        EncryptedInput memory e = encryptValues(tv, address(nettle), who);
        encs = new externalEuint64[](vals.length);
        for (uint256 i = 0; i < vals.length; i++) encs[i] = e.externalEuint64At(i);
        proof = e.inputProof();
    }

    function _submitAs(uint256 r, address who, uint64[] memory vals, bool isDebtorRow) internal {
        (externalEuint64[] memory encs, bytes memory proof) = _encRow(vals, who);
        vm.prank(who);
        nettle.submitRow(r, encs, proof, isDebtorRow);
    }

    /// m[i][j] = what desk i owes desk j. Desk i submits debtor row m[i][*] and creditor row m[*][i].
    function _submitMatrix(uint256 r, uint64[][] memory m) internal {
        _submitMatrixWithCreditorOverride(r, m, type(uint256).max, 0, 0);
    }

    /// Same, but desk `creditor`'s creditor-side entry for `debtor` is replaced by `value`
    /// (i.e. creditor claims `value` is owed to it by `debtor`). debtor == max means no override.
    function _submitMatrixWithCreditorOverride(
        uint256 r,
        uint64[][] memory m,
        uint256 debtor,
        uint256 creditor,
        uint64 value
    ) internal {
        uint256 n = m.length;
        for (uint256 i = 0; i < n; i++) {
            uint64[] memory drow = new uint64[](n);
            uint64[] memory crow = new uint64[](n);
            for (uint256 j = 0; j < n; j++) {
                drow[j] = m[i][j];
                crow[j] = m[j][i];
            }
            if (debtor != type(uint256).max && i == creditor) crow[debtor] = value;
            _submitAs(r, desks[i], drow, true);
            _submitAs(r, desks[i], crow, false);
        }
    }

    function _reconcileAll(uint256 r) internal {
        address[] memory ms = nettle.membersOf(r);
        for (uint256 i = 0; i < ms.length; i++) nettle.reconcileRow(r, ms[i]);
    }

    function _finalizeReconciliation(uint256 r) internal {
        (bool clear, bytes memory proof) = decryptPublicWithSignatures(nettle.allMatchedOf(r));
        nettle.finalizeReconciliation(r, clear, proof);
    }

    function _computeAll(uint256 r) internal {
        address[] memory ms = nettle.membersOf(r);
        for (uint256 i = 0; i < ms.length; i++) nettle.computeNet(r, ms[i]);
    }

    /// Desk i decrypts its own net (ACL-enforced, signed with deskKeys[i]).
    function _netOf(uint256 r, uint256 i) internal returns (uint64 debit, uint64 credit) {
        (euint64 d, euint64 c) = nettle.netOf(r, desks[i]);
        debit = decrypt(d, address(nettle), deskKeys[i]);
        credit = decrypt(c, address(nettle), deskKeys[i]);
    }

    function _runToPayingIn(uint64[][] memory m, bool publishTotals) internal returns (uint256 r) {
        r = _openRound(m.length, publishTotals);
        _submitMatrix(r, m);
        _reconcileAll(r);
        _finalizeReconciliation(r);
        _computeAll(r);
    }

    /// Headline demo matrix, desks A-E = 0-4, 6-decimal units. Gross 4.2M, sum of net debits 180k.
    function _demoMatrix() internal pure returns (uint64[][] memory m) {
        m = new uint64[][](5);
        for (uint256 i = 0; i < 5; i++) m[i] = new uint64[](5);
        m[0][1] = 800_000e6; // A -> B
        m[1][2] = 800_000e6; // B -> C
        m[2][3] = 800_000e6; // C -> D
        m[3][4] = 800_000e6; // D -> E
        m[4][0] = 800_000e6; // E -> A
        m[0][2] = 100_000e6; // A -> C
        m[3][0] = 20_000e6; // D -> A
        m[1][4] = 80_000e6; // B -> E
    }

    function _payInAll(uint256 r) internal {
        address[] memory ms = nettle.membersOf(r);
        for (uint256 i = 0; i < ms.length; i++) nettle.payIn(r, ms[i]);
    }

    function _finalizePayIn(uint256 r) internal {
        (bool clear, bytes memory proof) = decryptPublicWithSignatures(nettle.allPaidOf(r));
        nettle.finalizePayIn(r, clear, proof);
    }

    function _payOutAll(uint256 r) internal {
        address[] memory ms = nettle.membersOf(r);
        for (uint256 i = 0; i < ms.length; i++) nettle.payOut(r, ms[i]);
    }

    function _refundAll(uint256 r) internal {
        address[] memory ms = nettle.membersOf(r);
        for (uint256 i = 0; i < ms.length; i++) nettle.refund(r, ms[i]);
    }

    /// payIn all -> finalize (must be true) -> payOut all.
    function _settleAll(uint256 r) internal {
        _payInAll(r);
        _finalizePayIn(r);
        _payOutAll(r);
    }

    function _balanceOf(uint256 i) internal returns (uint64) {
        return decrypt(token.confidentialBalanceOf(desks[i]), address(token), deskKeys[i]);
    }

    function _poolBalance() internal returns (uint64) {
        return decryptPublic(nettle.exposePoolBalance());
    }
}
