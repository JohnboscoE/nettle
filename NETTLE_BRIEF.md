# Nettle — Build Brief

**Hackathon:** BNB Privacy Hackathon (HackQuest) — **Zama track: Confidential Onchain Finance**
**Prize:** $10,000 cUSDT across up to 5 winners (3,500 / 2,500 / 2,000 / 1,000 / 1,000). Zama may adjust by submission quality.
**Deadline:** 15 January 2027, 23:59 UTC
**Target:** place in the top 5. Not optimising for 1st.
**Chain:** BNB Smart Chain Testnet (chain 97)
**Stack:** Solidity + Foundry, React/Vite/TypeScript, Viem

---

## 1. What Nettle is

Several businesses owe each other money. Each submits its obligations **encrypted**. The contract works out what everyone nets to, and only net positions settle. Nobody — not other participants, not observers, not the operator — ever sees who owed whom what.

**Target user:** market makers and OTC desks settling recurring flows between venues. Their obligations are real, recurring and stablecoin-denominated, and publishing who they settle with and how much would hand rivals their book.

**Two reasons privacy is load-bearing (lead with both):**

1. **Capital efficiency.** If A owes B 100, B owes C 100 and C owes A 100, settling gross requires every party to hold 100 of liquid stablecoin. Netted, nobody needs any. This argument survives on-chain, where settlement is already instant and final.
2. **Counterparty-graph secrecy.** A public chain publishes your entire obligation graph. That exposes which customer you depend on, your cash position and your venue relationships. This is exactly why clearing is private in traditional finance, and it is currently impossible on-chain.

**The headline demo number:** "Five desks, $4.2M gross obligations, $180k actually moves, nobody learned anyone's exposures." One screenshot that answers the heaviest judging criterion.

### Do NOT drift into these
The traditional-finance pitch for netting also cites counterparty risk and settlement cost. **Both mostly evaporate on-chain** (atomic, final, cheap gas). If the writeup leans on them a judge will push back. Lead with capital efficiency and graph secrecy only.

---

## 2. Judging criteria and where the points are

| Criterion | What they ask | Nettle baseline | Target | How to get there |
|---|---|---|---|---|
| Use case | "What becomes possible when financial data stays confidential" | 16/25 | 21/25 | Named user (trading desks), capital-efficiency framing, gross-vs-net number on screen |
| Confidentiality design | "What stays encrypted and who can decrypt it" | 14/20 | 18/20 | Per-role leakage table, published honestly (§6) |
| Functionality | Full app on BSC testnet | 16/20 | 16/20 | Already the strong column — just finish it |
| User experience | Encrypted state made straightforward | 10/15 | 10-12/15 | Weakest column. "Netting" needs one sentence of explanation before anyone cares |
| Mainnet readiness | Clean, tested, documented, path to production | 14/20 | 18/20 | Foundry invariant tests, verified source, gas/HCU table, explicit mainnet gap list |

**Baseline ≈ 70. With the fixes ≈ 83.** 83 places in a field this duplicated.

---

## 3. Verified feasibility — what we actually tested

All of this was run, not assumed.

### ✅ Works

- **Compiles.** `ConfidentialNetting.sol` builds clean against `@fhevm/solidity@0.14.9` with `ZamaBscConfig`, solc 0.8.28. **5,226 bytes** deploy bytecode (limit 24,576).
- **Netting arithmetic is correct.** 20,000 randomised trials, 4–8 parties, random obligation matrices, simulated under real uint64 wrap-around semantics. **Zero invariant violations.** Sum of net debits always equals sum of net credits.
- **Op profile is comfortable.** 2 FHE ops per obligation submission, 5 FHE ops per party finalisation. Both far under the per-transaction ceiling. **Netting parallelises across transactions** — one party finalised per transaction — so the ceiling never binds. This is Nettle's biggest technical advantage over the alternatives we rejected.
- **Settlement token available.** OpenZeppelin `@openzeppelin/confidential-contracts@0.5.3` ERC-7984 **does compile** against fhEVM 0.14.9 — 15,361 bytes.
- **BSC config ships in the library.** No manual address wiring needed.

