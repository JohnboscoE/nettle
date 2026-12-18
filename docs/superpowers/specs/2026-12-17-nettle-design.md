# Nettle — Design

Date: 2026-12-17 · Status: draft for approval
Supersedes the contract sketches in `ConfidentialNetting.sol` (v1) and the pasted v2. Where this disagrees with `NETTLE_BRIEF.md`, this wins.

## 1. Intent

Several trading desks owe each other stablecoin. Each submits its obligations encrypted; the contract computes every desk's net under FHE; only nets move, through a confidential token. Nobody learns who owes whom or how much.

Two reasons this has to be confidential, and the only two the pitch leads with:
1. **Capital efficiency** — netted settlement needs a fraction of the liquidity gross settlement does.
2. **Counterparty-graph secrecy** — a public chain would publish each desk's book.

Hackathon target: top 5 in the Zama track, deadline 15 Jan 2027 23:59 UTC, BSC testnet (chain 97).

## 2. Goals, non-goals, anti-goals

**Goals**
- One full round on BSC testnet, 4–8 desks: consent → submit → reconcile → net → settle.
- Two-sided reporting: debtor and creditor both report every pair; the contract checks they agree, under encryption.
- Each desk can decrypt only its own net and its own pair-match results.
- Settlement through an ERC-7984 token in which neither amounts nor direction (payer vs receiver) are visible.
- Tests, cost table, leakage analysis, prior-art note, live site, video, X post (brief §11, §13).

**Non-goals (hackathon)**
- Resubmission after a failed reconciliation (described for mainnet in §9, not built).
- Multi-period batching, obligations sourced automatically from trades, a production stablecoin, mainnet deployment.

**Anti-goals — fail even if it "works"**
- Anything that publishes a per-pair fact: an event, calldata or public decryption that names a (debtor, creditor) pair or depends on one pair's values.
- Any `FHE.allow` / `makePubliclyDecryptable` on a pre-select intermediate (`owes − owed` when not a debtor, and vice versa).
- Drifting into payments, escrow, payroll or auctions. Leaning the pitch on counterparty risk or settlement cost.

## 3. Constraints

- `@fhevm/solidity@0.14.9` pinned exactly; `@openzeppelin/confidential-contracts@0.5.3` with `--legacy-peer-deps`.
- Token is a separate contract from Nettle (bytecode limit).
- Per transaction: 16,777,216 gas (BEP-652), 20M HCU, 5M HCU depth. Any loop over members must fit; size with the Day-1 probe.
- No signed encrypted integers; `FHE.sub` wraps silently; no branching on ciphertext.

## 4. Approaches considered

| Decision | Options | Chosen | Why |
|---|---|---|---|
| Who reports obligations | A debtor only · **B both sides** · C creditor only | **B** (user) | A and C each let one side lie undetectably. B costs ~2 ops per ordered pair. |
| Hiding the graph at submission | **Full rows, zeros included** · encrypted counterparty (`eaddress`) + select over members | **Full rows** (user, in v2) | Same O(n) cost, much simpler, nothing in calldata or logs separates a real obligation from a zero. |
| Books don't match | **A fail the round** · B resubmission window | **A** (user); B written up for mainnet (§9) | A is one terminal phase. B needs a uniform-resubmission rule to avoid leaking who mismatched. |
| Settlement | **Pool: every member pays in, every member is paid out** · direct debtor→creditor transfers · plain ERC-20 | **Pool** (my call) | Netting produces nets, not a payment graph, so direct transfers would need a route and would publish edges. Pay-in-only-by-debtors reveals each desk's direction. Plain ERC-20 reveals amounts. |
| Short-funded payer | **Collect → reveal one "everyone paid" bit → pay out or refund** · pay out immediately | **Collect-then-reveal** (my call) | ERC-7984 moves 0 instead of reverting on insufficient balance, so paying out immediately would silently break conservation. |

## 5. Round lifecycle

