# Judging map

The five criteria, the question the hackathon asks for each, and where Nettle answers it. Every pointer is a file, a test (`test/File.t.sol::test_name`) or a command. Last full run: `forge test` 83 passed, 0 failed (14 suites), 2026-12-20. Live site on BSC testnet: https://nettle-orpin.vercel.app. Deployment and every transaction: [`deployments/97.json`](deployments/97.json).

## 1. Use case

**Asked:** what becomes possible when financial data stays confidential.

- Multilateral netting between 4 to 8 desks without publishing the obligation graph: [`README.md`](README.md) ("Why confidentiality is essential", "Remove a sponsor and it stops").
- Who it is for, and what it does not do: README "Who this is for", in the same words as on the site.
- One round followed through from desk A's side, with every transaction linked: README "One round, followed through".
- Gross versus net on the demo matrix: `test/NettleNet.t.sol::test_demoMatrix_headline` (4,200,000 gross, 180,000 net); the 3-cycle that nets to zero: `test/NettleNet.t.sol::test_threeCycle_netsZero`.
- Site: the "How netting works" section explains it in a sentence and shows the demo books. "Verify with your wallet" decrypts round 0's public totals live: $4,200,000 gross, $180,000 moved.
- Neighbours and what is new: [`PRIOR_ART.md`](PRIOR_ART.md).

**Still open:** the books are a constructed demo matrix, not data from real desks.

## 2. Confidentiality design

**Asked:** what stays encrypted and who can decrypt it.

- Threat model: README "The attacker it is built against". A rival desk or chain watcher after a desk's exposure; each attempt is paired with its on-chain, test or document evidence. The site repeats it in "Privacy model".
- Per-role table and residuals R1 to R12: [`LEAKAGE.md`](LEAKAGE.md); the README has the short version.
- Exact access list: `test/NettleAcl.t.sol::test_aclAllowSetIsExact` and `test/NettleAcl.t.sol::test_aclAllowSetIsExact_withoutPublishedTotals`.
- Audit it yourself: `npx tsx scripts/audit-acl.ts --file web/src/audit/recorded-31337.json` (`PER_MEMBER_EXACT`, `NO_OUTSIDER_GRANTS`, `PUBLIC_SET_SIZE`; 5x14/14, 70 pairs, 0 outsiders, 4 public, exit 0). The site repeats this in its "Audit the access list" section.
- Reveals are KMS-proven: `test/NettleReconcile.t.sol::test_finalize_badProofReverts`, `test/NettleReconcile.t.sol::test_finalize_flippedCleartextReverts`, `test/NettleSettle.t.sol::test_finalizePayIn_wrongClearValueReverts`.
- Wrapped-intermediate trap: LEAKAGE.md section 5.

- Live on chain 97: `BSC_TESTNET_RPC=https://97.rpc.thirdweb.com npx tsx scripts/audit-acl.ts --live --round 0` gives 5x14/14, 0 outsiders and 4 public handles, exit 0. The site's "Run live on BSC testnet" button runs the same check. A real cross-desk refusal is recorded in [`docs/decryption-refusal.md`](docs/decryption-refusal.md).

**Still open:** the audit rules describe a completed round. Round 1, which failed at reconciliation, legitimately has 8 grants per desk and 1 public handle, so `PER_MEMBER_EXACT` and `PUBLIC_SET_SIZE` flag it while `NO_OUTSIDER_GRANTS` passes. The collusion arithmetic of R1 has no test and is stated as an assumption.

## 3. Functionality

**Asked:** a full app on BSC testnet.

- Full lifecycle, every phase with an exit: README "Every phase has an exit"; `test/NettleRound.t.sol::test_expire_allPhases`, `test/NettleRound.t.sol::test_expire_partialPayIn_refundsThenUnwinds`.
- Settlement with exact refunds: `test/NettleSettle.t.sol::test_settle_conservesValue`, `test/NettleSettle.t.sol::test_shortFundedDebtor_unwinds`.
- Contract equals the simulation to the unit: `test/NettleParity.t.sol::test_parity_simVectors` (12 cases from `test/vectors/sim_vectors.json`).
- Command: `forge test`.

- On chain 97 (2026-12-21): round 0 Settled after 38 transactions, round 1 Failed at reconciliation after 22 (`deployments/97.json`). Re-check read-only: `npx tsx scripts/verify-live.ts`. Gas per function: [`docs/costs.md`](docs/costs.md).

**X thread:** [https://x.com/Johnboscoamaobi/status/2136909532937035778](https://x.com/Johnboscoamaobi/status/2136909532937035778).

**Video:** [https://youtu.be/cNwzo2qFvQ0](https://youtu.be/cNwzo2qFvQ0), recorded from the live site (2:54); script and timings in [`submission/video-script.md`](submission/video-script.md).

**Still open:** the refund and unwind paths are covered by the tests, but were not run on chain 97.

## 4. User experience

**Asked:** encrypted state made straightforward.

- Live site: a rounds view with each phase read from the contract and every transaction linked to BscScan, and a desk switcher that decrypts each desk's net with its public demo key (asking for another desk's net returns the real refusal). A verify section lets a judge's own wallet sign one permit and be refused on every net, at zero gas. Source in `web/src/`; run its tests from `web/`.
- Measured numbers on the README's first screen, and the audit in the browser.
- End-to-end check of the deployed site with screenshots of each verified state: `node scripts/screenshots.mjs` (9 checks; last run in [`docs/shots/`](docs/shots/README.md)).

**Still open:** no usability testing with real desks. The first decryption loads about 5 MB of WASM.

## 5. Mainnet readiness

**Asked:** clean, tested, documented, with a path to production.

- 83 tests, including fuzz properties: `test/NettleProperties.t.sol::testFuzz_netsBalance`, `test/NettleProperties.t.sol::testFuzz_settlementConserves`; arithmetic check `python3 sim/nettle_sim.py`.
- Measured gas and HCU, with limits derived: [`docs/costs.md`](docs/costs.md); `forge test --match-contract NettleCost -vv`.
- No admin key; trust boundary table in the README; deadline exits on every fund-holding phase.
- Demo-only trust path refused on mainnet: `test/TestUSD.t.sol::test_constructor_refusesOtherChains` (TestUSD reverts `WrongChain` unless chain id is 97 or 31337).
- Not tied to our own token: the same contract settled a round in the hackathon's cUSDCMock ([`0x68ab…3e01`](https://testnet.bscscan.com/address/0x68abF595C7a54EaE395996d39A423be8903A3e01)); every desk's decrypted balance equals 1,000,000 plus its net. `npx tsx scripts/verify-cusdcmock.ts`.
- Gap list and production path: [`MAINNET.md`](MAINNET.md).

**Still open:** no external audit; the cover set is at most 8 desks (`MAX_MEMBERS`); the KMS and relayer are trusted as documented in LEAKAGE.md section 7.