### ❌ / ⚠️ Breaks and traps

- **There are NO signed encrypted integers.** Only `euint8/16/32/64/128/256`, `ebool`, `eaddress`. A net position is inherently signed. **The two-accumulator design is mandatory**, not a style choice.
- **`FHE.sub` wraps silently on underflow.** There is no revert, because you cannot branch on ciphertext.
- **The discarded intermediate leaks the exact net.** Demonstrated: a party owing 500 and owed 1,200 produces a discarded `owes - owed` of `18446744073709550916`, and `2^64 - 18446744073709550916 = 700` — the true net, exactly. **Never `FHE.allow` or `makePubliclyDecryptable` a pre-select intermediate.** This is the single most likely way to destroy the confidentiality claim.
- **OZ peer-dependency conflict.** `@openzeppelin/confidential-contracts@0.5.3` declares a peer dep on `@fhevm/solidity@0.11.1`. Install fails with ERESOLVE. **Use `--legacy-peer-deps`.** The metadata is stale — it compiles fine against 0.14.9. Do not downgrade to 0.11.1: that version has no `ZamaBscConfig`.
- **Contract size if combined.** Nettle (5.2KB) + ERC7984 (15.4KB) ≈ 20.6KB against a 24.6KB limit. **Keep them as separate contracts**; Nettle calls into the token. Do not inherit both.
- **`npm install @fhevm/solidity` resolves to 0.13.4**, which has no BSC support. **Pin 0.14.9 explicitly.**

### ❓ Unverified — resolve on day 1

- **Real per-FHE-op gas cost on BSC testnet.** Our working figure (~1M gas/op) comes from one project's README about Sepolia, not from Zama documentation. It does not bind Nettle's design at 2 and 5 ops, but it determines how many obligations fit in a batch. **Run the probe in §5, Day 1.**

---

## 4. Environment and addresses

```bash
npm install @fhevm/solidity@0.14.9
npm install @openzeppelin/confidential-contracts@0.5.3 @openzeppelin/contracts --legacy-peer-deps
```

**BNB Smart Chain Testnet — chain ID 97**

| Component | Value |
|---|---|
| RPC | `https://data-seed-prebsc-1-s1.bnbchain.org:8545` (alt: `https://bsc-testnet-rpc.publicnode.com`) |
| Explorer | `https://testnet.bscscan.com` |
| Faucet | `https://testnet.bnbchain.org/faucet-smart` (0.3 tBNB / 24h) |
| Zama relayer | `https://relayer.testnet.zama.org` (no API key needed on testnet) |
| Zama protocol ID | 10001 |
| Gateway chain ID | 10901 |
| ACL | `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36` |
| Coprocessor / FHEVMExecutor | `0x24f6bBCd97E2FE90E43cb9C32B89A9828d8Ece08` |
| KMSVerifier | `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB` |
| InputVerifier | `0xDd378841F0125656b97818d9d371e1027Df4c424` |
| Wrappers registry (holds cUSDCMock) | `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43` |

Inheriting `ZamaBscConfig` resolves ACL / Coprocessor / KMSVerifier automatically from `block.chainid`. Do not hardcode.

**Hard limits:** 20,000,000 HCU per transaction, 5,000,000 HCU sequential depth. Read live values with `getMaxHCUPerTx()` / `getMaxHCUDepthPerTx()` on the deployed `HCULimit` contract. Separately, BSC enforces **EIP-7825 via BEP-652: a hard 16,777,216 gas cap per transaction**, rejected at validation. For Nettle, gas is the binding ceiling, not HCU.

---

## 5. Build roadmap — 15 days from 29 December