```
Proposed ──accept×n──▶ Submitting ──2n rows──▶ Reconciling ──n rows checked──▶ RevealPending
                                                                                   │
                                     Failed ◀── bit = false ── finalizeReconciliation(proof)
                                                                                   │ bit = true
                                                                                   ▼
Settled ◀─ payOut×n ─ PayingOut ◀─ true ─ finalizePayIn(proof) ◀─ payIn×n ─ Netting(computeNet×n)
                                   └─ false ─▶ Refunding ─ refund×n ─▶ Unwound
```

### 5.1 Proposed → Submitting (consent)
- `createRound(members[], publishTotals)`: caller becomes operator. 4 ≤ n ≤ 8 for the hackathon (`MAX_MEMBERS` lowered from 100 to what the probe shows fits in one `reconcileRow`).
- `accept(r)`: each member confirms. Submission opens only when all n have accepted. A desk declines a round whose member list it does not trust; this is the defense against an operator padding the round with its own addresses.
- At accept time each member also calls `token.setOperator(nettle, until)` so settlement can pull funds. (My call: one step for the user in the UI.)

### 5.2 Submitting
- `submitRow(r, encs[n], proof, isDebtorRow)` as in v2: one entry per member in member order; the caller's own entry is skipped (no `fromExternal`, saves ops). Every entry is clamped with `FHE.min(v, MAX_OBLIGATION)`.
- Debtor row → `debtorClaim[me][j]`, accumulates `owes[me]`. Creditor row → `creditorClaim[j][me]`, accumulates `owed[me]`.
- If `publishTotals`: debtor rows also accumulate `totalGross` (+1 op per entry).
- When all 2n rows are in, the phase moves to Reconciling automatically.

**Wrap argument:** each accumulator sums ≤ n−1 clamped entries; with `MAX_OBLIGATION = 1e15` and n ≤ 8 the maximum is 7e15 < 2^64. `totalGross` sums ≤ n(n−1) entries ≤ 5.6e16 < 2^64.

### 5.3 Reconciling (replaces v2's `reconcilePair`)
- `allMatched` is initialized to encrypted `true` at round creation (`allMatchedInit` removed).
- `reconcileRow(r, debtor)`: anyone may call; requires phase Reconciling and `!rowChecked[debtor]`. For each creditor j ≠ debtor: `m = FHE.eq(debtorClaim[debtor][j], creditorClaim[debtor][j])`; `FHE.allow(m, debtor)`; `FHE.allow(m, j)`; `allMatched = FHE.and(allMatched, m)`. Cost: 2(n−1) ops.
- All n debtors are reconciled uniformly, so calldata reveals nothing beyond "every row was checked".
- When `rowsChecked == n`: `FHE.makePubliclyDecryptable(allMatched)`, phase → RevealPending.

### 5.4 Reveal → Netting or Failed
- `finalizeReconciliation(r, bool cleartext, bytes proof)`: anyone may call; verifies the KMS decryption proof on-chain (`FHE.checkSignatures` in recent fhEVM — **confirm the exact API in 0.14.9 on Day 1**). `true` → Netting; `false` → Failed (terminal).
- On Failed, each desk decrypts its own pair-match bits to see which of its pairs disagreed, and the operator proposes a fresh round. No net is ever computed on unreconciled books.

### 5.5 Netting
`computeNet(r, p)` as in v1/v2: `gt`, two `sub`s, two `select`s; allow `netDebit`/`netCredit` to the contract and to `p` only. If `publishTotals`: `totalNet += netDebit` (+1 op). When all n are done: if `publishTotals`, make `totalGross` and `totalNet` publicly decryptable (these drive the headline number). Phase → PayingIn.

