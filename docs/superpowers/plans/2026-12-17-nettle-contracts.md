# Nettle Contracts Implementation Plan (Plan 1 of 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nettle's contracts, fully tested locally and live on BSC testnet: one confidential netting round from consent to settlement, plus seeded demo rounds the site will display.

**Architecture:** `Nettle.sol` runs rounds as a phase machine (consent → two-sided full-row submission → encrypted reconciliation → per-member nets → pool settlement) on fhEVM handles. `TestUSD.sol` is a separate OZ ERC-7984 token. Tests use `@fhevm/forge`, which deploys the real fhEVM host contracts inside Foundry on chain 31337 (`ZamaBscConfig` supports 31337). A test-only `NettleHarness` makes internal handles publicly decryptable so values can be asserted.

**Tech Stack:** Solidity 0.8.28, Foundry 1.5.x, `@fhevm/solidity` 0.14.9, `@fhevm/forge` 0.14.1, OZ confidential-contracts 0.5.3, TypeScript scripts (tsx, viem, `@zama-fhe/relayer-sdk` 0.4.5).

**Spec:** `docs/superpowers/specs/2026-12-17-nettle-design.md` — read it first. Section refs below (§n) point there.

**Not in this plan:** the frontend/demo site (Plan 2) and the written submission docs — leakage analysis, PRIOR_ART, README, mainnet section (Plan 3). Both are written after Task 2's numbers exist.

## Global Constraints

- `@fhevm/solidity` exactly `0.14.9`. Never `latest` (resolves to 0.13.4, no BSC support).
- `@fhevm/forge` `0.14.1`, `encrypted-types` `0.0.4`, `@openzeppelin/confidential-contracts` `0.5.3`, `@openzeppelin/contracts` `5.6.1`, `forge-std` `github:foundry-rs/forge-std#v1.11.0`. Install with `npm install --legacy-peer-deps`.
- `npm ls @fhevm/solidity` must show a single `0.14.9`. Exactly one `encrypted-types/` remapping.
- solc `0.8.28` (OZ ERC-7984 needs `^0.8.27`), `evm_version = "cancun"`.
- Every contract inherits `ZamaBscConfig`. No hard-coded fhEVM addresses.
- `TestUSD` and `Nettle` are separate contracts. `Nettle` never inherits ERC-7984.
- Per-transaction ceiling on chain 97: 16,777,216 gas (BEP-652); HCU limits read from the deployed HCULimit contract.
- `MIN_MEMBERS = 4`; `MAX_MEMBERS = 8` until Task 2/Task 9 numbers say otherwise; `MAX_OBLIGATION = 1e15`.
- **No event, public function argument list or public decryption may name or depend on a single (debtor, creditor) pair.** `reconcileRow(r, debtor)` is allowed because every debtor is reconciled.
- **Never `FHE.allow`/`makePubliclyDecryptable` a pre-select intermediate** (`owes−owed`, `owed−owes`).
- Every `FHE.add`/`FHE.sub` carries a one-line comment giving the wrap argument (§5.2).

## Review Focus

1. **A row encrypted for another member or contract** (wrong `msg.sender` in the proof). Expect the whole `submitRow` to revert with no state change. Test: Task 5, `test_submitRow_revertsOnForeignProof`.
2. **Zero address or the operator's own address in the member list.** Zero address must revert. An operator who is also a member is allowed and works like any other member. Test: Task 4, `test_createRound_rejectsZeroAddress`, `test_operatorMayBeMember`.
3. **A member's token-operator approval expires between accept and payIn.** Expect `payIn` to revert for that member, and `expire` after the deadline to move the round to Refunding and refund everyone who paid. Test: Task 8, `test_expiredOperator_refundsPaidMembers`.
4. **Two concurrent rounds with overlapping members sharing the pool.** Expect each round to pay out and refund only its own amounts. Test: Task 8, `test_concurrentRounds_isolatedPool`.
5. **A round in which nobody owes anything** (all-zero matrix). Expect it to reconcile true, all nets 0, every member to transfer an encrypted 0 in and out, and the round to end Settled. Test: Task 9, `test_allZeroRound_settles`.

---

### Task 1: Scaffold and toolchain smoke test