**Day 1 — Resolve the unknown, before building anything**
- Deploy a throwaway contract that chains K `FHE.min` calls on euint64. Binary-search K until the transaction reverts. Record gas and HCU per op. This number sizes every batch decision downstream.
- Deploy a hello-world FHE contract to chain 97, encrypt an input through the relayer, decrypt it back. Prove the full round-trip works before writing product code.

**Days 2–4 — Core contract**
- `ConfidentialNetting.sol`: join, submitObligation, closeSubmissions, finalizeParty.
- Two accumulators per party (`owes`, `owed`). Never compute a signed net.
- ACL discipline: `FHE.allowThis` on accumulators; `FHE.allow(net, party)` so each party decrypts only its own net. Nothing else is ever allowed.

**Days 5–7 — Settlement leg**
- Separate ERC-7984 confidential token contract for settlement.
- Net debits transfer confidentially to net creditors. **Without a confidential settlement token the net amounts leak on the transfer, which makes the whole privacy claim theatre.** This leg is not optional.

**Days 8–10 — Frontend**
- React/Vite/TypeScript + Viem + Zama relayer SDK.
- Client-side encryption of obligation amounts; keys never leave the browser.
- Screens: join round → submit obligations → round closes → see your own net → settle.
- The gross-vs-net counter is the hero element. Make it the first thing on screen.

**Days 11–12 — Tests (see §7)**
- Foundry invariant and fuzz suite. This is where the mainnet-readiness points are.

**Day 13 — Leakage analysis document (see §6)**
- This is where the confidentiality-design points are. Do not skip it under time pressure; it is worth more than another feature.

**Day 14 — Submission assets**
- 3-minute video, X thread or article, README, verified source on testnet BscScan.

**Day 15 — Buffer.** Assume something breaks.

**Scope discipline:** if you are behind on day 10, cut frontend polish, not the tests or the leakage document. Judges score "clean, tested, documented" and "explain what stays encrypted" explicitly. They do not score animation.

---

## 6. The leakage analysis — the highest-value writeup

The criterion asks what stays encrypted and who can decrypt it. Almost nobody in the field will answer it rigorously. Produce a per-role table:

| Role | Learns | Cannot learn |
|---|---|---|
| Outside observer | Who participated, that a round settled, participant count | Any obligation amount, any net, who owed whom |
| Participant | Their own obligations (they submitted them), their own net | Others' bilateral amounts, others' nets |
| Settlement counterparty | That a net transfer occurred | Its amount (if ERC-7984 is used) |
| Operator / deployer | Nothing beyond the observer view | Everything else |

**State the residual honestly.** A participant knows their own row of the obligation matrix and their own net. With N participants there are N−1 independent net equations against N(N−1)/2 unknown bilateral amounts, so the system is underdetermined for N ≥ 4 — but a participant can still bound certain *combinations* of others' obligations. At N = 3 it degrades materially.

**Mitigations to implement and document:**
- `MIN_PARTICIPANTS = 4` enforced on `closeSubmissions` (already in the contract).
- Nets revealed only to their owner, never published.
- Settlement through ERC-7984 so the transfer does not leak the net.
- Batch obligations across multiple periods so participants cannot time-correlate a single obligation.

Writing the uncomfortable part down scores better than pretending it isn't there. A judge who finds a leak you didn't disclose marks you down twice.

---

## 7. Tests to write

**Invariants (Foundry `invariant_` + fuzz):**
1. Sum of all net debits equals sum of all net credits. *(Verified in simulation over 20,000 trials — now prove it on-chain.)*
2. No party's net debit exceeds the total it submitted as obligations.
3. Settlement conserves value: total transferred in equals total transferred out.
4. A round cannot settle twice; `finalizeParty` cannot be called twice for the same party.
5. `closeSubmissions` reverts below `MIN_PARTICIPANTS`.
6. No obligation can be submitted after the round closes.
7. A non-member cannot submit or be named as a counterparty.

