# Nettle leakage analysis

Nettle performs confidential multilateral netting of stablecoin obligations between 4 to 8 trading desks on BSC testnet (chain 97), using Zama fhEVM. This document says what each party can and cannot learn, and names the test that demonstrates each claim. A claim with no test is marked as an assumption.

**Netting without FHE is self-defeating — it would publish the exact graph the product exists to protect.**

Test names are written as file path, `::`, test name. All of them exist in `forge test --list` as of this commit. The tests run on the local `@fhevm/forge` stack, which deploys cleartext variants of Zama's host contracts (including the ACL, which enforces allow checks and emits the `Allowed` / `AllowedForDecryption` events the audit decodes), not on chain 97; contracts are not yet deployed to testnet.

## 1. What is on chain

A round has `n` members (`MIN_MEMBERS = 4`, `MAX_MEMBERS = 8`). Each member submits two full rows of `n-1` encrypted entries: a debtor row (what I owe each member) and a creditor row (what each member owes me). Zeros are submitted too, so no entry is distinguishable from another. The contract checks under encryption that the two sides agree, computes each member's net into two encrypted accumulators, and settles through a pool: every member pays in exactly once and is paid out exactly once, so the token transfer pattern is the same for debtors and creditors.

Public events carry only a round id, a member address and a phase: `RoundCreated`, `Accepted`, `RowSubmitted(r, member, isDebtorRow)`, `RowReconciled(r, debtor)`, `NetComputed`, `PaidIn`, `PaidOut`, `Refunded`, `PhaseChanged`. No event or function takes or returns a (debtor, creditor) pair.

## 2. Per-role table

| Role | Learns | Cannot learn | Evidence |
|---|---|---|---|
| Outside observer / round proposer | Member list; round timing; that every member submitted two rows; one pay-in and one pay-out transfer per member (amounts hidden by ERC-7984); the "books match" bit; the "everyone paid" bit; with `publishTotals`, total gross and total net | Any obligation, any edge, any desk's net or direction | `test/NettleSubmit.t.sol::test_submitRow_eventHasNoCounterparty` (submit events are `(r, member, isDebtorRow)` and nothing else); `test/NettleSettle.t.sol::test_settle_uniformTransferPattern` (each of 5 members has exactly 1 transfer in and 1 transfer out); `test/NettleAcl.t.sol::test_aclAllowSetIsExact` (the only publicly decryptable handles are the ones listed in section 3); `test/NettleNet.t.sol::test_net_ownerOnly` (a non-member cannot decrypt a net, and nets are never publicly decryptable) |
| Member | Its own rows; its own net (a function of its own rows); for each counterparty, whether that counterparty's claim matched its own | Any other desk's obligations, net or direction | `test/NettleNet.t.sol::test_net_ownerOnly` (another member cannot decrypt desk 0's net); `test/NettleReconcile.t.sol::test_pairBit_readableByPairOnly` (a pair-match bit is readable by the two parties only, a third member is refused, and it is never public); `test/NettleAcl.t.sol::test_aclAllowSetIsExact` (the complete set of persistent decrypt rights) |
| Coalition of all but two members, `publishTotals = false` | Each coalition member's own view only | Anything about the remaining two beyond that | Follows from the exact ACL set (a member's rights cover only its own nets, its own pair bits and its own transferred and balance handles); no dedicated collusion test. Stated as an assumption resting on `test_aclAllowSetIsExact_withoutPublishedTotals` |
| Coalition of all but two members, `publishTotals = true` | The sum of the two remaining members' obligations to each other (total gross minus everything the coalition knows); and, from `totalNet` combined with the coalition's own nets, often their difference too, and so each direction's amount | Nothing is guaranteed about the remaining pair. Treat their mutual obligations as exposed to such a coalition | Arithmetic consequence of publishing `totalGross` and `totalNet`; not hidden by design. See residual R1 |

### The exact ACL set

