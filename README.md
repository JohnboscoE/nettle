# Nettle — confidential multilateral netting

**Five desks owed each other $4,200,000. Nettle settled it on BNB Chain testnet by moving $180,000 (4.3% of gross), and no desk, observer or block explorer learned who owed whom.**

> BNB Privacy Hackathon · Zama track (Confidential Onchain Finance) · BNB Smart Chain testnet (chain 97).
> **Live demo: https://nettle-orpin.vercel.app** · **Video (2:54): https://youtu.be/cNwzo2qFvQ0** · [X thread](https://x.com/Johnboscoamaobi/status/2136909532937035778). Every hackathon criterion is mapped to evidence in [`JUDGING.md`](JUDGING.md).

| Five desks, $4.2M owed, $180k moved | Desk A decrypts its own net; its key is refused on desk B's | Every decrypt grant, audited live from chain 97: 0 outsiders |
|---|---|---|
| ![The site's first screen: $4,200,000 gross, $180,000 net](docs/shots/01-hero.jpg) | ![Desk A: You owe $80,000; desk B's net refused by the on-chain access list](docs/shots/04-desk-a-and-refusal.jpg) | ![Live ACL audit: each desk 14 / 14 grants, Outsiders: 0](docs/shots/08-audit-live.jpg) |

### For judges: try it in two minutes, no wallet and no login

The five demo desks' keys are built into the site and are public on purpose: what protects each net is the on-chain access list, not the secrecy of a key. Every decryption on the site is a live request to the Zama relayer; the first one loads about 5 MB and can take 30–60 s.