**Confidentiality tests (these are the ones that matter):**
8. **No pre-select intermediate is ever ACL-allowed.** Assert that `debit` and `credit` handles never appear in an `FHE.allow` or `makePubliclyDecryptable` call. Consider a test that enumerates every allowed handle in a round and asserts the set equals exactly {own netDebit, own netCredit} per party.
9. Party B cannot decrypt party A's net.
10. An outside address cannot decrypt any handle.

**Cost tests:**
11. Measure and assert gas + HCU for `submitObligation` and `finalizeParty`. Fail the test if either exceeds a budget you set. This both protects against regression and produces the cost table for the writeup.

**Fork tests:** run against live BSC testnet (`forge test --fork-url https://bsc-testnet-rpc.publicnode.com`) so the results are against Zama's real deployment, not a mock.

---

## 8. What the agent should watch for while building

1. **Never expose a pre-select intermediate.** Re-read §3. This is the one mistake that silently destroys the product's entire claim while everything still appears to work.
2. **Never branch on ciphertext.** `if (encryptedCondition)` does not compile. Use `FHE.select`, and move to a non-encrypted path only via the decryption oracle.
3. **FHE arithmetic wraps silently.** No overflow revert exists. Every `add` and `sub` needs a reasoned argument for why wrap cannot occur or cannot matter.
4. **ACL is opt-in and easy to get wrong in both directions.** Forgetting `FHE.allowThis` breaks the contract on the next use of a handle; adding `FHE.allow` too broadly leaks. Audit every allow call.
5. **Pin versions.** `@fhevm/solidity@0.14.9` exactly. The `latest` tag resolves to 0.13.4 and silently loses BSC support.
6. **Keep the token separate from the netting contract** or you approach the 24.6KB bytecode limit.
7. **Every FHE op costs real gas.** Before adding any loop over parties inside a single transaction, count the ops and check against the probe result from Day 1.
8. **Do not build a confidential payroll, payment link, escrow, invoice tool or sealed-bid auction.** Those categories are already contested (see §9). If the design starts drifting toward "private payments," stop.

---

## 9. Competitive landscape — do not duplicate these

~12 public Zama-track entries existed by 17 December (treat as a floor; GitHub search only finds repos that name the hackathon):

| Category | Count | Examples |
|---|---|---|
| Confidential payroll | 3 | `Simplemon-41/sealedpay`, `mikeykun477/sealed-payroll`, `beaulowo/zama-confidential-payroll` |
| Sealed-bid auctions | 3 | `kangpenyet3/sealedbid-bsc`, `newgodev/veilclear`, `nauquu/sealed-bid-fhe` |
| Escrow / checkout / invoices | 3 | `DesignMaster-Solutions/sealed-escrow`, `Stapleport/Collect-Zama`, `bugshunter666/quittance` |
| Prediction markets | 1 | `profit44/duga-confidential` |
| Collateral registry | 1 | `onchaindc/cairn` |
| Finance suite | 1 | `mahofmahof/cloak-vault` (live app, forge fork tests passing) |

**No netting, no lending, no credit, no oracle.** Zama demonstrably spreads winners across categories — Season 3's five Builder Track winners were a wallet, a lending protocol, a buyback venue, a payments app and invoice factoring. Being alone in a category is close to the whole game.

**Prior Zama winners to avoid re-treading:** Ghostlend (confidential lending and leverage), null402 (agentic confidential lending), DripPay (payroll), PrivacyPad (private launchpad), Confidential Buybacks (dark pool), Cifra (invoice factoring), AttestRail (compliance attestations), Vesper/Blackout (token wrappers), Cipher21 (blackjack).

---

## 10. Reference resources

**Zama**
- Protocol docs: `https://docs.zama.org/protocol`
- Branching / `FHE.select`: `https://docs.zama.org/protocol/solidity-guides/smart-contract/logics/conditions`
- Public decryption: `https://docs.zama.org/protocol/solidity-guides/smart-contract/oracle`
- HCU limits: `https://docs.zama.org/protocol/solidity-guides/fhe-computation-costs/hcu`
- fhEVM repo: `https://github.com/zama-ai/fhevm`
- Developer support: `developer@zama.org`
- **Office hours: Tuesday 22 December 2026, 10:00 UTC.** Cheapest possible way to de-risk. Ask about the per-op gas figure on BSC and about ERC-7984 settlement patterns.

