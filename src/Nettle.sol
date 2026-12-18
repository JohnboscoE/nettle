// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";

/// @notice Confidential multilateral netting rounds on fhEVM.
contract Nettle is ZamaBscConfig {
    enum Phase {
        Proposed,
        Submitting,
        Reconciling,
        RevealPending,
        Netting,
        PayingIn,
        PaymentRevealPending,
        PayingOut,
        Refunding,
        Settled,
        Unwound,
        Failed
    }

    uint256 public constant MIN_MEMBERS = 4;
    uint256 public constant MAX_MEMBERS = 8;
    uint64 public constant MAX_OBLIGATION = 1e15;

    struct Round {
        address operator;
        Phase phase;
        uint64 deadline;
        uint32 phaseWindow;
        bool publishTotals;
        address[] members;
        mapping(address => bool) isMember;
        mapping(address => bool) accepted;
        uint256 acceptCount;
        ebool allMatched;
        ebool allPaid;
        uint256 rowsIn;
        mapping(address => bool) debtorRowIn;
        mapping(address => bool) creditorRowIn;
        mapping(address => mapping(address => euint64)) debtorClaim; // [debtor][creditor]
        mapping(address => mapping(address => euint64)) creditorClaim; // [debtor][creditor]
        mapping(address => bool) rowChecked;
        uint256 rowsChecked;
        mapping(address => mapping(address => ebool)) pairMatch; // [debtor][creditor]
        mapping(address => euint64) owes;
        mapping(address => euint64) owed;
        euint64 totalGross;
        mapping(address => euint64) netDebit;
        mapping(address => euint64) netCredit;
        mapping(address => bool) netDone;
        uint256 netsDone;
        euint64 totalNet;
        mapping(address => bool) paidIn;
        mapping(address => euint64) sent; // what the pool actually received from each member
        uint256 paidInCount;
        mapping(address => bool) paidOut;
        uint256 paidOutCount;
        mapping(address => bool) refunded;
        uint256 refundedCount;
    }

    IERC7984 public immutable token;
    uint256 internal nextRound;
    mapping(uint256 => Round) internal rounds;

    error NotMember();
    error NotPaidIn();
    error WrongPhase(Phase expected, Phase actual);
    error AlreadyDone();
    error BadMemberCount();
    error DuplicateMember();
    error ZeroAddress();
    error DeadlineNotPassed();
    error NotExpirable();
    error UnknownRound();
    error RowLengthMismatch();

    event RoundCreated(uint256 indexed r, address indexed operator, uint256 memberCount, bool publishTotals);
    event Accepted(uint256 indexed r, address indexed member);
    event RowSubmitted(uint256 indexed r, address indexed member, bool isDebtorRow);
    event RowReconciled(uint256 indexed r, address indexed debtor);
    event NetComputed(uint256 indexed r, address indexed member);
    event PaidIn(uint256 indexed r, address indexed member);
    event PaidOut(uint256 indexed r, address indexed member);
    event Refunded(uint256 indexed r, address indexed member);
    event PhaseChanged(uint256 indexed r, Phase phase);

    constructor(IERC7984 token_) {
        token = token_;
    }

    function createRound(address[] calldata members, bool publishTotals, uint32 phaseWindow)
        external
        returns (uint256 r)
    {
        uint256 n = members.length;
        if (n < MIN_MEMBERS || n > MAX_MEMBERS) revert BadMemberCount();
        r = nextRound++;
        Round storage rd = rounds[r];
        for (uint256 i = 0; i < n; i++) {
            address m = members[i];
            if (m == address(0)) revert ZeroAddress();
            if (rd.isMember[m]) revert DuplicateMember();
            rd.isMember[m] = true;
            rd.members.push(m);
        }
        rd.operator = msg.sender;
        rd.publishTotals = publishTotals;
        rd.phaseWindow = phaseWindow;
        rd.allMatched = FHE.asEbool(true);
        FHE.allowThis(rd.allMatched);
        rd.allPaid = FHE.asEbool(true);
        FHE.allowThis(rd.allPaid);
        emit RoundCreated(r, msg.sender, n, publishTotals);
        _setPhase(r, rd, Phase.Proposed);
    }

    function accept(uint256 r) external {
        Round storage rd = rounds[r];
        if (!rd.isMember[msg.sender]) revert NotMember();
        if (rd.phase != Phase.Proposed) revert WrongPhase(Phase.Proposed, rd.phase);
        if (rd.accepted[msg.sender]) revert AlreadyDone();
        rd.accepted[msg.sender] = true;
        rd.acceptCount++;
        emit Accepted(r, msg.sender);
        if (rd.acceptCount == rd.members.length) _setPhase(r, rd, Phase.Submitting);
    }

    /// @notice Submit one full row (zeros included), one entry per member in member order.
    /// Debtor row: what I owe each member. Creditor row: what each member owes me.
    function submitRow(uint256 r, externalEuint64[] calldata encs, bytes calldata proof, bool isDebtorRow)
        external
    {
        Round storage rd = rounds[r];
        if (!rd.isMember[msg.sender]) revert NotMember();
        if (rd.phase != Phase.Submitting) revert WrongPhase(Phase.Submitting, rd.phase);
        uint256 n = rd.members.length;
        if (encs.length != n) revert RowLengthMismatch();
        if (isDebtorRow) {
            if (rd.debtorRowIn[msg.sender]) revert AlreadyDone();
            rd.debtorRowIn[msg.sender] = true;
        } else {
            if (rd.creditorRowIn[msg.sender]) revert AlreadyDone();
            rd.creditorRowIn[msg.sender] = true;
        }

        euint64 acc = FHE.asEuint64(0);
        bool total = isDebtorRow && rd.publishTotals;
        euint64 gross = total ? rd.totalGross : euint64.wrap(0);
        if (total && !FHE.isInitialized(gross)) gross = FHE.asEuint64(0);
        for (uint256 j = 0; j < n; j++) {
            address other = rd.members[j];
            if (other == msg.sender) continue; // self entry skipped, never decoded
            euint64 v = FHE.min(FHE.fromExternal(encs[j], proof), MAX_OBLIGATION);
            FHE.allowThis(v);
            // acc sums <= n-1 clamped entries <= 7e15 < 2^64: no wrap
            acc = FHE.add(acc, v);
            if (isDebtorRow) {
                rd.debtorClaim[msg.sender][other] = v;
                // totalGross sums <= n(n-1) clamped entries <= 5.6e16 < 2^64: no wrap
                if (total) gross = FHE.add(gross, v);
            } else {
                rd.creditorClaim[other][msg.sender] = v;
            }
        }
        FHE.allowThis(acc);
        if (isDebtorRow) rd.owes[msg.sender] = acc;
        else rd.owed[msg.sender] = acc;
        if (total) {
            FHE.allowThis(gross);
            rd.totalGross = gross;
        }
        emit RowSubmitted(r, msg.sender, isDebtorRow);
        if (++rd.rowsIn == 2 * n) _setPhase(r, rd, Phase.Reconciling);
    }

    /// @notice Compare both sides' claims for every pair in `debtor`'s row. Per-pair bits are
    /// readable only by the two parties; only the AND of everything is made public.
    function reconcileRow(uint256 r, address debtor) external {
        if (r >= nextRound) revert UnknownRound();
        Round storage rd = rounds[r];
        if (rd.phase != Phase.Reconciling) revert WrongPhase(Phase.Reconciling, rd.phase);
        if (!rd.isMember[debtor]) revert NotMember();
        if (rd.rowChecked[debtor]) revert AlreadyDone();
        rd.rowChecked[debtor] = true;
        uint256 n = rd.members.length;
        ebool all = rd.allMatched;
        for (uint256 j = 0; j < n; j++) {
            address creditor = rd.members[j];
            if (creditor == debtor) continue; // self entry never submitted
            ebool m = FHE.eq(rd.debtorClaim[debtor][creditor], rd.creditorClaim[debtor][creditor]);
            FHE.allowThis(m);
            FHE.allow(m, debtor);
            FHE.allow(m, creditor);
            rd.pairMatch[debtor][creditor] = m;
            all = FHE.and(all, m);
        }
        rd.allMatched = all;
        FHE.allowThis(all);
        emit RowReconciled(r, debtor);
        if (++rd.rowsChecked == n) {
            FHE.makePubliclyDecryptable(all);
            _setPhase(r, rd, Phase.RevealPending);
        }
    }

    /// @notice Accept the publicly decrypted aggregate, proven by the KMS signatures.
    function finalizeReconciliation(uint256 r, bool matched, bytes calldata decryptionProof) external {
        if (r >= nextRound) revert UnknownRound();
        Round storage rd = rounds[r];
        if (rd.phase != Phase.RevealPending) revert WrongPhase(Phase.RevealPending, rd.phase);
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(rd.allMatched);
        FHE.checkSignatures(handles, abi.encode(matched), decryptionProof);
        _setPhase(r, rd, matched ? Phase.Netting : Phase.Failed);
    }

    /// @notice Compute one member's net from its two accumulators. No signed type exists and
    /// FHE.sub wraps, so the net is never formed as a signed value: both differences are
    /// computed and `select` keeps the one that did not wrap.
    function computeNet(uint256 r, address p) external {
        if (r >= nextRound) revert UnknownRound();
        Round storage rd = rounds[r];
        if (rd.phase != Phase.Netting) revert WrongPhase(Phase.Netting, rd.phase);
        if (!rd.isMember[p]) revert NotMember();
        if (rd.netDone[p]) revert AlreadyDone();
        rd.netDone[p] = true;

        euint64 owes = rd.owes[p];
        euint64 owed = rd.owed[p];
        ebool isDebtor = FHE.gt(owes, owed);
        // debit/credit wrap BY DESIGN on the non-selected side (accumulators <= 7e15 < 2^64, so the
        // selected side never wraps). They are local, never stored, allowed or made public: the
        // wrapped value (2^64 - net) would leak the exact net.
        euint64 debit = FHE.sub(owes, owed);
        euint64 credit = FHE.sub(owed, owes);
        euint64 zero = FHE.asEuint64(0);
        euint64 nd = FHE.select(isDebtor, debit, zero);
        euint64 nc = FHE.select(isDebtor, zero, credit);
        FHE.allowThis(nd);
        FHE.allowThis(nc);
        FHE.allow(nd, p);
        FHE.allow(nc, p);
        rd.netDebit[p] = nd;
        rd.netCredit[p] = nc;

        if (rd.publishTotals) {
            euint64 tn = rd.totalNet;
            if (!FHE.isInitialized(tn)) tn = FHE.asEuint64(0);
            // totalNet sums netDebit <= owes (clamped) per member, total <= 5.6e16 < 2^64: no wrap
            tn = FHE.add(tn, nd);
            FHE.allowThis(tn);
            rd.totalNet = tn;
        }
        emit NetComputed(r, p);
        if (++rd.netsDone == rd.members.length) {
            if (rd.publishTotals) {
                FHE.makePubliclyDecryptable(rd.totalGross);
                FHE.makePubliclyDecryptable(rd.totalNet);
            }
            _setPhase(r, rd, Phase.PayingIn);
        }
    }

    /// @notice Net handles are public by design; the ACL (owner + contract only) is the protection.
    function netOf(uint256 r, address p) external view returns (euint64 netDebit, euint64 netCredit) {
        Round storage rd = rounds[r];
        return (rd.netDebit[p], rd.netCredit[p]);
    }

    function totalsOf(uint256 r) external view returns (euint64 gross, euint64 net) {
        Round storage rd = rounds[r];
        return (rd.totalGross, rd.totalNet);
    }

    function pairMatchOf(uint256 r, address debtor, address creditor) external view returns (ebool) {
        return rounds[r].pairMatch[debtor][creditor];
    }

    function allMatchedOf(uint256 r) external view returns (ebool) {
        return rounds[r].allMatched;
    }

    /// @notice Pull `p`'s net debit (an encrypted 0 for net creditors) into the pool. ERC-7984 moves 0
    /// instead of reverting on a short balance, so the amount actually received is compared to the
    /// debit and folded into one "everyone paid" bit; nothing is paid out before that bit is proven.
    function payIn(uint256 r, address p) external {
        if (r >= nextRound) revert UnknownRound();
        Round storage rd = rounds[r];
        if (rd.phase != Phase.PayingIn) revert WrongPhase(Phase.PayingIn, rd.phase);
        if (!rd.isMember[p]) revert NotMember();
        if (rd.paidIn[p]) revert AlreadyDone();
        rd.paidIn[p] = true;
        euint64 debit = rd.netDebit[p];
        FHE.allowTransient(debit, address(token));
        euint64 got = token.confidentialTransferFrom(p, address(this), debit);
        FHE.allowThis(got);
        rd.sent[p] = got;
        ebool ok = FHE.and(rd.allPaid, FHE.eq(got, debit));
        FHE.allowThis(ok);
        rd.allPaid = ok;
        emit PaidIn(r, p);
        if (++rd.paidInCount == rd.members.length) {
            FHE.makePubliclyDecryptable(ok);
            _setPhase(r, rd, Phase.PaymentRevealPending);
        }
    }

    /// @notice Accept the publicly decrypted "everyone paid" bit, proven by the KMS signatures.
    function finalizePayIn(uint256 r, bool allPaid, bytes calldata decryptionProof) external {
        if (r >= nextRound) revert UnknownRound();
        Round storage rd = rounds[r];
        if (rd.phase != Phase.PaymentRevealPending) revert WrongPhase(Phase.PaymentRevealPending, rd.phase);
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(rd.allPaid);
        FHE.checkSignatures(handles, abi.encode(allPaid), decryptionProof);
        _setPhase(r, rd, allPaid ? Phase.PayingOut : _refundOrUnwind(rd));
    }

    /// @notice Pay `p` its net credit (an encrypted 0 for net debtors).
    function payOut(uint256 r, address p) external {
        if (r >= nextRound) revert UnknownRound();
        Round storage rd = rounds[r];
        if (rd.phase != Phase.PayingOut) revert WrongPhase(Phase.PayingOut, rd.phase);
        if (!rd.isMember[p]) revert NotMember();
        if (rd.paidOut[p]) revert AlreadyDone();
        rd.paidOut[p] = true;
        euint64 credit = rd.netCredit[p];
        FHE.allowTransient(credit, address(token));
        token.confidentialTransfer(p, credit);
        emit PaidOut(r, p);
        if (++rd.paidOutCount == rd.members.length) _setPhase(r, rd, Phase.Settled);
    }

    /// @notice Return exactly what the pool received from `p`.
    function refund(uint256 r, address p) external {
        if (r >= nextRound) revert UnknownRound();
        Round storage rd = rounds[r];
        if (rd.phase != Phase.Refunding) revert WrongPhase(Phase.Refunding, rd.phase);
        if (!rd.paidIn[p]) revert NotPaidIn(); // also covers non-members
        if (rd.refunded[p]) revert AlreadyDone();
        rd.refunded[p] = true;
        euint64 amt = rd.sent[p];
        FHE.allowTransient(amt, address(token));
        token.confidentialTransfer(p, amt);
        emit Refunded(r, p);
        if (++rd.refundedCount == rd.paidInCount) _setPhase(r, rd, Phase.Unwound);
    }

    function allPaidOf(uint256 r) external view returns (ebool) {
        return rounds[r].allPaid;
    }

    /// @dev Refunding needs at least one paid-in member to refund; otherwise nothing is held.
    function _refundOrUnwind(Round storage rd) internal view returns (Phase) {
        return rd.paidInCount == 0 ? Phase.Unwound : Phase.Refunding;
    }

    function expire(uint256 r) external {
        if (r >= nextRound) revert UnknownRound();
        Round storage rd = rounds[r];
        Phase p = rd.phase;
        bool early = p == Phase.Proposed || p == Phase.Submitting || p == Phase.Reconciling || p == Phase.RevealPending;
        bool paying = p == Phase.PayingIn || p == Phase.PaymentRevealPending;
        if (!early && !paying) revert NotExpirable();
        if (block.timestamp <= rd.deadline) revert DeadlineNotPassed();
        _setPhase(r, rd, early ? Phase.Failed : _refundOrUnwind(rd));
    }

    function roundCount() external view returns (uint256) {
        return nextRound;
    }

    function phaseOf(uint256 r) external view returns (Phase) {
        return rounds[r].phase;
    }

    function membersOf(uint256 r) external view returns (address[] memory) {
        return rounds[r].members;
    }

    function deadlineOf(uint256 r) external view returns (uint64) {
        return rounds[r].deadline;
    }

    function operatorOf(uint256 r) external view returns (address) {
        return rounds[r].operator;
    }

    function _setPhase(uint256 r, Round storage rd, Phase p) internal {
        rd.phase = p;
        rd.deadline = uint64(block.timestamp) + rd.phaseWindow;
        emit PhaseChanged(r, p);
    }
}