**Files:**
- Create: `package.json`, `foundry.toml`, `remappings.txt`, `.gitignore`, `.env.example`, `test/Smoke.t.sol`
- Move: `ConfidentialNetting.sol` → `reference/ConfidentialNetting.v1.sol` (gitignored; the brief forbids committing the skeleton verbatim); `nettle_sim.py` → `sim/nettle_sim.py` (committed)

**Interfaces:**
- Produces: a working `forge test` with `TestFhevm`; the remappings every later task imports through.

- [ ] **Step 1:** `git init`; `.gitignore`: `node_modules/`, `out/`, `cache/`, `broadcast/*/31337/`, `.env`, `reference/`.
- [ ] **Step 2:** Create `package.json` with the exact versions from Global Constraints plus dev deps `tsx@4.23.16`, `viem@2.58.14`, `@zama-fhe/relayer-sdk@0.4.5`, `dotenv`. Run `npm install --legacy-peer-deps`. Expected: `npm ls @fhevm/solidity` prints only `0.14.9`.
- [ ] **Step 3:** `foundry.toml`: `src="src"`, `test="test"`, `libs=[]`, `solc_version="0.8.28"`, `evm_version="cancun"`, `optimizer=true`, `optimizer_runs=200`, `[fuzz] runs=32` (FHE fuzzing is slow; raise in CI later). `remappings.txt`:
  ```
  forge-std/=node_modules/forge-std/src/
  encrypted-types/=node_modules/encrypted-types/
  @fhevm/solidity/=node_modules/@fhevm/solidity/
  @fhevm/forge/=node_modules/@fhevm/forge/src/
  @openzeppelin/confidential-contracts/=node_modules/@openzeppelin/confidential-contracts/
  @openzeppelin/contracts/=node_modules/@openzeppelin/contracts/
  ```
- [ ] **Step 4: Write the smoke test.** `test/Smoke.t.sol`: an inline contract `Adder is ZamaBscConfig` with `add(externalEuint64 a, externalEuint64 b, bytes proof)` that stores `FHE.add` and makes it publicly decryptable. Test `test_bscConfigWorksLocally`: encrypt 2 and 3 for `alice`, call, `assertEq(decryptPublic(adder.sum()), uint64(5))`.
- [ ] **Step 5:** `forge test --match-contract Smoke -vvv`. Expected: PASS. If `@fhevm/forge` fails to compile under 0.8.28, try `@fhevm/forge@0.14.2` before anything else, and record the result in the commit message.
- [ ] **Step 6:** `.env.example` keys: `BSC_TESTNET_RPC=https://bsc-testnet-rpc.publicnode.com`, `DEPLOYER_PK=`, `DESK1_PK=`…`DESK5_PK=`, `ETHERSCAN_API_KEY=`. Commit: `chore: scaffold foundry + fhevm-forge toolchain`.

### Task 2: Day-1 cost probe and relayer round-trip

**Files:**
- Create: `src/probe/OpProbe.sol`, `test/probe/OpProbe.t.sol`, `script/Probe.s.sol`, `scripts/lib/fhe.ts`, `scripts/roundtrip.ts`, `docs/costs.md`

**Interfaces:**
- Produces: `docs/costs.md` with gas per op (chained and independent) and the HCU ceiling for chained ops, both locally and on chain 97. Also `scripts/lib/fhe.ts` exporting `createFhe(privateKey: Hex): Promise<{ instance: FhevmInstance; account: Address }>`, which Task 10 and Plan 2 reuse.