**Reference implementations worth reading (not copying)**
- `Himess/ghostlend` — the best FHE liquidation design in the field. Study its two-phase poke/finalize pattern, its single-bit reveal, and its ACL discipline. Its `OracleAdapter.sol` is explicitly non-FHE.
- `mahofmahof/cloak-vault` — runs `forge test --fork-url` against live BSC testnet. Copy that testing posture.
- `palra/zama-bounty-confidential-auction` — Zama's own commissioned sealed-bid reference, good for FHE patterns.

**BNB Chain**
- BSC testnet docs, chain ID 97, tBNB faucet (see §4).
- BEP-652 / EIP-7825 transaction gas cap: `https://docs.bnbchain.org/announce/mendel-bsc/`

**Not useful for Nettle**
- Goldsky `zama.decrypted_transfers` — indexes ERC-7984 transfers only, and requires per-wallet per-token delegation. Nettle's nets are decrypted by their owner, not by a delegate. A plain event indexer over Nettle's own events is sufficient.

---

## 11. Submission checklist (Zama track requirements)

- [ ] Functioning BSC testnet deployment
- [ ] Live web demo
- [ ] Smart contract + frontend source, public repo
- [ ] Clear project documentation
- [ ] 3-minute video pitching the project
- [ ] X thread or article introducing the project
- [ ] Verified source on testnet BscScan
- [ ] Leakage analysis document (§6)
- [ ] Gas/HCU cost table (§7, test 11)
- [ ] "What mainnet needs" section: audit scope, confidential-token dependency, operator trust assumptions, what breaks at scale

---

## 12. If something breaks, come back with

- The Day-1 probe number (gas and HCU per FHE op on chain 97). Everything downstream sizes off it.
- Any ACL error — those are usually a missing `allowThis` on a handle reused across transactions.
- Any case where a net looks wrong: check first whether a wrapped intermediate escaped a select.

---

## 13. Rules and compliance

### Where Nettle aligns strongly

The Zama track's binding instruction is **"make confidentiality essential to the use case."** The test a judge applies is: would this project still make sense without FHE?

- Confidential payroll without FHE is still payroll, just public. The product survives.
- **Netting without FHE is self-defeating** — you would have published the exact obligation graph the product exists to protect. It cannot be built any other way.

Nettle passes that test harder than most of the field. Say this explicitly in the writeup.

Other requirements, all satisfied: confidential onchain finance app ✓, Zama Protocol ✓, BNB Smart Chain testnet ✓, FHE computing on encrypted data ✓.

Netting is **not** on the track's suggested idea list (payroll, stablecoin payments, private balances, tokenized assets, sealed-bid sales, prediction markets, AI agent payments). That list is illustrative, not exhaustive — being off it is the advantage, not a rule problem.

### Mandatory submission links — all four, or the entry is invalid

HackQuest requires four links on **every** submission, on top of track requirements:

1. **Codebase** — public repo
2. **App website** — a deployed, publicly reachable URL, not just the repo. Ship the frontend to Vercel and keep the URL live through judging.
3. **Social media introduction** — an X post or article introducing the project
4. **Video pitch** — 3 minutes for the Zama track

Plus the Zama track's own list: functioning BSC testnet deployment, live web demo, contract + frontend code, clear documentation.

**The app website is the one most likely to be missed.** It is a separate requirement from the repo. Budget for deployment, not just local `dev`.

### A required section the build plan was missing

The hackathon instructs entrants to **"identify prior work and describe what is new."** This is a scored, explicit requirement — add a `PRIOR_ART.md` to the repo covering:

- **Confidential lending prior art:** Ghostlend (confidential lending and leverage, Zama Season 3), null402 (agentic confidential lending, PL Genesis). Both encrypt borrower positions; both read prices from a public oracle.
- **Sealed-bid prior art:** Zama Bounty Season 7 commissioned a confidential single-price auction; implementations exist from Palra, RegisGraptin and 0xalexbel.
- **Payments/payroll prior art:** DripPay, PrivacyPad, Cifra, AttestRail, Vesper, Blackout.
- **What is new in Nettle:** multilateral netting on encrypted obligations is absent from both the prior Zama winner set and the current hackathon field. Nobody has applied FHE to the clearing layer.

This section costs an hour and directly answers a stated requirement. Do not skip it.

### Compliance risks to check before building

- **Register on HackQuest and select the Zama track now.** Registration may require organizer approval. Discovering a registration problem in January is fatal; discovering it in December is a five-minute fix.
- **Original-work rule.** Other BNB Chain and HackQuest events have required projects to be new developments, built during the event window, not previously submitted or funded. The general terms for *this* hackathon have not been read — **read them on the HackQuest page before writing production code.** Nettle is clean either way (conceived and started 17 December, inside the 15 December window), but confirm.
- **Do not reuse MAPTLE code.** MAPTLE is a separate entry in a separate hackathon. Its *domain insight* can inform Nettle's thinking; its *code* must not appear in this repo. Keep the repositories entirely separate.
- **The skeleton in `ConfidentialNetting.sol` is a starting point, not the submission.** Rewrite it as your own work rather than committing it verbatim.
- **Prize is paid in cUSDT**, not plain USDT. HackQuest displays a USD-equivalent figure. Confirm the redemption path before counting on a figure.
- **Zama may adjust the 3,500 / 2,500 / 2,000 / 1,000 / 1,000 split** by submission quality, and HackQuest's own disclaimer allows prizes to change if few submissions meet the host's standard.

### Multi-track note

Several entrants are running dual-track submissions (one entry is targeting both Four.meme and Nym). Nettle's settlement leg is conceptually close to the Privacy Pools and Hinkal tracks, but each of those requires **its own SDK in a core operation** — so a second submission would be a real second integration, not a free double-dip. Not recommended on a 15-day budget.
---

## 14. v1 review findings and the reconciliation decision

A code review of `ConfidentialNetting.sol` (v1) found six real defects. All six were verified against the source. **`Nettle.sol` is the corrected version — use it, not v1.**

### The defect that mattered most

v1 declared `event ObligationSubmitted(uint256 indexed round, address indexed debtor, address indexed creditor)` and took the creditor as a plain address argument. **The complete obligation graph sat in indexed event logs, searchable by anyone** — directly contradicting §6's claim that an outside observer cannot learn who owed whom. The leakage table and the contract disagreed, and the contract was right.

### All six, and the fixes in v2

| # | v1 defect | v2 fix |
|---|---|---|
| 1 | Obligation events published the full debtor→creditor graph | **Full-row submission.** Every member submits one encrypted amount per other member, zeros included, in one transaction. Nothing in calldata or logs distinguishes a real obligation from a zero. |
| 2 | Debtors self-reported with no verification; encrypted amounts make under-reporting undetectable | **Two-sided reconciliation** (see below) |
| 3 | Open `join` — sybil addresses could reach `MIN_PARTICIPANTS` and collapse the privacy set to 2 without the honest party knowing | Operator fixes the member set at `createRound`. Open join removed entirely. |
| 4 | Anyone could `closeSubmissions` early | `onlyOperator` |
| 5 | No amount cap — a hostile member could wrap a creditor's accumulator and silently corrupt its net | `FHE.min(v, MAX_OBLIGATION)` on every entry. `MAX_OBLIGATION = 1e15`, `MAX_MEMBERS = 100`, so the worst-case accumulator is 1e17 against a 2^64 ceiling of 1.8e19 — cannot wrap even if everyone maxes every entry. |
| 6 | Phase named `Settled` while no value moved | Renamed `NetsComputed`. Settlement remains days 5–7. |