| Try | Link |
|---|---|
| The live site | https://nettle-orpin.vercel.app |
| The video pitch (2:54) | https://youtu.be/cNwzo2qFvQ0 |
| The X thread introducing it | https://x.com/Johnboscoamaobi/status/2136909532937035778 |
| Decrypt desk A's own net, then watch desk A's key get refused on desk B's | https://nettle-orpin.vercel.app/#desks |
| Read the public results with no wallet, or check with your own wallet at zero gas | https://nettle-orpin.vercel.app/#verify |
| Audit every decrypt grant live from BSC testnet | https://nettle-orpin.vercel.app/#audit |
| Both rounds (one settled, one failed), every transaction linked to BscScan | https://nettle-orpin.vercel.app/#rounds |
| The same round settled in the hackathon's cUSDCMock, a token we do not control | [Nettle (cUSDCMock)](https://testnet.bscscan.com/address/0x68abF595C7a54EaE395996d39A423be8903A3e01) · `npx tsx scripts/verify-cusdcmock.ts` |
| The contracts, source verified on Sourcify (exact match) | [Nettle](https://testnet.bscscan.com/address/0xf81Dd583820Ba69Ec8E5cef4C326b6dA7aD9D6A2) ([source](https://repo.sourcify.dev/97/0xf81Dd583820Ba69Ec8E5cef4C326b6dA7aD9D6A2)) · [TestUSD](https://testnet.bscscan.com/address/0xe8b31a4CfEFF20Ec50CA7F0452D3b303dD640012) ([source](https://repo.sourcify.dev/97/0xe8b31a4CfEFF20Ec50CA7F0452D3b303dD640012)) |
| Each judging criterion, mapped to evidence | [`JUDGING.md`](JUDGING.md) |

The five desks and their books are constructed for the demo, not taken from real desks; the rounds, transactions and decryptions are real, on BSC testnet.

The headline figures are not slideware: round 0's totals are publicly decryptable on chain 97, with Zama KMS signatures. Anyone can decrypt them with `npx tsx scripts/verify-live.ts`, or with **Verify → Read the public results** on the site.

## Who this is for

The treasury or operations team at a trading desk (a market maker, an OTC desk, a fund) that ends each period owing stablecoins to some counterparties and being owed by others. **They already know their own bilateral payables and receivables.** Nettle never decides what anyone owes. It settles what the desks already agree on, with the least money moved, without publishing the obligation graph.

**Nettle does not** discover prices, match trades, lend, or settle disputes. If two desks' books disagree, the round fails and nothing moves; resolving the disagreement happens off chain. **It does not hide who takes part**: membership and phase are public.

---

## The attacker it is built against

**A rival desk, or anyone watching the chain, who wants to know a desk's exposure**: whom it owes, how much, and whether it is short of cash. That is what front-running, squeezing a counterparty or poaching a client needs. On a public chain, gross settlement hands it over for free: every transfer, amount and counterparty is on the explorer.

What that attacker can try, and what happens. Every row points to evidence that already exists on chain 97, in a test or in a document.

| The attacker tries to… | Result | Evidence |
|---|---|---|
| Read another desk's net with its own valid key | **Refused.** The access list grants each net only to its owner | Recorded verbatim on chain 97: [`docs/decryption-refusal.md`](docs/decryption-refusal.md). Try it in the site's desk switcher. Repeat it with one `cast call` (in the doc) |
| Read the books from calldata or state on BscScan | **Nothing to read.** Rows go on chain as ciphertext handles plus an input proof | Desk A's [debtor row](https://testnet.bscscan.com/tx/0xc3e9fc94d91686d845b601d54fa6eacde7b7bb8ff1bd59571cbff4b3ccc1c2e1): five 32-byte handles, no amounts |
| Learn who is a debtor from the settlement transfers | **Nothing to learn.** Every desk makes one `payIn` and gets one `payOut`, with encrypted amounts. A creditor pays in an encrypted zero; a debtor is paid out an encrypted zero | `src/Nettle.sol` `payIn` / `payOut`. Round 0: 5 pay-ins and 5 pay-outs ([`deployments/97.json`](deployments/97.json)) |
| Tell debtors from creditors by the gas they pay | **Same gas.** In round 0, `payIn` cost 542,535 gas for desk B (owes), desk C (is owed) and desk D (owes). The same holds for `reconcileRow`, `computeNet` and `payOut`. Only the first and last callers of a step differ, and call order is public | `npx tsx scripts/gas-by-direction.ts` re-derives it from the receipts (offline). The sample is small: one creditor sits between the first and last callers |
| Find anyone else holding a decrypt grant | **None exists.** All 70 grants in round 0 go to the 5 members; 0 go to outsiders | Live ACL audit: the site's **Audit → Run live on BSC testnet**, or `BSC_TESTNET_RPC=https://97.rpc.thirdweb.com npx tsx scripts/audit-acl.ts --live --round 0` |
| Under-report what it owes, to pay less | **Impossible to hide.** Both sides submit, and the books are compared under encryption; one wrong entry fails the round | Round 1 on chain 97: desk C's entry was off by **one unit** (0.000001 tUSD). The round [failed at reconciliation](https://testnet.bscscan.com/tx/0xc75033796516836ca5817c1ac255665f39f6602ae0c2ad3e2768254b7014eed0), and no net was computed or moved |
| Claim the books matched when they did not | **Rejected.** The phase only moves on a KMS-signed decryption of the encrypted result | `FHE.checkSignatures` in `finalizeReconciliation`; `test/NettleReconcile.t.sol::test_finalize_badProofReverts`, `test_finalize_flippedCleartextReverts` |
| Use the proposer role to steer a round | **No such power.** The proposer is recorded and gates nothing; only `accept` and `submitRow` are member-only, and every other step is open to anyone | `src/Nettle.sol`; README "Every phase has an exit" |
| Stall a round by never submitting | **Possible, and bounded.** After the phase deadline anyone may `expire` it, with exact refunds once funds are held | `test/NettleRound.t.sol::test_expire_allPhases`, `test_expire_partialPayIn_refundsThenUnwinds` |
| Grief with a deliberate mismatch | **Possible, and provable only to its counterparty.** The public result is a single bit, so observers learn that the round failed, not who caused it | Stated design limit; [`LEAKAGE.md`](LEAKAGE.md) |
| Collude with all but two members while totals are published | **Partly works:** the coalition can learn the remaining pair's mutual total, and often each direction. That is why `publishTotals` is opt-in per round, visible before `accept`, and `MIN_MEMBERS = 4` | [`LEAKAGE.md`](LEAKAGE.md) R1, stated as an assumption with no test |

---

## One round, followed through: desk A

Round 0 on chain 97, from desk A's side. Desk A's books are the seed input of the demo matrix (`scripts/demo-matrix.ts`):

| Desk A owes | | Desk A is owed by | |
|---|---|---|---|
| desk B | $800,000 | desk E | $800,000 |
| desk C | $100,000 | desk D | $20,000 |

Gross, desk A would pay out $900,000. Netted, it owes **$80,000**, and that is all it pays.

| Step | Transaction | What a watcher on BscScan sees |
|---|---|---|
| Joins the round | [`accept`](https://testnet.bscscan.com/tx/0xac138a1f9b2f1a4501ea1e51b049939e969a54b88f9b50cf1e015dd7a03621eb) | Desk A is a member |
| Submits what it owes | [`submitRow` (debtor)](https://testnet.bscscan.com/tx/0xc3e9fc94d91686d845b601d54fa6eacde7b7bb8ff1bd59571cbff4b3ccc1c2e1) | Five ciphertext handles |
| Submits what it is owed | [`submitRow` (creditor)](https://testnet.bscscan.com/tx/0x5d01002526a2fafe3de2e2063db0aa5ec6ca0fb3ead3d2b01dd3c09cb8417c34) | Five ciphertext handles |
| Its pairs are checked against the counterparties' books | [`reconcileRow`](https://testnet.bscscan.com/tx/0xf2fd69d831af83909d1f592c139b95f234ab511b9df775f886a3e1c0935629e5) | Encrypted match results, each readable only by the two desks in the pair |
| Everyone's books agree | [`finalizeReconciliation(true)`](https://testnet.bscscan.com/tx/0x2bf2b15d979c7480e9c1844d33e460320650116515d92e655bbcfba02b3d0d5a) | One public bit, with a KMS proof |
| Its net is computed | [`computeNet`](https://testnet.bscscan.com/tx/0x49c7ca739be7a38ab5f599d1af65b14a1efb6c44b18b4737273881b48cdaff5d) | Two encrypted values that only desk A can decrypt (to $80,000 owed, $0 due) |
| Pays in | [`payIn`](https://testnet.bscscan.com/tx/0xc281bf62d1e81e23b4e66d410756aa39d4f7a29c2efff74a4da15ff301779752) | An encrypted transfer to the pool. The same shape as a creditor's zero |
| Everyone paid | [`finalizePayIn(true)`](https://testnet.bscscan.com/tx/0xa7bc178494c09ad5fd752e62a5e6bcd1d66648bc78e4b603ce0dd60d7e9c7332) | One public bit, with a KMS proof |
| Is paid out | [`payOut`](https://testnet.bscscan.com/tx/0xe0edf800350ef9d65393cbb52618a503bbd89bf4c2ec046293559bb31b3b77ad) | An encrypted transfer of zero. The same shape as a creditor's payout |

![Desk A decrypts its own net, $80,000 owed; its key is refused on desk B's net](docs/shots/04-desk-a-and-refusal.jpg)

Desk A can check its own figure: in the site's desk switcher, **Decrypt desk A's net** shows "You owe $80,000", decrypted from chain 97 with desk A's key. Asking for desk B's net with the same key is refused. The demo desk keys are public on purpose: **their secrecy is not what protects the nets; the on-chain access list is.**

---

## Measured on BSC testnet

From the receipts of the seeded rounds (`deployments/97.json`). n = 5, `publishTotals = true`, max over all calls. Method in [`docs/costs.md`](docs/costs.md).

| Function | Gas on chain 97 | % of the 16,777,216 gas cap |
|---|---|---|
| `submitRow` | 921,009 | 5.5% |
| `reconcileRow` | 782,210 | 4.7% |
| `computeNet` | 487,980 | 2.9% |
| `payIn` | 583,492 | 3.5% |
| `payOut` | 451,688 | 2.7% |
| `finalizeReconciliation` / `finalizePayIn` (KMS signature check) | 379,817 | 2.3% |

| Round | Transactions | Gas | tBNB at 0.1 gwei |
|---|---|---|---|
| 0, settled | 38 | 21,027,088 | 0.0021 |
| 1, failed at reconciliation | 22 | 13,433,229 | 0.0013 |

`MAX_MEMBERS = 8` is derived, not guessed. The binding limit is Zama's 5,000,000-HCU sequential depth: the longest encrypted `min` chain that fits is 22 operations. Simulated against chain-97 state, a 40-deep chain reverts `HCUTransactionDepthLimitExceeded()`. Scaled from these receipts, the worst call at n = 8 is about 1.37M gas, or 8.2% of the cap. Local-stack figures for n = 4, 5 and 8 are in [`docs/costs.md`](docs/costs.md).

---

## Claims you can check

| Claim | Check it |
|---|---|
| Round 0 settled and round 1 failed, on chain 97 | `npx tsx scripts/verify-live.ts` (read-only). It checks both phases, decrypts the public totals ($4,200,000 / $180,000), has desk A decrypt its own net, and records desk B's refusal |
| Every transaction of both rounds | [`deployments/97.json`](deployments/97.json): phase, action, sender, hash, block and gas for all 60, plus the deploy and setup. The site's Rounds view links each one to BscScan |
| The deployed bytecode is this source | Sourcify, exact match, for [TestUSD](https://repo.sourcify.dev/97/0xe8b31a4CfEFF20Ec50CA7F0452D3b303dD640012) and [Nettle](https://repo.sourcify.dev/97/0xf81Dd583820Ba69Ec8E5cef4C326b6dA7aD9D6A2) |
| The access list is exactly what we say | Live: `BSC_TESTNET_RPC=https://97.rpc.thirdweb.com npx tsx scripts/audit-acl.ts --live --round 0` gives 5 × 14/14, 70 pairs, 0 outsiders, 4 public handles, exit 0. Recorded, from a local run: `npx tsx scripts/audit-acl.ts --file web/src/audit/recorded-31337.json` gives the same result |
| A non-owner is refused | [`docs/decryption-refusal.md`](docs/decryption-refusal.md), plus the one-line `cast call` in it that returns `false` |
| No pre-select intermediate is ever exposed | `grep -n 'FHE.allow\|makePubliclyDecryptable' src/Nettle.sol`: the `debit` / `credit` locals in `computeNet` appear in no grant |
| The arithmetic is right under uint64 wrap | `python3 sim/nettle_sim.py`: 20,000 randomised trials with 4–8 parties and zero invariant violations |
| The contract equals the simulation to the unit | `forge test --match-test test_parity_simVectors` (12 frozen cases) |
| Gas does not tell debtors from creditors | `npx tsx scripts/gas-by-direction.ts`: compares round 0's receipts by side, offline, exit 0 |
| The live site does what these pages say | `node scripts/screenshots.mjs` drives the deployed site in headless Chrome. It checks nine states (live phases, desk A's $80,000, the refusal, round 1's disagreeing pair, the public results, the attacker card, the live audit, phone layout) and saves a screenshot of each only after its check passes. Last run: [`docs/shots/`](docs/shots/README.md) |
| The open-mint token cannot reach mainnet | `forge test --match-test test_constructor_refusesOtherChains` |

---

## Deployments

| Network | Contract | Address | Deploy tx |
|---|---|---|---|
| BSC testnet (97) | TestUSD (ERC-7984, testnet-only open mint) | [`0xe8b31a4CfEFF20Ec50CA7F0452D3b303dD640012`](https://testnet.bscscan.com/address/0xe8b31a4CfEFF20Ec50CA7F0452D3b303dD640012) | [`0x0bbd3635…4a65`](https://testnet.bscscan.com/tx/0x0bbd3635f1243aed2350ff470d044dab7f811d97e1de487e1c214902c8aa4a65) |
| BSC testnet (97) | Nettle | [`0xf81Dd583820Ba69Ec8E5cef4C326b6dA7aD9D6A2`](https://testnet.bscscan.com/address/0xf81Dd583820Ba69Ec8E5cef4C326b6dA7aD9D6A2) | [`0x9a4d9b67…770d`](https://testnet.bscscan.com/tx/0x9a4d9b672c5f1a16cbd3f8f180e8ddc9ef5ce936910a276c635c3799c554770d) |
| BSC testnet (97) | Nettle, settling in the hackathon's cUSDCMock | [`0x68abF595C7a54EaE395996d39A423be8903A3e01`](https://testnet.bscscan.com/address/0x68abF595C7a54EaE395996d39A423be8903A3e01) | [`0xb005db24…342b`](https://testnet.bscscan.com/tx/0xb005db24be76435b50dc71f6dfe18f648be22c5d3e09b0536e2fa94973a8342b) |

**Also settled in the hackathon's own confidential stablecoin.** The second Nettle above takes no token of ours: it settles in [cUSDCMock](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78), the ERC-7984 wrapper of USDCMock listed in the hackathon resources and in Zama's confidential token registry. The same five desks each wrapped the same 1,000,000 USDCMock and ran the same books; round 0 settled on 2026-12-26 ([`finalizePayIn`](https://testnet.bscscan.com/tx/0x69c2a23813bc7f3df8011912b38b33f44442846189a5a83de59a2a5f47b7f30c), every transaction in [`deployments/97-cusdcmock.json`](deployments/97-cusdcmock.json)). Each desk then decrypted its own cUSDCMock balance: A 920,000, B 920,000, C 1,100,000, D 980,000, E 1,080,000, which is 1,000,000 plus its net. `payIn` again cost the same for desks B, C and D (534,623 gas). Re-check it with `npx tsx scripts/verify-cusdcmock.ts`; the token was probed first with `npx tsx scripts/probe-cusdcmock.ts`.

Demo desks A–E: [`web/src/demo/desks.json`](web/src/demo/desks.json). These are **public throwaway keys**, each holding 0.003 tBNB. The deployer key is not published.

---

## Why confidentiality is essential, not decorative

On a chain where settlement is already instant, final and cheap, two reasons remain:

**Capital efficiency.** If A owes B 100, B owes C 100 and C owes A 100, gross settlement needs 100 of liquid stablecoin at every desk. Netted, nobody needs any. In round 0, $4,200,000 of obligations cleared with $180,000 moving.

**Counterparty-graph secrecy.** A public chain publishes the whole obligation graph: which customers a desk depends on, its venue relationships, its cash position. That is why clearing is private in traditional finance. On a public chain, without encryption, it is impossible.

### Remove a sponsor and it stops

| Sponsor | What happens without it |
|---|---|
| **Zama fhEVM** | The product cannot exist. Publishing the obligation graph is exactly what Nettle exists to prevent, so a non-FHE version is self-defeating, not merely less private. |
| **ERC-7984 confidential token** (OpenZeppelin) | Nets are computed privately, then leak on the settlement transfer. The privacy claim becomes theatre. |
| **BNB Smart Chain** | The target network. Its per-transaction gas cap, with Zama's HCU limits, is what sizes `MAX_MEMBERS`. |

---

## What stays encrypted, and who can decrypt

| Role | Learns | Cannot learn |
|---|---|---|
| Outside observer | Who participated, which phase a round is in, whether it reconciled, whether everyone paid in | Any obligation amount, any net, who owed whom |
| Member | Its own two rows (it submitted them), its own net, the match result for pairs it is party to | Any other desk's bilateral amounts or net |
| Round proposer | Nothing beyond the observer view | Everything else |
| Settlement counterparty | That a transfer occurred | Its amount |

**The proposer holds no authority.** `createRound` records a proposer address, and nothing is gated on it. `accept` and `submitRow` are callable only by the member itself (`msg.sender`). Every other step (`reconcileRow`, `finalizeReconciliation`, `computeNet`, `payIn`, `finalizePayIn`, `payOut`, `refund`, `expire`) is callable by anyone. The storage field and the `operatorOf` getter keep the historical name `operator`; it grants nothing. Members must `accept` before submission opens, so padding a round with controlled addresses gains nothing: the real desk simply never accepts.

### Trust boundary

| The contract guarantees | The desk keeps |
|---|---|
| Reconciliation of both books under encryption | Its identity, and who controls its address |
| Net arithmetic (two accumulators; no wrapped intermediate is ever granted) | Which counterparties it transacts with, and which rounds it accepts |
| ACL scoping: each handle readable only by its named owners | Off-chain dispute resolution (a mismatch is provable only to the counterparty) |
| Clamps and caps (`MAX_OBLIGATION`, `MIN_MEMBERS`, `MAX_MEMBERS`) | Its own keys, and the amounts it chooses to report |
| KMS-proven reveals (`FHE.checkSignatures`) | Whether to enable `publishTotals` (by declining to accept) |
| Phase deadlines and exact refunds | |

Anything not in the left column is not enforced on chain. The testnet token `TestUSD` has an open mint with a cleartext amount. Its constructor reverts `WrongChain(uint256)` unless the chain id is 97 or 31337, so that demo-only path cannot be deployed to mainnet.

### Every phase has an exit

Derived from `src/Nettle.sol`. `test/NettleRound.t.sol::test_expire_allPhases` runs `expire` from all 12 phases past the deadline.

| Phase | Who moves it forward | If nobody does | Funds held |
|---|---|---|---|
| Proposed | Each member's own `accept` | `expire` after the deadline, by anyone, to Failed | No |
| Submitting | Each member's own `submitRow` (two rows) | `expire` to Failed | No |
| Reconciling | Anyone: `reconcileRow` per debtor | `expire` to Failed | No |
| RevealPending | Anyone: `finalizeReconciliation` with the KMS proof | `expire` to Failed | No |
| Netting | Anyone: `computeNet` per member | Not expirable: every step is permissionless and takes no funds | No |
| PayingIn | Anyone: `payIn` per member | `expire` to Refunding, or straight to Unwound if nobody paid in | Yes, once a pay-in lands |
| PaymentRevealPending | Anyone: `finalizePayIn` with the KMS proof | `expire` to Refunding, or straight to Unwound if nobody paid in | Yes |
| PayingOut | Anyone: `payOut` per member | Not expirable: every payout is permissionless and fully funded by the pool | Yes |
| Refunding | Anyone: `refund` per paid-in member (exactly what the pool received) | Not expirable: permissionless and fully funded by the pool | Yes |
| Settled, Unwound, Failed | Terminal | | No |

---

## Maturity

| Part | Status |
|---|---|
| Netting arithmetic, two-accumulator design | **Real.** Implemented and covered by the test suite |
| Two-sided reconciliation with a KMS-proven reveal | **Real on chain 97.** Round 0 revealed `true`; round 1 revealed `false` and failed |
| Settlement via ERC-7984 | **Real on chain 97,** in our TestUSD and in the hackathon's cUSDCMock. Round 0 of each: 5 pay-ins, 5 pay-outs. Refund and unwind are covered by the tests only; they were not run on chain |
| Cost measurements | **Recorded,** on chain 97 and on the local stack ([`docs/costs.md`](docs/costs.md)) |
| Live demo site | **Live.** Phases read from the contract, every transaction linked to BscScan, decryption through the Zama relayer, live ACL audit, and a judge-wallet check at zero gas |
| On-chain ACL audit | **Real on chain 97.** Round 0 matches the local recording exactly |
| Parity vector tying `sim/nettle_sim.py` to the contract | **Real.** 12 frozen cases, equal to the unit |
| Testnet-only guard on the open-mint token | **Real** |
| Mainnet | **Not built.** Path in [`MAINNET.md`](MAINNET.md) |

## Known limits

- **Testnet only,** with an open-mint test token. The demo matrix is constructed, not taken from real desks.
- **A decryption permit is only as good as the clock that signed it.** The SDK refuses a permit that starts after the local clock, and the relayer judges the window by chain time. The site and the scripts therefore start a permit at the earlier of the two clocks and keep it valid for a day past the later one (`web/src/fhe/permit.ts`). The relayer's only answer to an expired permit is "Transaction simulation failed", which is how this was found (Corrected results).
- **The refusal comes from the SDK's on-chain check.** `@zama-fhe/relayer-sdk` 0.4.5 reads `persistAllowed` from the ACL and stops before contacting the relayer. The KMS enforces the same ACL on its side, but this build has not exercised that path.
- **Published totals leak to a large coalition** (see the attacker table). Totals are opt-in per round.
- **The audit rules describe a completed round.** Round 1, which stopped at reconciliation, correctly has 8 grants per desk and 1 public handle, so two of the three rules flag it; `NO_OUTSIDER_GRANTS` passes.
- **Refund and unwind were not run on chain 97;** they are covered by tests.
- **`@zama-fhe/relayer-sdk` 0.4.5 is marked deprecated** in favour of `@zama-fhe/sdk`. The site's first decryption loads about 5 MB of WASM.
- **The default public RPC prunes old logs** within hours, so the live audit reads logs from `97.rpc.thirdweb.com`, in 1,000-block ranges.

## Corrected results

- **2026-12-23, the "Zama relayer outage" was our clock.** From 2026-12-22 every user decryption we sent failed with "Transaction simulation failed", and we recorded it here as a relayer outage. The machine sending them had a clock 28.5 hours slow, so each one-day permit had expired before it arrived. Signed with a window that covers chain time, the same requests succeed and `scripts/verify-live.ts` passes again. Nothing was reported to Zama, and the fix is in our code.
- **2026-12-22, "no prior Zama winner does netting".** Reading the prior winners' code showed Ghostlend's GhostGate, which nets a pool's deposit and withdrawal intents under encryption. The claim is now narrowed to what is actually new: multilateral netting between independent parties, with both sides of each obligation reconciled.
- **2026-12-21, who refuses a cross-desk decryption.** The first draft of the refusal record called it the relayer's answer. Tracing the message into the SDK showed it comes from the SDK's on-chain ACL pre-check, before the relayer is contacted. The doc, the site label and this README now say so.
- **2026-12-19, the collusion residual** (commit `15f7406`). LEAKAGE.md first said a coalition of all but two members learns only the remaining pair's total. With `totalNet` published it can often also recover each direction. R1 was corrected to say so.
- **The cost probe** ([`docs/costs.md`](docs/costs.md)). An early `fanAdd(40)` reused one probe contract and read about 40% low (58.9k gas per op). Re-measured on fresh deployments, the figure was corrected; on chain 97 it is 66.4k.

---

## What exists, and what Nettle adds

| Existing work | What it does | What Nettle does differently |
|---|---|---|
| Ghostlend (Zama Season 3, Builder track 2nd) | Confidential lending and leverage. Its **GhostGate** nets a pool's encrypted deposit intents against its withdrawal intents and reveals only the net direction and amount | The closest prior netting. GhostGate nets one pool's in-flows against its out-flows, with no counterparties. Nettle nets obligations between independent desks, reconciles both sides of every pair, and settles each desk's own net |
| Tessera (Zama Season 2) | A private settlement layer for institutions swapping tokenized real-world assets | Bilateral swap settlement, not netting of existing obligations; its repo had no decryption flow when we read it |
| null402 (PL Genesis) | Agentic confidential lending; reveals one solvency bit | Shares the one-bit-reveal idea, applied to book reconciliation rather than solvency |
| Zama Bounty S7 sealed-bid auction, and six sealed-bid entries in this hackathon | Encrypted bids, one clearing price | Nettle has no auction and no price discovery; the obligations already exist |
| `zaku` (this hackathon, Zama track) | A bilateral dark pool for naira/USDT | Bilateral matching, not multilateral netting |
| DripPay, PrivacyPad, Cifra, Vesper | Payroll, a launchpad, invoice factoring, wrappers | Different primitives; none touches the clearing layer |

Netting already appears once among Zama's winners: Ghostlend's GhostGate nets one pool's flows. Multilateral netting of obligations between independent parties, with two-sided reconciliation, appears in neither the prior winner set nor this hackathon's field, as far as we found ([`PRIOR_ART.md`](PRIOR_ART.md); we read the winners' repositories on 2026-12-22).

---

## Run it

```bash
npm install                                   # .npmrc sets legacy-peer-deps
forge test -vv                                # 83 tests, 14 suites; last run 2026-12-20: 83 passed, 0 failed
forge test --match-contract NettleCost -vv    # the local gas table
python3 sim/nettle_sim.py                     # the arithmetic check
npx tsx scripts/gas-by-direction.ts           # gas paid by debtors vs creditors in round 0, offline
npx tsx scripts/verify-live.ts                # re-checks the chain-97 rounds, read-only (uses the public demo desk keys)
BSC_TESTNET_RPC=https://97.rpc.thirdweb.com npx tsx scripts/audit-acl.ts --live --round 0   # live ACL audit
cd web && npm install && npx vitest run      # the site's tests
node scripts/screenshots.mjs                  # checks the deployed site end to end and refreshes docs/shots (needs Chrome)
```

| Variable (`.env`) | Purpose | Secret? |
|---|---|---|
| `BSC_TESTNET_RPC` | Chain-97 RPC for the scripts | No |
| `DESK1_PK` … `DESK5_PK` | Demo desk keys, used by `verify-live` and the seed script; also published in `web/src/demo/desks.json` | No (public demo keys) |
| `DEPLOYER_PK` | Deploys and seeds (`script/Deploy.s.sol`, `scripts/seed-rounds.ts`) | **Yes** |

Re-running the whole demo from scratch: `forge script script/Deploy.s.sol --rpc-url $BSC_TESTNET_RPC --broadcast --slow --with-gas-price 100000000`, then `npx tsx scripts/seed-rounds.ts`. The seed script resumes from the on-chain phase if it is interrupted.

## Pinned versions, and why

| Package | Pin | Reason |
|---|---|---|
| `@fhevm/solidity` | `0.14.9` exactly | `latest` resolves to 0.13.4, which has **no chain-97 support**: no `ZamaBscConfig`, no BSC addresses |
| `@openzeppelin/confidential-contracts` | `0.5.3` | Its peer-dependency metadata (`@fhevm/solidity@0.11.1`) is stale; it compiles against 0.14.9. Do **not** downgrade to satisfy the peer range: 0.11.1 loses `ZamaBscConfig` |
| `@zama-fhe/relayer-sdk` | `0.4.5` | Deprecated on npm in favour of `@zama-fhe/sdk`, a rewrite rather than a drop-in; see [`docs/costs.md`](docs/costs.md#sdk-note) |

Chain-97 protocol addresses resolve from `block.chainid` via `ZamaBscConfig`; none are hardcoded in the contracts.

## Design documents

- [`docs/superpowers/specs/2026-12-17-nettle-design.md`](docs/superpowers/specs/2026-12-17-nettle-design.md): design and trust boundary
- [`LEAKAGE.md`](LEAKAGE.md): per-role leakage and residuals R1–R12
- [`docs/costs.md`](docs/costs.md): cost method and results, local and chain 97
- [`docs/decryption-refusal.md`](docs/decryption-refusal.md): a real refusal, verbatim
- [`JUDGING.md`](JUDGING.md): the five criteria, mapped to files, tests and commands
- [`MAINNET.md`](MAINNET.md), [`PRIOR_ART.md`](PRIOR_ART.md), [`NETTLE_BRIEF.md`](NETTLE_BRIEF.md)