- [ ] **Step 1:** `OpProbe is ZamaBscConfig` with: `chainMin(uint256 k)`, which does k sequential `FHE.min` on one euint64 (measures depth); `fanAdd(uint256 k)`, which does k independent `FHE.add` of fresh values into separate slots (measures per-op gas without depth); and `store(externalEuint64 v, bytes proof)`, which stores the value and calls `FHE.allowThis` plus `FHE.allow(v, msg.sender)`.
- [ ] **Step 2: Write the probe tests.** `test_gasPerOp`: measure `gasleft()` deltas for k = 1, 10, 40 on both functions, `console2.log` the slope, and assert the slope is > 0. `test_chainedHcuCeiling`: binary-search k in [1, 2000] for the largest `chainMin(k)` that does not revert, then log it.
- [ ] **Step 3:** `forge test --match-contract OpProbe -vv`. Expected: PASS with logged numbers. Record them in `docs/costs.md` under "Local (fhevm-forge)".
- [ ] **Step 4 (needs funded `DEPLOYER_PK`, human-run; line up a second chain-97 faucet before this, per spec §13):** `forge script script/Probe.s.sol --rpc-url $BSC_TESTNET_RPC --broadcast` deploys `OpProbe` and calls `chainMin(10)`, `chainMin(40)`, `fanAdd(10)`, `fanAdd(40)`. Record `gasUsed` from the receipts under "Chain 97".
- [ ] **Step 5:** `scripts/lib/fhe.ts`: build a relayer-sdk instance for chain 97 using the brief §4 values (relayer `https://relayer.testnet.zama.org`, gateway chain 10901, ACL/KMS/InputVerifier addresses), and confirm the SDK's own config names. `scripts/roundtrip.ts`: encrypt 42 for the probe, call `store`, then user-decrypt the handle with the same key. Run `npx tsx scripts/roundtrip.ts`. Expected output: `roundtrip ok: 42`.
- [ ] **Step 6:** In `docs/costs.md`, write the sizing rule and its result: the largest n ≤ 8 such that the estimated `submitRow` (4(n−1) ops, (n−1) chained adds) and `reconcileRow` (2(n−1) ops, (n−1) chained ands) each stay under 70% of the gas cap and of the HCU depth limit. If that n < 8, lower `MAX_MEMBERS` in Task 4 to it. Commit: `feat: day-1 op cost probe and relayer roundtrip`.

### Task 3: TestUSD confidential token

**Files:**
- Create: `src/TestUSD.sol`, `test/TestUSD.t.sol`

**Interfaces:**
- Produces: `contract TestUSD is ERC7984, ZamaBscConfig` with constructor `("Nettle Test USD", "tUSD", "")`, `uint64 public constant MINT_CAP = 1_000_000e6`, and `function mint(address to, uint64 amount) external` (reverts `MintCapExceeded()` above the cap; anyone may call). Inherited and used later: `setOperator(address, uint48)`, `confidentialTransferFrom(address, address, euint64) returns (euint64)`, `confidentialTransfer(address, euint64) returns (euint64)`, `confidentialBalanceOf(address) returns (euint64)`.

