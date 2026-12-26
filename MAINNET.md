# What Nettle needs for mainnet

Nettle is a hackathon build on BSC testnet (chain 97). This document lists what would have to change or be verified before it handled real value. Nothing here is built unless stated.

## 1. Resubmission after a mismatch (not built)

Today a false "books match" bit ends the round in `Failed`. No net is computed on unreconciled books. Desks decrypt their own pair-match bits to see which of their pairs disagreed, and the operator proposes a fresh round.

For mainnet, a round should be able to recover. On a false bit, open a resubmission window with a deadline. To avoid revealing which desks disagreed, every member must resubmit both full rows (unchanged entries re-encrypted), because a selective resubmission would mark the mismatched pair. Cap retries at K; after K failures the round fails for good. A desk that mismatches on purpose reveals itself only to its own counterparty, through that pair's private bit. Network-wide griefing is bounded by K and by members declining future rounds with that desk.

## 2. Audit scope

A professional audit should cover at least:

- **The ACL set.** The test `test/NettleAcl.t.sol::test_aclAllowSetIsExact` pins the exact (handle, member) pairs and public-decryption set for a 5-desk round. An auditor should extend this to every round size and every failure path (Failed, Refunding, Unwound), and to transient grants, which emit no event.
- **Every `FHE.sub`.** `FHE.sub` wraps silently on `euint64`. The two-accumulator design computes `owes - owed` and `owed - owes` and keeps one with `FHE.select`; the discarded one is a wrapped value that must never be exposed (see `LEAKAGE.md`, wrapped-intermediate trap).
- **The phase machine.** Every phase gate, every once-only action, deadline and `expire` behaviour, and non-member rejection.
- **External token calls.** `confidentialTransferFrom` into and out of the pool, the `allowTransient` handoff to the token, the silent-zero behaviour of ERC-7984 on insufficient balance (which is why settlement collects first, reveals one "everyone paid" bit, then pays out or refunds), and operator approvals with expiry.
- **Reentrancy.** Nettle sets each once-only flag (`paidIn`, `paidOut`, refunds) before the token call, so a re-entrant call reverts `AlreadyDone`; it has no `nonReentrant` guard, which Zama's Solidity guidance recommends around token calls. Add one, or show the token cannot call back.
- **Decryption-proof verification.** `FHE.checkSignatures` on the two public reveals.

## 3. Dependence on a production ERC-7984 stablecoin

Settlement runs through a confidential token. The demo uses `TestUSD`, our own test token with a public mint. Mainnet needs a production ERC-7984 stablecoin whose issuer, wrapper and compliance model the desks accept. Nettle depends on its behaviour: that a failed transfer moves zero rather than reverting, that the returned transferred amount is what the contract uses, and that operator approval works as in the OpenZeppelin implementation we tested. A different token needs these re-verified. The test token's public mint amounts (`LEAKAGE.md` R7) would not exist with a production token.

**Re-verified against a token we do not control (2026-12-26).** A second Nettle ([`0x68abF595C7a54EaE395996d39A423be8903A3e01`](https://testnet.bscscan.com/address/0x68abF595C7a54EaE395996d39A423be8903A3e01)) settles in cUSDCMock, the hackathon's registry-listed ERC-7984 wrapper of USDCMock. Unchanged contract code; the same round settled, and each desk's decrypted cUSDCMock balance equals 1,000,000 plus its net (`scripts/verify-cusdcmock.ts`). A wrapper keeps one public step: wrapping and unwrapping amounts are visible. The demo wraps the same amount for every desk, so it says nothing; a real desk should wrap a round amount unrelated to its position, well before the round.

## 4. Operator trust

The operator proposes the member list and the timing. It sees nothing beyond the public view (an assumption supported by the exact ACL set, not a standalone test). It can pad a round with its own addresses, which is defended by consent: submission opens only when every member has called `accept`, and a desk declines a list it does not trust. The operator can also decline to open rounds. Nothing in the contract lets the operator move funds or decrypt anything.

## 5. What breaks at scale

`reconcileRow` does O(n) work per transaction, so reconciliation is O(n^2) per round. `submitRow` is also O(n) per transaction. Measured on the local test stack, worst case with `publishTotals = true` (see `docs/costs.md` for method and caveats):

| function | n=5 | n=8 | n=8 as share of the 16,777,216 BSC transaction gas cap |
|---|---|---|---|
| `submitRow` | about 1.01M | about 1.50M | 9.0% |
| `reconcileRow` | about 0.81M | about 1.29M | 7.7% |
| `computeNet` | about 0.51M | about 0.51M | 3.0% |
| `payIn` | about 0.61M | about 0.61M | 3.7% |
| `payOut` | about 0.46M | about 0.46M | 2.8% |

These are local cleartext-host numbers and are not representative of chain 97 gas. The chain-97 measurement is pending because the contracts are not yet deployed to testnet; this table will be replaced by it. The `submitRow` figure also omits input-proof verification and its calldata.

`MAX_MEMBERS` is 8. The limit that binds first is the 5,000,000 HCU sequential depth of `submitRow` (a chain of one clamp and n-1 additions), then the transaction gas cap; at n = 8 `submitRow` uses about 26% of the depth limit by the probe model. Larger rounds would need either splitting each row across several transactions or a tree of smaller rounds, either of which has to be reviewed against the leakage analysis, because it changes what is observable. A small cap also bounds the cover set: each desk hides among at most 8.

## 6. Availability assumptions

Nettle relies on infrastructure it does not control:

- **KMS and relayer.** The two public reveals (books match, everyone paid) and every desk's own decryption depend on the Zama KMS and relayer being available, honest and live. If they stall, a round stalls until its deadline and then unwinds with exact refunds. We do not trust them with confidentiality beyond Zama's own model.
- **Key custody.** A desk's decrypt rights are tied to its address. Losing the key loses access to that desk's own net.
- **Deadlines.** Phase deadlines stop one absent desk from freezing funds, at the cost of the signal described in `LEAKAGE.md` R3.
- **Chain.** Nettle assumes BSC's per-transaction gas cap and the FHE host's HCU limits stay at the values measured.