### 5.6 Settlement (pool)
- `payIn(r, p)`: anyone may call, once per member. `FHE.allowTransient(netDebit, token)`; `sent = token.confidentialTransferFrom(p, nettle, netDebit)`. Every member pays in; a net creditor's `netDebit` is an encrypted 0. Store `sent[p]`; `allPaid = FHE.and(allPaid, FHE.eq(sent, netDebit))`.
- After n pay-ins: make `allPaid` publicly decryptable; `finalizePayIn(r, cleartext, proof)`.
  - `true` → PayingOut: `payOut(r, p)` transfers `netCredit[p]` from the pool to `p` for every member (encrypted 0 for net debtors). → Settled.
  - `false` → Refunding: `refund(r, p)` returns `sent[p]` to every member. → Unwound.
- Every member appears in exactly one transfer in and one transfer out, so token events show the same pattern for debtors and creditors.

### 5.7 Deadlines (my call — added at builder check)
Without them, one desk that never accepts, submits or pays leaves the round stuck forever. Each phase has a deadline set at creation. After it passes, anyone may call `expire(r)`: before Netting → Failed; during PayingIn → Refunding. This reveals that *someone* did not act, not who or anything about amounts.

**Conservation:** if all pay-ins succeed, Σ in = Σ netDebit = Σ netCredit = Σ out, and the pool's balance for the round returns to 0. If any fails, refunds return exactly what was received.

## 6. Contracts

- `Nettle.sol` — rounds, rows, reconciliation, nets, pool settlement. Split settlement into `NettleSettlement.sol` only if bytecode exceeds ~20KB.
- `TestUSD.sol` — OZ `ERC7984` with a public, rate-limited `mint` for testnet desks. (My call: our own token, so the demo controls balances. `cUSDCMock` in the wrappers registry is the fallback if minting it is open.)
- Events carry only round, member and phase. No event or public function takes or returns a (debtor, creditor) pair.

## 7. Disclosure — what leaks, to whom (input to the leakage doc)

| Role | Learns | Cannot learn |
|---|---|---|
| Outside observer / operator | Member list, round timing, that every member submitted 2 rows, pay-in/pay-out transfers (one each per member, amounts hidden), the "books match" bit, the "everyone paid" bit; and if `publishTotals`, total gross and total net | Any obligation, any edge, any desk's net or direction |
| Member | Its own rows and net (computable from its own rows anyway), whether each counterparty's claim matched its own | Any other desk's obligations, net or direction |
| Coalition of all but two members | If `publishTotals`: the exact obligation between the remaining two (total gross minus everything the coalition knows) | Without `publishTotals`: nothing beyond each member's own view |

Notes for the write-up:
- The brief's "N−1 equations vs N(N−1)/2 unknowns" argument no longer applies: a desk's net is a function of its own rows, so netting gives it nothing new. The real residual risk is published totals plus collusion. This is what `MIN_MEMBERS = 4` and the consent step guard.
- Default disclosure: the "everyone paid" bit reveals that *someone* defaulted, not who.
- `publishTotals` is set when the round is created and is visible before anyone accepts. The demo round sets it; desks that don't want it, don't accept.

## 8. Testing

- **Harness (resolved 2026-12-17):** `@fhevm/forge` 0.14.x deploys the real fhEVM host contracts inside Foundry on chain 31337. `ZamaBscConfig` supports 31337, its `decrypt` enforces the ACL, and `decryptPublicWithSignatures` produces proofs for `FHE.checkSignatures`. Live-fork tests still cannot see values; they are used only for deployment checks.
- Value tests (mock): the brief's §7 invariants 1–3, plus: mismatched rows ⇒ Failed and no net computed; short-funded payer ⇒ Unwound with exact refunds; clamped entries.
- ACL tests (fork or mock): the allowed set per round equals exactly {own netDebit, own netCredit, own pair-match bits} per member plus the published bits/totals; no pre-select intermediate is ever allowed.
- State-machine tests: every phase gate, every "once only", non-members rejected, no submission before all accept.
- Cost tests: gas and HCU for `submitRow`, `reconcileRow`, `computeNet`, `payIn`, `payOut` at n = 4, 5, 8, with budgets; this produces the cost table.

