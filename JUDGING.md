# Judging map

The five criteria, the question the hackathon asks for each, and where Nettle answers it. Every pointer is a file, a test (`test/File.t.sol::test_name`) or a command. Last full run: `forge test` 83 passed, 0 failed (14 suites), 2026-12-20. Preview site (sample data, bannered; contracts not yet deployed to chain 97): https://nettle-orpin.vercel.app

## 1. Use case

**Asked:** what becomes possible when financial data stays confidential.

- Multilateral netting between 4 to 8 desks without publishing the obligation graph: [`README.md`](README.md) ("Why confidentiality is essential", "Remove a sponsor and it stops").
- Gross versus net on the demo matrix: `test/NettleNet.t.sol::test_demoMatrix_headline` (4,200,000 gross, 180,000 net); the 3-cycle that nets to zero: `test/NettleNet.t.sol::test_threeCycle_netsZero`.
- Site: the "How netting works" section explains it in a sentence and shows the figures (sample data).
- Neighbours and what is new: [`PRIOR_ART.md`](PRIOR_ART.md).

**Still open:** no complete round on BSC testnet yet, so no real-world figure; the demo numbers are sample data.

## 2. Confidentiality design

**Asked:** what stays encrypted and who can decrypt it.

- Per-role table and residuals R1 to R12: [`LEAKAGE.md`](LEAKAGE.md); the README has the short version.
- Exact access list: `test/NettleAcl.t.sol::test_aclAllowSetIsExact` and `test/NettleAcl.t.sol::test_aclAllowSetIsExact_withoutPublishedTotals`.
- Audit it yourself: `npx tsx scripts/audit-acl.ts --file web/src/audit/recorded-31337.json` (`PER_MEMBER_EXACT`, `NO_OUTSIDER_GRANTS`, `PUBLIC_SET_SIZE`; 5x14/14, 70 pairs, 0 outsiders, 4 public, exit 0). The site repeats this in its "Audit the access list" section.
- Reveals are KMS-proven: `test/NettleReconcile.t.sol::test_finalize_badProofReverts`, `test/NettleReconcile.t.sol::test_finalize_flippedCleartextReverts`, `test/NettleSettle.t.sol::test_finalizePayIn_wrongClearValueReverts`.
- Wrapped-intermediate trap: LEAKAGE.md section 5.

**Still open:** the audit has only run on the local stack; `--live --round <r>` on chain 97 waits for the deployment. The collusion arithmetic of R1 has no test and is stated as an assumption.

## 3. Functionality

**Asked:** a full app on BSC testnet.

- Full lifecycle, every phase with an exit: README "Every phase has an exit"; `test/NettleRound.t.sol::test_expire_allPhases`, `test/NettleRound.t.sol::test_expire_partialPayIn_refundsThenUnwinds`.
- Settlement with exact refunds: `test/NettleSettle.t.sol::test_settle_conservesValue`, `test/NettleSettle.t.sol::test_shortFundedDebtor_unwinds`.
- Contract equals the simulation to the unit: `test/NettleParity.t.sol::test_parity_simVectors` (12 cases from `test/vectors/sim_vectors.json`).
- Command: `forge test`.

**Still open:** the contracts are not deployed to chain 97 (waiting on funded keys), so there are no real transaction hashes and no recorded video yet. Settlement via ERC-7984 is real in code and covered locally, never broadcast.

## 4. User experience

**Asked:** encrypted state made straightforward.

- Preview site with a desk switcher, a rounds view, a privacy view and a verify section, all on sample data and bannered as such; live data reads "available after testnet deploy". Source in `web/src/`; run its tests from `web/`.
- Measured numbers on the README's first screen, and the audit in the browser.

**Still open:** the site shows sample data until deployment; no recorded walkthrough video; no usability testing with real desks.

## 5. Mainnet readiness

**Asked:** clean, tested, documented, with a path to production.

- 83 tests, including fuzz properties: `test/NettleProperties.t.sol::testFuzz_netsBalance`, `test/NettleProperties.t.sol::testFuzz_settlementConserves`; arithmetic check `python3 sim/nettle_sim.py`.
- Measured gas and HCU, with limits derived: [`docs/costs.md`](docs/costs.md); `forge test --match-contract NettleCost -vv`.
- No admin key; trust boundary table in the README; deadline exits on every fund-holding phase.
- Demo-only trust path refused on mainnet: `test/TestUSD.t.sol::test_constructor_refusesOtherChains` (TestUSD reverts `WrongChain` unless chain id is 97 or 31337).
- Gap list and production path: [`MAINNET.md`](MAINNET.md).

**Still open:** chain-97 gas is unmeasured; no external audit; the cover set is at most 8 desks (`MAX_MEMBERS`); the KMS and relayer are trusted as documented in LEAKAGE.md section 7.