`test/NettleAcl.t.sol::test_aclAllowSetIsExact` runs a full 5-desk round from `createRound` to `Settled` and decodes the host ACL's real `Allowed` and `AllowedForDecryption` events. Compared against an independently built expectation:

- Persistent (handle, EOA) pairs collapse to exactly 70 = 5 members x (2 nets + 8 pair-match bits + 2 transferred handles + 2 balance handles).
- The publicly decryptable set is exactly {allMatched, allPaid, totalGross, totalNet} with `publishTotals`, and exactly {allMatched, allPaid} without it (`test/NettleAcl.t.sol::test_aclAllowSetIsExact_withoutPublishedTotals`).
- Any unexpected pair, or any expected pair that is missing, fails the test.

During development we also mutated the contract to confirm the audit has teeth: adding one extra `allow`, allowing a pre-select intermediate to a member, and calling `makePubliclyDecryptable` on `owes` were each caught. These mutation runs were manual and are not committed as tests; treat them as a development check, not a standing guarantee.

Limitation of the audit: `FHE.allowTransient` emits no event, so transient grants are not visible in the log. A transient grant cannot outlive its transaction, so it cannot confer decrypt rights afterwards. `test/Isolation.t.sol::test_transientAllowDoesNotSurviveTopLevelCall` and `test/Isolation.t.sol::test_transientAllowIsVisibleWithinSameCall` demonstrate that transient grants exist only within the call. Nettle uses `allowTransient` only to hand a handle to the token for one transfer: `netDebit` in `payIn`, `netCredit` in `payOut`, and the received amount `sent` in `refund`.

Scope of the audit: logs are recorded from `createRound` onward. Pre-round fixture mints are excluded, so each desk's balance handle from its own mint is not counted.

## 3. What is published, deliberately

| Value | Revealed to | What it tells an observer | Test |
|---|---|---|---|
| `allMatched` | Everyone, after all `n` rows are reconciled | Whether every pair of books agreed. A `false` says some pair disagreed, not which | `test/NettleReconcile.t.sol::test_oneMismatch_fails`, `test/NettleReconcile.t.sol::test_reveal_onlyAfterAllRows`, `test/NettleReconcile.t.sol::test_finalize_badProofReverts`, `test/NettleReconcile.t.sol::test_finalize_flippedCleartextReverts` |
| `allPaid` | Everyone, after all `n` pay-ins | Whether every member funded its pay-in. A `false` says someone fell short, not who | `test/NettleSettle.t.sol::test_shortFundedDebtor_unwinds`, `test/NettleSettle.t.sol::test_finalizePayIn_wrongClearValueReverts` |
| `totalGross`, `totalNet` (opt-in via `publishTotals`) | Everyone, only after the last net is computed | The headline number (the demo round shows 4,200,000 gross, 180,000 net). Nothing about any one desk, except under collusion (R1) | `test/NettleNet.t.sol::test_demoMatrix_headline`, `test/NettleNet.t.sol::test_totals_privateUntilLastNet`, `test/NettleNet.t.sol::test_totals_privateWhenNotPublished` |

`publishTotals` is fixed at round creation and visible before anyone accepts. A desk that does not want totals published does not accept.

The reveals are verified on chain: `finalizeReconciliation` and `finalizePayIn` check the KMS decryption proof with `FHE.checkSignatures`, and a bad proof or a flipped cleartext reverts (`test_finalize_badProofReverts`, `test_finalize_flippedCleartextReverts`, `test_finalizePayIn_wrongClearValueReverts`).

## 4. Why a member's net tells it nothing new

A member's net is `sum(what it owes) - sum(what it is owed)`, computed only from the member's own two rows (its own debtor row and its own creditor row). The member already knows both rows, so decrypting its own net adds no information about any other pair. This replaces the older argument that N-1 net equations are underdetermined against N(N-1)/2 unknowns: with full two-sided rows, the member's net is not an extra equation at all. Evidence that the net is exactly this function: `test/NettleNet.t.sol::test_briefExample_creditor`, `test/NettleNet.t.sol::test_threeCycle_netsZero`, `test/NettleProperties.t.sol::testFuzz_netsBalance`.

