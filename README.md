# Nettle — confidential multilateral netting

**BNB Privacy Hackathon · Zama track (Confidential Onchain Finance) · BNB Smart Chain testnet (chain 97)**

Several desks owe each other money. Each submits its obligations **encrypted**. The contract reconciles both sides' books, computes what everyone nets to, and settles only the net positions. No desk, observer, or operator ever learns who owed whom what.

---

## Measured numbers

Local figures are from `forge test --match-contract NettleCost -vv` on the `@fhevm/forge` stack (chain 31337, `isolate = true`, worst case `publishTotals = true`, max over all members). Full method and derivation in [`docs/costs.md`](docs/costs.md).

| | n=4 | n=5 | n=8 | n=8 as % of the 16,777,216 gas cap |
|---|---|---|---|---|
| `submitRow` gas | 848,616 | 1,008,839 | 1,501,605 | 9.0% |
| `reconcileRow` gas | 652,369 | 811,351 | 1,288,262 | 7.7% |
| `computeNet` gas | 510,548 | 510,560 | 510,560 | 3.0% |
| `payIn` gas | 612,621 | 612,621 | 612,621 | 3.7% |
| `payOut` gas | 462,743 | 462,755 | 462,755 | 2.8% |

| Limit | Value | What binds |
|---|---|---|
| HCU per transaction | 20,000,000 | not binding (worst case 22.7% at n=8) |
| HCU sequential depth | 5,000,000 | **binds first** — `submitRow`'s chained adds |
| BSC gas per transaction | 16,777,216 (BEP-652 / EIP-7825) | not binding (worst case 9.0% at n=8) |
| Longest `min` chain that fits | **22 ops** | 5,000,000 ÷ 219,000 HCU |

Per-operation HCU, measured: enc-enc `min` 219,000 · enc-enc `add` 162,000 · scalar `add` 133,000 · scalar `min` 150,000 · enc-enc `eq` 120,000 · `and` on `ebool` 25,000.

`MAX_MEMBERS = 8`, derived from those limits rather than guessed.