### Decision: two-sided reporting (option B)

**Self-reporting is not acceptable for the target user.** Trading desks are adversarial counterparties with money at stake — that adversarial relationship is the entire reason clearing houses exist. A netting system where you declare your own debts and nobody checks is an honour system, not a clearing system, and a judge scoring "real-world applicability" will say so.

Both sides report: the debtor submits what it owes each member, the creditor submits what it is owed by each member. The contract compares each ordered pair under encryption and the round reconciles only if every pair agrees.

**The structural bonus:** two-sided reporting and the event-leak fix are the same change. Because reconciliation requires a complete row from every member, zeros included, there is nothing left in the logs to distinguish a real obligation from an absent one. Fixing the trust gap fixes the privacy gap.

### The disclosure nuance the review missed

**Do not publish per-pair match results.** A visible per-pair mismatch identifies that those two parties have a relationship — which re-leaks the graph through the back door, undoing fix 1.

But an aggregate-only "the books don't reconcile" is operationally useless: you cannot resolve a dispute you cannot locate.

v2 resolves this: the **aggregate** bit is made publicly decryptable; each **per-pair** result is ACL'd to exactly the two parties to that pair. Disputing parties can locate their own mismatch; observers learn only whether the round reconciled. Record this in the §6 leakage table as its own row.

### Costs this adds

- Per row entry: 1 clamp + 1 accumulate ≈ 2–3 FHE ops. A row of N−1 entries for N=5 is roughly 12 ops — fits one transaction, but **check it against the Day-1 probe before assuming it does, and split the row across transactions if it doesn't.**
- Per pair: 1 `FHE.eq` + 1 `FHE.and` into the running aggregate = 2 ops. For N=5 that is 10 pairs, so run `reconcilePair` as its own transaction per pair rather than looping on-chain.
- **UX cost:** each member now signs two row submissions instead of one per obligation. That is strictly better than v1's per-obligation signing, but the round has more phases. Reflect the phases in the UI: Submitting → Reconciled → Nets computed → Settled.

### Still open after v2

- **Settlement does not exist yet** (days 5–7). `NetsComputed` is not `Settled`.
- **Nothing forces a member to submit.** A member who never submits a row stalls the round. v2 has no timeout or penalty. Decide whether the operator can evict a non-submitter, or whether an unsubmitted row counts as all-zeros after a deadline. Either choice has privacy consequences — document whichever you pick.
- **The operator is trusted** to pick an honest member set and to publish reconciliation. That is a real trust assumption and it belongs in the leakage table's operator row, not hidden.

---

## 15. Field update and structural changes (19 December)

### The field roughly doubled in four days

~70 public entries now name this hackathon, up from ~36 on 17 December. Zama track is now **15+**, and **sealed-bid auctions alone are at six** (`sealedbid-bsc`, `veilclear`, `sealed-bid-fhe`, `blindbid-zama-bnb`, `bidseal-bnb-privacy`, plus `sealedlaunch` on Flap). AnomaPay is past thirty and is mostly privacy simulators and explainers.

**Nearest neighbour, new on 18 December:** `RaphaelC4/zaku` — "bilateral dark pool for naira/USDT on BSC testnet," Zama track. Bilateral, not multilateral, and a dark pool matches orders rather than netting obligations — but it is the closest thing to Nettle that has appeared, and it must be named in the prior-art table. Also worth naming: `SQKhanh/hq-ciphersettle`, a B2B invoice and settlement router, though it is on the NEAR Intents track with an entirely different mechanism.

**Multilateral netting is still unoccupied.** The category bet holds.

### Structural changes to make before building

**1. Delete the trusted operator.** v2 made the operator a trusted party — it creates the round, is the only caller of `publishReconciliation`, and picks the member set. That is a weakness, not a feature: a protocol that owns its own fairness has no admin key, no override, and every lifecycle step callable by anyone.