## 5. The wrapped-intermediate trap

`FHE.sub` on `euint64` wraps silently and there are no signed encrypted integers, so the contract computes both `owes - owed` and `owed - owes` and keeps one with `FHE.select`. The discarded one is a wrapped value that encodes the true difference.

Example from `sim/nettle_sim.py` (and the matrix in `test/NettleNet.t.sol::test_briefExample_creditor`): a desk owes 500 and is owed 1,200. Its net credit is 700. The discarded `owes - owed` is `2^64 - 700`. Anyone who can decrypt that intermediate recovers the net, and for a desk whose direction is hidden it also reveals the direction.

The intermediate must therefore never be allowed to anyone, and never made publicly decryptable. What proves it never escapes: the exact ACL set above. Every handle that gains an `Allowed` event is in the expected set, and the pre-select intermediates are not in it. `sim/nettle_sim.py` separately checks the two-accumulator design against `uint64` wrap-around over 20,000 random rounds (0 invariant violations). Only the select result (`netDebit`, `netCredit`) is ever granted. Entries are clamped to `MAX_OBLIGATION = 1e15` and member count is at most 8, so accumulators cannot wrap (`test/NettleSubmit.t.sol::test_submitRow_clampsAboveMax`, `test/NettleReconcile.t.sol::test_clampedEntriesStillMatch`).

Value properties that hold under fuzzing: `test/NettleProperties.t.sol::testFuzz_netDebitBoundedByOwes`, `test/NettleProperties.t.sol::testFuzz_settlementConserves`, `test/NettleSettle.t.sol::test_settle_conservesValue`.

## 6. Residuals checklist

Each item is a leak or limit a judge may find. Mitigation, or "accepted for testnet", is stated.

