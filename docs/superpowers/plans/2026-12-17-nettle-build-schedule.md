# Nettle Build Schedule

Deadline: **15 Jan 2027, 23:59 UTC.** Target submission: **12 Jan**, leaving 13–15 Jan as buffer.

Plans: [1 Contracts](2026-12-17-nettle-contracts.md) · [2 Site](2026-12-17-nettle-site.md) · [3 Submission](2026-12-17-nettle-submission.md) · Spec: [design](../specs/2026-12-17-nettle-design.md)

## Before the build (17–28 Dec)

- [ ] Register on HackQuest, select the Zama track; read this hackathon's own terms (original-work rule).
- [ ] Create 7 fresh keys: deployer, desks A–E, spare. Never reuse the desk keys — they ship publicly in the site.
- [ ] Fund them: BNB faucet (0.3 tBNB/day) + a second chain-97 faucet. Start now; the faucet limit is per day.
- [ ] **22 Dec 10:00 UTC office hours** — ask: real gas per FHE op on chain 97; HCU depth for chained `add`/`and` in one tx; whether user-decrypt permits sign cleanly in MetaMask on chain 97; any relayer rate limits we'd hit during judging.
- [ ] Optional head start (no funds needed): Plan 1 Tasks 1, 3 and the local half of Task 2.

## Build

| Day | Date | Work | End-of-day proof |
|---|---|---|---|
| 1 | 29 Dec | P1 T1 scaffold · P1 T2 probe + relayer round-trip | `docs/costs.md` has chain-97 numbers; `roundtrip ok: 42` |
| 2 | 30 Dec | P1 T3 token · P1 T4 rounds/consent/expiry | tests green |
| 3 | 31 Dec | P1 T5 full-row submission | tests green |
| 4 | 1 Jan | P1 T6 reconciliation + reveal | tests green |
| 5 | 2 Jan | P1 T7 nets + totals | headline matrix test gives 4.2M / 180k |
| 6 | 3 Jan | P1 T8 pool settlement | conservation + unwind tests green |
| 7 | 4 Jan | P1 T9 properties, ACL audit, cost budgets | cost table written |
| 8 | 5 Jan | P1 T10 deploy, verify, seed rounds | round 0 Settled, round 1 Failed on BscScan |
| 9 | 6 Jan | P2 T1 scaffold · P2 T2 FheClient | real denied-decrypt fixture captured |
| 10 | 7 Jan | P2 T3 hero · P2 T4 round explorer | **checkpoint** (below) |
| 11 | 8 Jan | P2 T5 desk switcher · P2 T6 verify panel | tests green |
| 12 | 9 Jan | P2 T7 Vercel + live check · P3 T1 LEAKAGE.md | live URL passes LIVE_CHECK |
| 13 | 10 Jan | P3 T2 PRIOR_ART · T3 MAINNET · T4 README | consistency grep clean |
| 14 | 11 Jan | P3 T5 record video, post thread | both URLs live |
| 15 | 12 Jan | P3 T6 submission check + **submit** | SUBMITTED.md |
| — | 13–15 Jan | Buffer | — |

## Checkpoint and cut order

**Day 10 checkpoint:** if Plan 1 is not fully done by end of day 8 or Plan 2 is not at Task 4 by end of day 10, cut in this order — never the tests, LEAKAGE.md, or the four required links:

1. Pair-match display for the failed round (P2 T5) — keep the failed round on the trail only.
2. The failed demo round itself (P1 T10 round 1).
3. Mobile layout polish.
4. Verify panel's network-switch nicety (keep the refusal itself).

**Slip rule:** any single task more than half a day over → stop, re-plan the remaining days in this file before continuing.