Once member acceptance exists (the fix for v2 finding 2), the operator's power collapses on its own: a padded round simply never gets accepted by the real desk. So make the proposer a *proposer*, not an operator —

- `createRound` stays open to anyone; it proposes nothing until members accept.
- `publishReconciliation` becomes **permissionless**, gated on "all n rows reconciled" rather than on `msg.sender`.
- `computeNet` and `reconcilePair` are already permissionless. Keep them that way.

This removes the operator row from the leakage table entirely and is a direct scored point under mainnet readiness.

**2. Give the stalled round an exit.** Every state that can hold value needs a written answer to "who moves it forward, and what happens if nobody does." Nettle currently has none — one silent member stalls the round forever. With decision A (round fails on mismatch) already made, add the matching timeout: a grace period after which anyone can void the round. Write the exit for *each* phase, not just this one.

**3. Write the trust boundary table before any code.** Two columns: what the contract guarantees (reconciliation, net arithmetic, ACL scoping, caps) versus what the integrating desk keeps (identity, who it chooses to transact with, off-chain dispute resolution). Anything not in column one is not enforced on chain, and the README must say so. This belongs on the README's first screen.

**4. Parity vector — nearly free, and you already have it.** `nettle_sim.py` runs the same netting arithmetic off chain. Freeze a shared test vector and require the contract and the simulation to agree to the smallest unit. One test file, and it is strong evidence under "clean, tested code."

**5. Put the demo shortcuts in their own contract.** A `NettleDemo.sol` that seeds the pre-run rounds and **reverts if `block.chainid == 56`**. Say so in the README. This pre-empts "is the demo faking it?" before a judge asks.

**6. Provable versus impossible — state both plainly.** Under-reporting is **impossible to hide**: reconciliation catches it by construction. A griefer **can** stall a round, and that is only **provable to the counterparty**, not publicly, because only the aggregate is published. Saying which is which scores; letting a judge discover the second one does not.

### Packaging — read this twice

Slimon lost Bitget S2 on packaging, not engineering. Its judge-scored half was built and its quant half was zeroed, and the causes were: scored metrics pointed at from a JSON file instead of printed in the README, a video scripted in `DEMO.md` and never recorded, no stated date range for the evidence, and no real transaction to point at. **Every one of those failure modes is available to Nettle.** Specifically:

- **Measured numbers on the README's first screen, including the unflattering ones.** Gross versus net for the demo round, FHE operations per `submitRow` and per `computeNet`, measured gas per transaction on chain 97, test count, coverage. A figure that lives only in a test log scores nothing — judges scan, they do not clone.
- **Record the video.** Do not script it and leave it.
- **State the evidence window in one line:** how many complete rounds ran on BSC testnet, over what dates, with transaction hashes.
- **At least one complete real round on testnet with its hashes published.** Testnet is not a handicap — the rules allow it, so "real" means real end-to-end runs, not mocked ones.
- **"Remove a sponsor and it stops" table.** For Nettle this row is the whole pitch: remove Zama FHE and the product cannot exist, because publishing the obligation graph is precisely what it exists to prevent. That is the "confidentiality is essential to the use case" criterion, as one table row.
- **"What exists vs what we add" table**, naming Ghostlend, null402, the six sealed-bid entries and `zaku`, with what each does and what Nettle does differently.
- **Maturity box: Real / Recorded / Not built.** Settlement is days 5–7 and may not land. Say which parts are which rather than letting a judge find out.
- **Pin versions and say why.** `@fhevm/solidity@0.14.9` because `latest` resolves to 0.13.4 and has no BSC support; `@openzeppelin/confidential-contracts@0.5.3` with `--legacy-peer-deps` because its peer dependency claims 0.11.1 and that metadata is stale.

Templates for the README first screen, the criterion-to-file map and the agent hand-off are in the hackathon skill's `assets/` directory — use them rather than inventing a structure.