**Not yet measured:** chain-97 gas. No funded key exists yet, so nothing has been broadcast. The scripts are written and the table is ready to fill in [`docs/costs.md`](docs/costs.md#chain-97).

---

## Why confidentiality is essential, not decorative

Two reasons survive on a chain where settlement is already instant, final and cheap:

**Capital efficiency.** If A owes B 100, B owes C 100 and C owes A 100, settling gross needs 100 of liquid stablecoin at every desk. Netted, nobody needs any.

**Counterparty-graph secrecy.** A public chain publishes your whole obligation graph: which customer you depend on, your venue relationships, your cash position. This is why clearing is private in traditional finance, and on a public chain it is otherwise impossible.

### Remove a sponsor and it stops

| Sponsor | What happens without it |
|---|---|
| **Zama fhEVM** | The product cannot exist. Publishing the obligation graph is exactly what Nettle exists to prevent, so a non-FHE version is self-defeating rather than merely less private. |
| **ERC-7984 confidential token** (OpenZeppelin) | Nets are computed privately and then leak on the settlement transfer. The privacy claim becomes theatre. |
| **BNB Smart Chain** | Target network; its per-transaction gas cap is what sizes `MAX_MEMBERS`. |

---

## What stays encrypted, and who can decrypt

| Role | Learns | Cannot learn |
|---|---|---|
| Outside observer | Who participated, which phase a round is in, whether it reconciled, whether everyone paid in | Any obligation amount, any net, who owed whom |
| Member | Its own two rows (it submitted them), its own net, the match result for pairs it is party to | Any other desk's bilateral amounts or net |
| Round proposer | Nothing beyond the observer view | Everything else |
| Settlement counterparty | That a transfer occurred | Its amount |

**The proposer holds no authority.** `createRound` records a proposer address and nothing is gated on it: every lifecycle step — `accept`, `submitRow`, `reconcileRow`, `finalizeReconciliation`, `computeNet`, `payIn`, `finalizePayIn`, `payOut`, `expire` — is callable by anyone. Members must `accept` before submission opens, so proposing a round padded with controlled addresses gains nothing: the real desk simply never accepts.

**Residual leak, stated plainly.** Each member's net is derived solely from its own two rows, so computing it reveals nothing new to its owner. But if `publishTotals` is enabled, a coalition controlling all but two members can subtract its own obligations from the published gross and recover the remaining pair's amount exactly. `MIN_MEMBERS = 4` and mandatory acceptance are what bound that; `publishTotals` is opt-in per round for exactly this reason.

---

## Provable vs impossible

| Behaviour | Status |
|---|---|
| A desk under-reports what it owes | **Impossible to hide.** Two-sided reconciliation compares both books under encryption; a mismatch fails the round. |
| A desk learns another's bilateral amounts | **Impossible** for a non-party, by ACL construction. |
| A desk stalls a round by never submitting | **Possible.** Bounded by the phase deadline — anyone may `expire` the round after it passes. |
| A desk griefs by submitting a deliberate mismatch | **Possible, and only provable to its counterparty** — the public result is the aggregate bit alone, so observers learn that a round failed, not who caused it. |

---

## Maturity

| Part | Status |
|---|---|
| Netting arithmetic, two-accumulator design | **Real** — implemented, covered by the test suite |
| Two-sided reconciliation with KMS-proven reveal | **Real** — `FHE.checkSignatures` gates the phase transition |
| Settlement via ERC-7984 (`payIn` / `payOut` / refund-unwind) | **Real in code, never broadcast** — no funded key yet |
| Local cost measurements | **Recorded** — `@fhevm/forge` stack, numbers above |
| Chain-97 cost measurements | **Not run** — blocked on a funded deployer key |
| Live demo site | **Not built** |
| Parity vector tying `sim/nettle_sim.py` to the contract | **Not built** |

---

## What exists, and what Nettle adds

| Existing work | What it does | What Nettle does differently |
|---|---|---|
| Ghostlend (Zama Season 3) | Confidential lending and leverage; encrypts borrower positions | Nettle is not a lending protocol; it nets mutual obligations between peers |
| null402 (PL Genesis) | Agentic confidential lending; reveals one solvency bit | Shares the one-bit-reveal idea, applied to book reconciliation rather than solvency |
| Zama Bounty S7 sealed-bid auction, and six sealed-bid entries in this hackathon | Encrypted bids, one clearing price | Nettle has no auction and no price discovery; obligations already exist |
| `zaku` (this hackathon, Zama track) | Bilateral dark pool for naira/USDT | Bilateral matching, not multilateral netting |
| DripPay, PrivacyPad, Cifra, Vesper | Payroll, launchpad, invoice factoring, wrappers | Different primitives; none touches the clearing layer |

Multilateral netting is absent from both the prior Zama winner set and this hackathon's field.

---

## Claims you can check

| Claim | How to check |
|---|---|
| Netting arithmetic is correct under uint64 wrap | `python3 sim/nettle_sim.py` — 20,000 randomised trials, 4–8 parties, zero invariant violations |
| No pre-select intermediate is ever exposed | `grep -n 'FHE.allow\|makePubliclyDecryptable' src/Nettle.sol` — the `debit`/`credit` locals in `computeNet` appear in no grant |
| Per-pair match is readable only by the two parties | `src/Nettle.sol` `reconcileRow` — `FHE.allow(m, debtor)` and `FHE.allow(m, creditor)`, nothing else |
| Nets are readable only by their owner | `src/Nettle.sol` `computeNet` — `FHE.allow(nd, p)` / `FHE.allow(nc, p)` |
| Aggregate reveal is KMS-proven, not asserted | `src/Nettle.sol` `finalizeReconciliation` — `FHE.checkSignatures` before the phase moves |
| Cost figures are derived, not guessed | [`docs/costs.md`](docs/costs.md) states the method, the fresh-deployment correction, and two figures it corrected in public |

---

## Tests

80 test functions across 12 files: round lifecycle (19), reconciliation (12), submission (10), settlement (10), netting (9), properties (4), ACL scoping (2), cost (3), probe (4), plus smoke, isolation and token tests.

Last run: _to be filled by the next full `forge test` run_ — Foundry is not installed in the environment this README was written from, so no pass/fail count is claimed here.

```bash
npm install            # .npmrc sets legacy-peer-deps
forge test -vv
forge test --match-contract NettleCost -vv    # reproduces the gas table above
python3 sim/nettle_sim.py                     # reproduces the arithmetic check
```

---

## Pinned versions, and why

| Package | Pin | Reason |
|---|---|---|
| `@fhevm/solidity` | `0.14.9` exactly | `latest` resolves to 0.13.4, which has **no chain-97 support** — no `ZamaBscConfig`, no BSC addresses |
| `@openzeppelin/confidential-contracts` | `0.5.3` | Declares a peer dependency on `@fhevm/solidity@0.11.1`. That metadata is stale — it compiles against 0.14.9. `.npmrc` sets `legacy-peer-deps=true`; do **not** downgrade to satisfy the peer range, as 0.11.1 loses `ZamaBscConfig` |
| `@zama-fhe/relayer-sdk` | `0.4.5` | Marked deprecated on npm in favour of `@zama-fhe/sdk`, which ships a `bscTestnet` preset but is a rewrite, not a drop-in. See [`docs/costs.md`](docs/costs.md#sdk-note) |

Chain-97 protocol addresses resolve from `block.chainid` via `ZamaBscConfig`; none are hardcoded.

---

## Design documents

- [`docs/superpowers/specs/2026-12-17-nettle-design.md`](docs/superpowers/specs/2026-12-17-nettle-design.md) — design and trust boundary
- [`docs/costs.md`](docs/costs.md) — cost probe method and results
- [`NETTLE_BRIEF.md`](NETTLE_BRIEF.md) — build brief, field survey, prior art, rules compliance
- `docs/superpowers/plans/` — contracts, site, submission and schedule plans