## 9. Mainnet section (written, not built)

**Resubmission after mismatch (option B).** On a false "books match" bit, open a resubmission window with a deadline. To avoid revealing which desks disagreed, *every* member resubmits both full rows (unchanged entries re-encrypted); a selective resubmission would mark the mismatched pair. Cap retries at K; after K failures the round fails. A desk that mismatches on purpose reveals itself only to its own counterparty, via that pair's private bit; network-wide griefing is bounded by K and by members declining future rounds with that desk.

Also list: audit scope (ACL set, every `sub`, phase machine), dependence on a production ERC-7984 stablecoin, operator trust (proposes membership and timing; sees nothing), what breaks at scale (`reconcileRow` is O(n) per transaction and O(n²) per round, which caps the member count).

## 10. Day-1 verification list (also for office hours, 22 Dec)

1. Gas and HCU per FHE op on chain 97 (probe) → sets `MAX_MEMBERS`.
2. ~~Public-decryption proof API~~ — resolved: `FHE.checkSignatures(bytes32[] handles, bytes abiEncodedCleartexts, bytes proof)` on an invalid proof the call reverts inside the KMS verifier first (`KMSZeroSignature()` for an empty proof, `KMSInvalidSigner(address)` for a wrong signer/cleartext), with `InvalidKMSSignatures()` as the FHE-library fallback.
3. ~~ERC-7984 ACL~~ — resolved from OZ 0.5.3 source: `confidentialTransferFrom(from,to,euint64)` requires `isAllowed(amount, msg.sender)` and `isOperator(from, msg.sender)`. The token operates on the handle, so Nettle must `allowTransient` it to the token. The returned `transferred` is permanently allowed to `from` and `to` (so Nettle as `to` can use it), and is `select(success, amount, 0)`: confirmed silent-zero.
4. ~~Foundry FHE mock~~ — resolved: `@fhevm/forge` (§8).
5. New: OZ ERC-7984 needs solc ^0.8.27; check that `@fhevm/forge` compiles under 0.8.28.

## 11. Left to the builder

File layout, frontend component structure, exact event shapes, whether `payIn`/`payOut` take a batch of members per transaction (size from probe), error strings, the UI copy that explains netting in one sentence.

## 12. Live demo (user's decision)

**Chosen: pre-run rounds + desk switcher + judge-wallet verification.** Rejected: visitors running a fresh round with burner desks. Its cost grows with judge interest (~40 transactions per round, a funded hot wallet that can drain exactly when judges arrive), and it opens with a wait through funding transactions. The video carries the full submission flow, which the track requires anyway. Revisit only if the Day-1 probe is cheap *and* the build is ahead at day 10.

What the site does:
- **Hero:** gross vs net for the demo round(s), from the publicly decrypted totals.
- **On-chain trail:** every transaction of each pre-run round listed with its BscScan link, grouped by phase.
- **Desk switcher:** throwaway testnet keys for the demo desks ship with the site, clearly labelled. As desk A, decrypt A's net (works); as desk B, try A's net (refused).
- **Verify with your own wallet:** the judge connects a wallet and, at zero gas, (1) reads the public "books reconcile" bit and the public totals, (2) tries to decrypt any desk's net and is refused. This proves the access rules with a key only the judge controls.
- **UI copy states the thesis plainly:** the shipped keys are not secret, and it is not their secrecy that protects the nets; the on-chain access list is.

Rules for the build:
- Every "refused" must be a **real decryption attempt** whose refusal comes from the relayer/KMS, displayed as returned. No frontend check that short-circuits it, or the demo is staged.
- User decryption is an EIP-712 signature checked by the relayer, not a transaction, so neither the judge nor the demo keys need tBNB.

## 13. Dev-loop note (user)

The 0.3 tBNB/day faucet limit constrains development, not just the demo: ~40 transactions per test round. Line up a second testnet faucet for chain 97 before day 2.
