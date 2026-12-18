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
        mapping(address => euint64) owes;
        mapping(address => euint64) owed;
        euint64 totalGross;
    }

    IERC7984 public immutable token;
    uint256 internal nextRound;
    mapping(uint256 => Round) internal rounds;

    error NotMember();
    error NotOperator();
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

    function expire(uint256 r) external {
        if (r >= nextRound) revert UnknownRound();
        Round storage rd = rounds[r];
        if (block.timestamp <= rd.deadline) revert DeadlineNotPassed();
        Phase p = rd.phase;
        if (
            p == Phase.Proposed || p == Phase.Submitting || p == Phase.Reconciling || p == Phase.RevealPending
        ) {
            _setPhase(r, rd, Phase.Failed);
        } else if (p == Phase.PayingIn || p == Phase.PaymentRevealPending) {
            _setPhase(r, rd, Phase.Refunding);
        } else {
            revert NotExpirable();
        }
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