| # | Residual | Detail | Status |
|---|---|---|---|
| R1 | `publishTotals` plus collusion | With totals public, a coalition of all but two members subtracts everything it knows from `totalGross` and recovers the exact total between the remaining two; using `totalNet` and its own nets it can often also recover the difference, and so each direction's amount. Mitigation: the flag is opt-in, visible before `accept`, `MIN_MEMBERS = 4`, and consent is required from every member. Test: none for the collusion arithmetic itself; stated as an assumption | Mitigated by consent; accepted for the demo round |
| R2 | The default bit | `allPaid = false` reveals that someone failed to fund, not who. `test/NettleSettle.t.sol::test_shortFundedDebtor_unwinds` shows the round unwinds with exact refunds | Accepted; see also R9 |
| R3 | Deadline-expiry signal | After a phase deadline anyone may call `expire`. This reveals that some member did not act in time, not who or what. `test/NettleRound.t.sol::test_expire_allPhases`, `test/NettleRound.t.sol::test_expire_beforeDeadlineReverts`. Per-member events show who did act (R6), so the absent member can be inferred | Accepted for testnet |
| R4 | Submission timing | `RowSubmitted(r, member, isDebtorRow)` and `Accepted` events carry block timestamps, so who submitted and accepted when is public. Not amounts or counterparties. Mitigation on a production path: batch submissions or relay through a shared submitter | Accepted for testnet |
| R5 | Public member list | `RoundCreated` and the member getters expose which addresses are in the round. The market learns that these desks settle together. Not who owes whom. Mitigation on a production path: fresh per-round desk addresses | Accepted for testnet |
| R6 | Per-member action timing in public events | All events name the acting member and phase (`Accepted`, `RowSubmitted`, `RowReconciled`, `NetComputed`, `PaidIn`, `PaidOut`, `Refunded`, `PhaseChanged`). The public sees membership, phase timing and who acted when, never amounts or counterparties. `test/NettleSubmit.t.sol::test_submitRow_eventHasNoCounterparty` covers the submit events only; the other events' shapes are read from the contract source | Accepted for testnet |
| R7 | Test-token mint amounts are public | `TestUSD.mint(to, uint64 amount)` takes a cleartext amount, so a desk's starting balance is visible on chain (`MINT_CAP` 1,000,000e6 per call). `test/TestUSD.t.sol::test_mint_revertsAboveCap`. Testnet artifact; a production ERC-7984 stablecoin would not expose balances this way. Settlement amounts themselves stay encrypted | Accepted for testnet |
| R8 | Proposer chooses membership | The round proposer (the contract stores this address in a field and getter still named `operator` / `operatorOf`; the name is historical and grants nothing) proposes the member list and could pad it with its own addresses to widen what totals reveal. Mitigation: submission only opens after all `n` members call `accept` (`test/NettleRound.t.sol::test_lastAcceptOpensSubmission`, `test/NettleRound.t.sol::test_accept_onlyMembers`), so a desk declines a list it does not trust. `test/NettleRound.t.sol::test_operatorMayBeMember` shows the proposer may itself be a member and must accept like any other. That the proposer sees nothing beyond the observer view is an assumption supported by the exact ACL set (it grants rights only to member addresses, so a non-member proposer holds none) | Mitigated by consent |
| R9 | Griefing by underfunded pay-in | A member can deliberately underfund its pay-in to force the round to unwind. Funds are refunded exactly (`test/NettleSettle.t.sol::test_shortFundedDebtor_unwinds`, `test/NettleRound.t.sol::test_expire_partialPayIn_refundsThenUnwinds`), but the round fails. Mitigation: members consent to future rounds and can decline a desk that does this; off-chain consequences | Accepted for testnet |
| R10 | Refund path is not uniform | `test/NettleSettle.t.sol::test_settle_uniformTransferPattern` covers the settle path (one transfer in and one out per member). On the refund path only members who actually paid in receive a refund, so `Refunded` events reveal who paid in. When `allPaid` is false this may hint at who underfunded. Not tested for uniformity; stated as a known asymmetry | Accepted for testnet |
| R11 | A mismatch is public as a bit | `allMatched = false` ends the round in `Failed`. The public learns that some pair disagreed; each member learns which of its own pairs disagreed (`test_pairBit_readableByPairOnly`); nobody else learns which pair | Accepted by design; mainnet path in MAINNET.md |
| R12 | Cost and size limits are not leaks but bound the cover set | `MAX_MEMBERS = 8`. A small round hides each desk among at most 8 | See `docs/costs.md` |

Nothing in this list involves a per-pair fact reaching the public: no event, calldata or public decryption names a (debtor, creditor) pair or depends on a single pair's value.

## 7. Assumptions this analysis rests on

- The Zama fhEVM host, ACL and KMS behave as documented, and the KMS and relayer remain available and honest for decryption. These are trust assumptions, not tested here.
- The local test harness (`@fhevm/forge`) deploys cleartext variants of the host contracts, including the ACL. The audit decodes that ACL's real `Allowed` / `AllowedForDecryption` event stream, and assumes the production ACL grants and emits the same way. It runs on a local chain, not chain 97. A chain-97 repeat of the audit is pending the testnet deployment: `npx tsx scripts/audit-acl.ts --live --round <r>` runs it from public logs, and `npx tsx scripts/audit-acl.ts --file web/src/audit/recorded-31337.json` replays the recorded local round (`PER_MEMBER_EXACT`, `NO_OUTSIDER_GRANTS`, `PUBLIC_SET_SIZE`; currently 5x14/14, 70 pairs, 0 outsiders, 4 public).
- Network-level metadata (IP addresses of members submitting, relayer logs) is out of scope.
- The `euint64` encrypted entries are sent with input proofs; `test/NettleSubmit.t.sol::test_submitRow_revertsOnForeignProof` shows a proof bound to another sender is refused.