- [ ] **Step 1: Write the failing tests.** `test_mint_ownerCanDecryptBalance` (mint 500e6 to alice; decrypting alice's balance with alice's key gives 500e6). `test_mint_revertsAboveCap`. `test_transferFrom_requiresOperator` (expect revert `ERC7984UnauthorizedSpender`). `test_transferFrom_insufficientMovesZero` (alice has 10, operator pulls 20 → transferred decrypts to 0, alice still has 10; this is the silent-zero behavior §4 relies on).
- [ ] **Step 2:** `forge test --match-contract TestUSDTest`. Expected: FAIL (no contract).
- [ ] **Step 3:** Implement `TestUSD`. `mint` calls `_mint(to, FHE.asEuint64(amount))`. Mint amounts are public in calldata; note this for the leakage doc (a production stablecoin's balances would not be).
- [ ] **Step 4:** Run the tests. Expected: PASS. Commit: `feat: TestUSD ERC-7984 test token`.

### Task 4: Nettle rounds, consent and expiry

**Files:**
- Create: `src/Nettle.sol`, `test/harness/NettleHarness.sol`, `test/helpers/NettleFixture.sol`, `test/NettleRound.t.sol`

**Interfaces:**
- Consumes: `TestUSD` (Task 3).
- Produces in `Nettle.sol`:
  - `enum Phase { Proposed, Submitting, Reconciling, RevealPending, Netting, PayingIn, PaymentRevealPending, PayingOut, Refunding, Settled, Unwound, Failed }`
  - `constructor(IERC7984 token)`; `IERC7984 public immutable token`
  - `function createRound(address[] calldata members, bool publishTotals, uint32 phaseWindow) external returns (uint256 r)`: the caller becomes operator. Initializes `allMatched` and `allPaid` to `FHE.asEbool(true)` with `allowThis`. Phase becomes Proposed, `deadline = now + phaseWindow`.
  - `function accept(uint256 r) external`: member only, once. The last accept moves the round to Submitting.
  - `function expire(uint256 r) external`: requires `block.timestamp > deadline`. Proposed, Submitting, Reconciling or RevealPending → Failed. PayingIn or PaymentRevealPending → Refunding. Any other phase → `NotExpirable()`.
  - Every phase change goes through one internal `_setPhase(Round storage, Phase)` that resets the deadline and emits `PhaseChanged(uint256 indexed r, Phase phase)`.
  - Views: `phaseOf(uint256) returns (Phase)`, `membersOf(uint256) returns (address[] memory)`, `deadlineOf(uint256) returns (uint64)`, `operatorOf(uint256) returns (address)`.
  - Errors: `NotMember()`, `NotOperator()`, `WrongPhase(Phase expected, Phase actual)`, `AlreadyDone()`, `BadMemberCount()`, `DuplicateMember()`, `ZeroAddress()`, `DeadlineNotPassed()`, `NotExpirable()`.
  - Events: `RoundCreated(uint256 indexed r, address indexed operator, uint256 memberCount, bool publishTotals)`, `Accepted(uint256 indexed r, address indexed member)`.
  - Storage is `internal`, so the harness can reach the handles.
- Produces in `NettleFixture is TestFhevm`: `token`, `nettle` (a `NettleHarness`), `desks[5]` and `deskKeys[5]` from `makeAddrAndKey`, each minted 1,000,000e6 tUSD. Helper `_openRound(uint256 n, bool publishTotals) returns (uint256 r)`: creates a round of desks[0..n), and each of those desks calls `token.setOperator(address(nettle), type(uint48).max)` and `accept`. The default `phaseWindow` is 1 days.

- [ ] **Step 1: Write the failing tests.** In `NettleRound.t.sol`:
  - `test_createRound_rejectsTooFew` (3 members) and `test_createRound_rejectsTooMany` (MAX_MEMBERS+1), both `BadMemberCount`.
  - `test_createRound_rejectsDuplicate`, `test_createRound_rejectsZeroAddress`.
  - `test_accept_onlyMembers` (`NotMember`), `test_accept_once` (`AlreadyDone`).
  - `test_lastAcceptOpensSubmission` (phase == Submitting only after the n-th accept).
  - `test_operatorMayBeMember`.
  - `test_expire_beforeDeadlineReverts`; `test_expire_proposedFails` (warp past the deadline → Failed).
- [ ] **Step 2:** `forge test --match-contract NettleRound`. Expected: FAIL.
- [ ] **Step 3:** Implement the above in `Nettle.sol`, plus an empty `NettleHarness is Nettle` and `NettleFixture`.
- [ ] **Step 4:** Run the tests. Expected: PASS. Commit: `feat: nettle round lifecycle, consent, expiry`.

### Task 5: Full-row submission

**Files:**
- Modify: `src/Nettle.sol`, `test/harness/NettleHarness.sol`, `test/helpers/NettleFixture.sol`
- Create: `test/NettleSubmit.t.sol`

**Interfaces:**
- Produces: `function submitRow(uint256 r, externalEuint64[] calldata encs, bytes calldata proof, bool isDebtorRow) external` (§5.2). Requires `encs.length == members.length` (`RowLengthMismatch()`). Skips the caller's own index without calling `fromExternal`. Clamps with `FHE.min(v, MAX_OBLIGATION)`. Writes `debtorClaim[me][j]` and accumulates `owes[me]`, or writes `creditorClaim[j][me]` and accumulates `owed[me]`. With `publishTotals`, debtor rows also add into `totalGross`. The 2n-th row moves the round to Reconciling. Event: `RowSubmitted(uint256 indexed r, address indexed member, bool isDebtorRow)`.
- Harness: `exposeOwes(r, p)`, `exposeOwed(r, p)`, `exposeDebtorClaim(r, d, c)`, `exposeCreditorClaim(r, d, c)`. Each calls `makePubliclyDecryptable` and returns the handle. Test-only.
- Fixture: `_submitMatrix(uint256 r, uint64[][] memory m)`, where `m[i][j]` is what desk i owes desk j. Desk i submits debtor row `m[i][*]` and creditor row `m[*][i]`, encrypted with `encryptValues(TypedValue[])` for `address(nettle)` and that desk. `_submitMatrixWithCreditorOverride(r, m, debtor, creditor, value)` is the same except that one creditor-side entry is replaced.

- [ ] **Step 1: Write the failing tests.**
  - `test_submitRow_accumulates` (5 desks, 3-cycle matrix A→B→C→A of 100e6 plus zeros: `exposeOwes(A) == 100e6`, `exposeOwed(A) == 100e6`, `exposeOwes(D) == 0`).
  - `test_submitRow_clampsAboveMax` (entry 2e15 → claim == 1e15).
  - `test_submitRow_rejectsWrongLength`, `test_submitRow_once` (per side), `test_submitRow_nonMember`, `test_submitRow_wrongPhase` (before all accept).
  - `test_submitRow_revertsOnForeignProof` (desk B's encrypted row sent by desk A → revert, `owes(A)` unchanged).
  - `test_lastRowStartsReconciling`.
  - `test_submitRow_eventHasNoCounterparty`: `vm.recordLogs`, then assert the only Nettle event topics are `RowSubmitted` and `PhaseChanged`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement `submitRow` and the harness and fixture helpers.
- [ ] **Step 4:** Run. Expected: PASS. Commit: `feat: two-sided full-row submission`.

### Task 6: Reconciliation and reveal

**Files:**
- Modify: `src/Nettle.sol`, `test/helpers/NettleFixture.sol`
- Create: `test/NettleReconcile.t.sol`

**Interfaces:**
- Produces:
  - `function reconcileRow(uint256 r, address debtor) external` (§5.3): anyone may call, in phase Reconciling, once per debtor. Stores `pairMatch[debtor][j]` with `allowThis` + allow to the debtor and to j. The n-th call does `makePubliclyDecryptable(allMatched)` → RevealPending. Event: `RowReconciled(uint256 indexed r, address indexed debtor)`.
  - `function finalizeReconciliation(uint256 r, bool matched, bytes calldata decryptionProof) external`: `FHE.checkSignatures([allMatched], abi.encode(matched), decryptionProof)`, then `matched ? Netting : Failed`.
  - Views: `pairMatchOf(uint256 r, address debtor, address creditor) returns (ebool)`, `allMatchedOf(uint256 r) returns (ebool)`.
- Fixture: `_reconcileAll(r)` and `_finalizeReconciliation(r)`, which uses `decryptPublicWithSignatures(allMatchedOf(r))`.

- [ ] **Step 1: Write the failing tests.**
  - `test_matchingBooks_reachNetting`.
  - `test_oneMismatch_fails` (override one creditor entry by +1 → Failed).
  - `test_reconcile_beforeAllRowsReverts`, `test_reconcileRow_once`.
  - `test_reveal_onlyAfterAllRows` (after n−1 rows, `decryptPublicWithSignatures` on `allMatched` reverts `CleartextErrorHandleNotAllowedForPublicDecryption`).
  - `test_finalize_badProofReverts` (`InvalidKMSSignatures`), `test_finalize_flippedCleartextReverts` (true signed, false passed).
  - `test_pairBit_readableByPairOnly` (debtor and creditor can decrypt it; a third desk's decrypt reverts).
  - `test_clampedEntriesStillMatch` (both sides 2e15 → reconciles true).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS. Commit: `feat: encrypted two-sided reconciliation with proven reveal`.

### Task 7: Nets and optional totals

**Files:**
- Modify: `src/Nettle.sol`, `test/helpers/NettleFixture.sol`
- Create: `test/NettleNet.t.sol`

**Interfaces:**
- Produces:
  - `function computeNet(uint256 r, address p) external` (§5.5): `gt`, two `sub`s, two `select`s; allow `netDebit`/`netCredit` to the contract and to `p` only. With `publishTotals`, also `totalNet += netDebit`. The n-th call makes `totalGross`/`totalNet` publicly decryptable (if `publishTotals`) → PayingIn. Event: `NetComputed(uint256 indexed r, address indexed member)`.
  - Views: `netOf(uint256 r, address p) returns (euint64 netDebit, euint64 netCredit)` (handles are public by design; the ACL is what protects them, and the demo depends on this) and `totalsOf(uint256 r) returns (euint64 gross, euint64 net)`.
- Fixture: `_computeAll(r)`, `_netOf(r, i) returns (uint64 debit, uint64 credit)` (user-decrypt with `deskKeys[i]`), and `_runToPayingIn(uint64[][] memory m, bool publishTotals) returns (uint256 r)`.

- [ ] **Step 1: Write the failing tests.**
  - `test_threeCycle_netsZero`.
  - `test_briefExample_creditor` (desk owes 500e6, is owed 1200e6 → debit 0, credit 700e6).
  - `test_demoMatrix_headline`, using the matrix in Task 10 Step 2 with publishTotals: `decryptPublic(gross) == 4_200_000e6`, `decryptPublic(net) == 180_000e6`, and per-desk nets A −80k, B −80k, C +100k, D −20k, E +80k.
  - `test_net_ownerOnly` (desk B decrypting A's net reverts; an outsider reverts).
  - `test_totals_privateWhenNotPublished` (publishTotals false → `decryptPublic(gross)` reverts).
  - `test_computeNet_once`, `test_computeNet_wrongPhase`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. Wrap comments: `debit`/`credit` wrap by design and are never allowed; `totalNet` ≤ Σ clamped owes < 2^64.
- [ ] **Step 4:** Run. Expected: PASS. Commit: `feat: per-member nets and opt-in published totals`.

### Task 8: Pool settlement

**Files:**
- Modify: `src/Nettle.sol`, `test/harness/NettleHarness.sol`, `test/helpers/NettleFixture.sol`
- Create: `test/NettleSettle.t.sol`

**Interfaces:**
- Produces (§5.6):
  - `function payIn(uint256 r, address p) external`: once per member, in PayingIn. Does `FHE.allowTransient(netDebit, address(token))`, then `sent = token.confidentialTransferFrom(p, address(this), netDebit)`, stores `sent` with `allowThis`, and sets `allPaid = FHE.and(allPaid, FHE.eq(sent, netDebit))`. The n-th call makes `allPaid` publicly decryptable → PaymentRevealPending. Event: `PaidIn(uint256 indexed r, address indexed member)`.
  - `function finalizePayIn(uint256 r, bool allPaid, bytes calldata decryptionProof) external`: verified like Task 6 → PayingOut or Refunding.
  - `function payOut(uint256 r, address p) external`: once each; transient-allows `netCredit` to the token, then `token.confidentialTransfer(p, netCredit)`. The n-th → Settled. Event: `PaidOut`.
  - `function refund(uint256 r, address p) external`: only members with `paidIn`; `token.confidentialTransfer(p, sent)`. The last refund (count == paid-in count) → Unwound. Event: `Refunded`.
  - View: `allPaidOf(uint256 r) returns (ebool)`.
- Harness: `exposePoolBalance()` makes Nettle's own token balance handle publicly decryptable and returns it.
- Fixture: `_settleAll(r)` (payIn all → finalize → payOut all) and `_balanceOf(i) returns (uint64)`.

- [ ] **Step 1: Write the failing tests.**
  - `test_settle_conservesValue` (demo matrix: each desk's balance after == before − netDebit + netCredit; pool balance == 0; phase Settled).
  - `test_settle_uniformTransferPattern` (`vm.recordLogs` over payIn+payOut: every member appears in exactly one `ConfidentialTransfer` to Nettle and one from Nettle).
  - `test_shortFundedDebtor_unwinds` (a debtor transfers its tUSD away first → allPaid false → Refunding → after refunds every balance equals its pre-round value, pool 0, Unwound).
  - `test_expiredOperator_refundsPaidMembers` (one desk sets operator `until` = now+1, warp; its `payIn` reverts; `expire` → Refunding; paid members refunded).
  - `test_concurrentRounds_isolatedPool` (two rounds sharing 4 desks, one settles and one unwinds; final balances match each round's own arithmetic).
  - `test_payIn_once`, `test_payOut_wrongPhase`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS. Commit: `feat: confidential pool settlement with all-paid reveal`.

### Task 9: Whole-round properties, ACL audit and cost budgets

**Files:**
- Create: `test/NettleProperties.t.sol`, `test/NettleAcl.t.sol`, `test/NettleCost.t.sol`
- Modify: `docs/costs.md`, and `src/Nettle.sol` only if a test forces it

**Interfaces:**
- Consumes: the fixture helpers from Tasks 4–8.

- [ ] **Step 1: Write the property tests** (fuzz, n = 4..6, entries bounded to [0, 1e12], ~30% zero).
  - `testFuzz_netsBalance`: Σ netDebit == Σ netCredit.
  - `testFuzz_netDebitBoundedByOwes`: netDebit ≤ owes for each member.
  - `testFuzz_settlementConserves`: Σ balance deltas == 0 and the pool ends at 0.
  - `test_allZeroRound_settles`.
- [ ] **Step 2: Write the ACL audit.** `test_aclAllowSetIsExact`: `vm.recordLogs` across a full 5-desk round, then decode every allow event the host ACL emits (find its signature in `node_modules/@fhevm/forge`). Collect the (handle, account) pairs where the account is an EOA. Assert that set equals exactly: each member's {netDebit, netCredit, the `transferred` handles from its own token transfers, its own token balance handles, its pair-match bits as debtor and as creditor}. Nothing else. Also assert that the public-decryption set equals exactly {allMatched, allPaid, totalGross, totalNet}.
- [ ] **Step 3: Write the cost tests.** `test_costs_n4`, `test_costs_n5`, `test_costs_n8`: measure gas for `submitRow`, `reconcileRow`, `computeNet`, `payIn` and `payOut` with `vm.startSnapshotGas`/`stopSnapshotGas`. Assert each is ≤ `BUDGET_*` constants set at 1.2 × the measured n=5 value (scaled by n where the op is O(n)), and that none exceeds 70% of 16,777,216.
- [ ] **Step 4:** `forge test`. Expected: all PASS. If n=8 breaks the 70% rule, lower `MAX_MEMBERS` and say so in the commit.
- [ ] **Step 5:** Write the cost table in `docs/costs.md` (function × n × gas, plus the chain-97 numbers from Task 2). Commit: `test: invariants, exact ACL audit, cost budgets`.

### Task 10: Testnet deployment, verification and seeded demo rounds

**Files:**
- Create: `script/Deploy.s.sol`, `scripts/seed-rounds.ts`, `scripts/demo-matrix.ts`, `deployments/97.json` (generated)

**Interfaces:**
- Consumes: `scripts/lib/fhe.ts` (Task 2) and the Nettle ABI from `out/`.
- Produces `deployments/97.json`, which Plan 2 depends on:
  ```json
  { "chainId": 97, "token": "0x…", "nettle": "0x…", "deployBlock": 0,
    "desks": [{ "label": "Desk A", "address": "0x…" }],
    "rounds": [{ "id": 0, "kind": "settled|failed", "publishTotals": true,
                 "txs": [{ "phase": "Submitting", "action": "submitRow", "by": "0x…", "hash": "0x…" }] }] }
  ```

- [ ] **Step 1 (human-run, funded keys):** `forge script script/Deploy.s.sol --rpc-url $BSC_TESTNET_RPC --broadcast --verify`, which deploys TestUSD then Nettle(token). If `--verify` fails for chain 97, run `forge verify-contract` per contract and record the command in the README notes for Plan 3.
- [ ] **Step 2:** `scripts/demo-matrix.ts` exports the headline matrix in 6-decimal units (desks A–E, 0–4). It has a cycle A→B, B→C, C→D, D→E, E→A at 800,000 each, plus A→C 100,000, D→A 20,000 and B→E 80,000. Gross is 4,200,000 and Σ net is 180,000. It also exports `failingMatrix`: the same matrix, with C's creditor entry for B→C off by 1.
- [ ] **Step 3:** `scripts/seed-rounds.ts`: using `DESK1_PK`…`DESK5_PK`, mint, set the operator, then run **round 0** (headline, publishTotals, full settle) and **round 1** (`failingMatrix`, ends Failed). Public decryptions go through the relayer and `finalize*` calls. Every tx hash is appended to `deployments/97.json` with its phase and action. The script is idempotent per phase, so a rerun resumes from the on-chain phase.
- [ ] **Step 4:** Run `npx tsx scripts/seed-rounds.ts`. Expected: round 0 ends `Settled`, the public totals decrypt to 4,200,000e6 / 180,000e6, and round 1 ends `Failed`. Check `phaseOf` on BscScan.
- [ ] **Step 5:** Commit `deployments/97.json` and the scripts: `feat: deploy to BSC testnet and seed demo rounds`.
