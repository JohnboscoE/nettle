# Nettle Submission Docs and Assets Plan (Plan 3 of 3)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every written and recorded artifact the judges score or require: leakage analysis, prior art, mainnet path, README, video script, X thread, and a verified submission.

**Architecture:** Markdown in the repo root and `docs/`; every confidentiality claim cites the test that proves it, so the docs cannot drift from the code. Recording and posting are human steps.

**Spec:** `docs/superpowers/specs/2026-12-17-nettle-design.md` §7, §9, §12; `NETTLE_BRIEF.md` §1, §6, §11, §13. **Depends on:** Plans 1 and 2 (test names, addresses, costs, live URL).

## Global Constraints

- Pitch leads with **capital efficiency** and **counterparty-graph secrecy** only. Do not argue from counterparty risk or settlement cost.
- Every row of the leakage table names the test (file::test) that demonstrates it. A claim with no test is rewritten as a stated assumption.
- State residual leaks plainly; nothing in §7 of the spec may be omitted.
- Say explicitly: "Netting without FHE is self-defeating — it would publish the exact graph the product exists to protect."
- Video ≤ 3:00. Four HackQuest links: repo, live site, X post, video.

## Review Focus

1. **A judge reading LEAKAGE.md finds a leak the doc does not list** (timing of submissions, public member list, mint amounts of the test token, deadline expiry signal). Check: Task 1 Step 3 checklist covers each.
2. **A stale number** (gas, member cap, totals) between README, costs.md and the video. Check: Task 4 Step 2 grep.
3. **Dead link at judging time** (site, BscScan verification). Check: Task 6.

---

### Task 1: LEAKAGE.md

**Files:** Create `LEAKAGE.md`.

- [ ] **Step 1:** Per-role table from spec §7 (observer/operator, member, coalition of all-but-two), each "cannot learn" cell citing a test from Plan 1 Task 9 (`test/NettleAcl.t.sol::test_aclAllowSetIsExact`, `test/NettleNet.t.sol::test_net_ownerOnly`, `test/NettleSubmit.t.sol::test_submitRow_eventHasNoCounterparty`, `test/NettleSettle.t.sol::test_settle_uniformTransferPattern`).
- [ ] **Step 2:** "What is published, deliberately": allMatched, allPaid, totals (opt-in), with what each reveals. "Why nets give a member nothing new": own net is a function of own rows. "The wrapped-intermediate trap": the 500/1200 example from `sim/nettle_sim.py` and the test proving it never escapes.
- [ ] **Step 3:** Residuals checklist — each present with mitigation or "accepted for testnet": publishTotals collusion, default bit, deadline-expiry signal, submission timing, public member list, test-token mint amounts, operator chooses membership (mitigated by consent).
- [ ] **Step 4:** Verify every cited test name exists: `forge test --list` and grep each. Commit `docs: leakage analysis`.

### Task 2: PRIOR_ART.md

- [ ] **Step 1:** Brief §13 content (lending: Ghostlend, null402; sealed-bid: Zama Season 7 bounty, Palra/RegisGraptin/0xalexbel; payments: DripPay, PrivacyPad, Cifra, AttestRail, Vesper, Blackout) and "What is new": FHE applied to multilateral clearing, two-sided encrypted reconciliation, direction-hiding pool settlement.
- [ ] **Step 2:** Commit `docs: prior art`.

### Task 3: MAINNET.md

- [ ] **Step 1:** Spec §9 verbatim intent: resubmission (option B) with the every-member-resubmits rule and retry cap K; audit scope (ACL set, each `sub`, phase machine, external token calls); dependence on a production ERC-7984 stablecoin; operator trust; O(n²) reconciliation and the measured member cap from `docs/costs.md`; key/relayer availability assumptions.
- [ ] **Step 2:** Commit `docs: path to mainnet`.

### Task 4: README.md

- [ ] **Step 1:** One-paragraph what/why (exact hero sentence from Plan 2), live site link, how a round works (5 lines), deployed + verified addresses from `deployments/97.json`, quickstart (`npm install --legacy-peer-deps`, `forge test`), cost table link, links to LEAKAGE/PRIOR_ART/MAINNET, the "self-defeating without FHE" line.
- [ ] **Step 2:** Consistency check: grep README, `docs/costs.md`, `LEAKAGE.md`, `submission/*` for MAX_MEMBERS, gas figures, totals; all equal. Commit `docs: README`.

### Task 5: Video script and X thread

**Files:** Create `submission/video-script.md`, `submission/x-thread.md`.

- [ ] **Step 1:** Script, timed: 0:00 hero line + the two reasons; 0:30 explainer (3-cycle); 0:50 full round recorded live from the seed script or desk switcher; 1:50 judge-wallet refusal; 2:20 leakage table + "self-defeating without FHE"; 2:45 mainnet path. Read aloud with a timer ≤ 3:00.
- [ ] **Step 2:** X thread, 5–7 posts, first post = hero line + live link.
- [ ] **Step 3 (human):** record, upload, post. Commit the scripts with the final URLs filled in.

### Task 6: Submission check

- [ ] **Step 1:** Brief §11 checklist + the four HackQuest links, each opened in a fresh browser profile; BscScan shows verified source for both contracts; repo public; live site passes `docs/LIVE_CHECK.md`.
- [ ] **Step 2 (human):** submit on HackQuest (Zama track). Record submission time in `submission/SUBMITTED.md`. Commit.
