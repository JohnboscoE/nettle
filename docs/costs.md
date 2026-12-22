# Nettle cost probe (Task 2)

Numbers come from `forge test --match-contract OpProbe -vv` (fhevm-forge local stack, chain 31337, solc 0.8.28,
`isolate = true` so every top-level call is its own transaction) against `src/probe/OpProbe.sol`.
The local stack (`@fhevm/forge`) deploys cleartext host variants of the host contracts (see `node_modules/@fhevm/forge/src/_host/ForgeFhevmDeploy.sol`),
so local gas includes mock bookkeeping and is not representative of chain 97. HCU accounting is expected to be representative,
with limits equal to chain 97: 20,000,000 HCU per transaction and 5,000,000 HCU sequential depth. BSC's separate gas cap is 16,777,216 per transaction.

## Local (fhevm-forge)

### Gas (gasleft delta around one top-level call = one transaction, each k on a FRESH `OpProbe` deployment)

Fresh deployments matter: handles are deterministic and storage/ACL entries persist, so reusing one probe makes a later
`fanAdd(40)` rewrite the slots of an earlier `fanAdd(10)` (non-zero to non-zero, ACL entries already persisted) and reads
about 40% low. An earlier version of this probe did that (58.9k/op); this is the corrected measurement.

| call | k=1 | k=10 | k=20 | k=40 |
|---|---|---|---|---|
| `chainMin(k)` (k sequential enc-enc `min`) | 141,454 | 321,328 | 521,189 | exceeds HCU depth, reverts |
| `fanAdd(k)` (k independent scalar `add`, each stored + `allowThis`) | 135,226 | 756,901 | not run | 2,829,155 |

- Chained gas per op (slope k=1..20): about **20,000 gas/op** (result stored once at the end).
- Independent gas per op (slope k=1..40, fresh cells): about **69,100 gas/op**, including one fresh SSTORE and one persistent
  `allowThis` ACL write per result. `submitRow` writes only fresh cells, so this is the right per-op model for it.
  Fixed per-transaction overhead is about 66,000 gas (fan) to 121,000 gas (chain, which stores a result).
- Deviation from the brief: `chainMin(40)` exceeds the HCU depth limit (below), so the chain slope uses k=1..20.

### HCU (host meter: `resetHCU()`, one call, `lastHCU()`)

| op (euint64 unless noted) | HCU | evidence |
|---|---|---|
| enc-enc `min` | 219,000 | `chainMin(1)` total = depth = 219,000; k=10 gives 2,190,000 |
| enc-enc `add` | 162,000 | `chainAdd(1)` = 162,000; k=10 gives 1,620,000 |
| scalar `add` | 133,000 | `fanAdd(10)` total 1,330,000, depth 133,000 |
| scalar `min` (clamp, first op of `submitRow`'s chain) | 150,000 | `opMinScalar()` |
| enc-enc `eq` (first op of `reconcileRow`'s chain) | 120,000 | `opEq()` |
| `and` on ebool, net of `eq` | 25,000 | `chainAnd(1)` = 25,000, `chainAnd(10)` = 250,000 (the `eq` is done in the constructor, not counted) |

An earlier version of this table reported "about 37k per `and`"; that figure wrongly included an unmeasured `eq`.

- **HCU chained ceiling: largest `chainMin(k)` that does not revert = 22** (binary search over [1, 2000], each attempt its own
  transaction), consistent with 5,000,000 / 219,000 = 22.8. A chain is bound by the 5M depth, not gas.
- Chained `add` ceiling by the same arithmetic: floor(5,000,000 / 162,000) = 30.

### Sizing rule and result (MAX_MEMBERS)

Rule: largest n <= 8 such that `submitRow` and `reconcileRow` each stay under 70% of the gas cap (11,744,051), of the HCU depth
limit (3,500,000) and of the total HCU limit (14,000,000). Real chain depths (spec 5.2/5.3), per ruling R10:

- `submitRow`: 4(n-1) ops; depth = scalar min-clamp (150k) + (n-1) x enc-enc add (162k).
- `reconcileRow`: 2(n-1) ops; depth = `eq` (120k) + (n-1) x `and` (25k). Total HCU taken as (n-1) x (120k + 25k).
- Gas = 69.1k x ops + 70k fixed (local numbers).

| n | submitRow ops | gas | % cap | depth HCU | % of 5M | total HCU (ops x 162k) | % of 20M |
|---|---|---|---|---|---|---|---|
| 4 | 12 | 0.90M | 5.4% | 150k + 3x162k = 636k | 12.7% | 1.94M | 9.7% |
| 5 | 16 | 1.18M | 7.0% | 150k + 4x162k = 798k | 16.0% | 2.59M | 13.0% |
| 8 | 28 | 2.00M | 11.9% | 150k + 7x162k = 1,284k | 25.7% | 4.54M | 22.7% |

| n | reconcileRow ops | gas | % cap | depth HCU | % of 5M | total HCU | % of 20M |
|---|---|---|---|---|---|---|---|
| 4 | 6 | 0.48M | 2.9% | 120k + 3x25k = 195k | 3.9% | 0.44M | 2.2% |
| 5 | 8 | 0.62M | 3.7% | 120k + 4x25k = 220k | 4.4% | 0.58M | 2.9% |
| 8 | 14 | 1.04M | 6.2% | 120k + 7x25k = 295k | 5.9% | 1.02M | 5.1% |

Largest n each limit alone would allow (local numbers): gas about 43, submitRow depth 21 (20 chained adds), total HCU about 22.
The depth of `submitRow` binds first.

**Result: n = 8 passes every limit, so `MAX_MEMBERS` stays 8.** These are local-stack numbers; the chain-97 run below replaces
them, and Task 9 re-checks with the real functions (their op mix will differ from the probe).

## Real functions (Task 9)

Measured by `forge test --match-contract NettleCost -vv` (`test/NettleCost.t.sol`): `vm.lastCallGas().gasTotalUsed` of one
top-level call (its own transaction under `isolate = true`), local fhevm-forge stack, `publishTotals = true` (worst case),
MAX over all members of the round. A gasleft() delta agrees within 0.1%. Local-stack numbers; the chain-97 numbers are
in "Nettle on chain 97" below. Gas cap per transaction is 16,777,216; 70% is 11,744,051.

| function | n=4 | n=5 | n=8 | n=8 % of cap | budget (1.2 x n=5, scaled by n for O(n)) |
|---|---|---|---|---|---|
| `submitRow` | 848,616 | 1,008,839 | 1,501,605 | 9.0% | 1,210,607 x n/5 (n=8: 1,936,971) |
| `reconcileRow` | 652,369 | 811,351 | 1,288,262 | 7.7% | 973,622 x n/5 (n=8: 1,557,795) |
| `computeNet` | 510,548 | 510,560 | 510,560 | 3.0% | 612,672 (flat) |
| `payIn` | 612,621 | 612,621 | 612,621 | 3.7% | 735,146 (flat) |
| `payOut` | 462,743 | 462,755 | 462,755 | 2.8% | 555,306 (flat) |
| `finalizeReconciliation` | 26,072 | 26,060 | 26,060 | 0.2% | none (informational) |
| `finalizePayIn` | 26,060 | 26,072 | 26,060 | 0.2% | none (informational) |

- `submitRow` and `reconcileRow` are O(n) (about 160k gas per extra member for each); `computeNet`, `payIn` and `payOut`
  do not depend on n. The most expensive call at n=8 is `submitRow` at 1.5M gas, far under the 70% bound, so `MAX_MEMBERS` stays 8.
- The `finalize*` figures are the contract call only, and the ~26k is a cleartext-host lower bound: the local stack verifies KMS
  signatures with its cleartext host, so signature verification on chain 97 (recovery per KMS signer) costs more: about 380k (measured below).
- The `submitRow` gas model omits `fromExternal` input-proof verification and the proof calldata, which add to real cost.
- Against the probe model above (69.1k gas per independent op): `submitRow` at n=5 is 1.01M vs 1.18M predicted, and
  `reconcileRow` 0.81M vs 0.62M predicted (the real function also does ACL grants per pair).

## Chain 97

**Pending funded run.** No funded key exists yet. Everything is written and compiles (`forge build`, `npx tsc --noEmit`) but
nothing has been broadcast. Needs a funded `DEPLOYER_PK` (faucet gives 0.3 tBNB per 24h; line up a second faucet first):

```bash
export DEPLOYER_PK=0x...            # funded on chain 97
export BSC_TESTNET_RPC=https://data-seed-prebsc-1-s1.bnbchain.org:8545

# 1. Deploy OpProbe (plus a second fresh one for fanAdd(40)) and make only calls expected to succeed:
#    chainMin(10), chainMin(20), fanAdd(10), fanAdd(40), opEq, opMinScalar
forge script script/Probe.s.sol:ProbeScript --rpc-url $BSC_TESTNET_RPC --broadcast
#    gasUsed per transaction: broadcast/Probe.s.sol/97/run-latest.json (receipts[].gasUsed)

# 2. Relayer round-trip (encrypt 42, store, user-decrypt); PROBE_ADDRESS = the first OpProbe printed by step 1
export PROBE_ADDRESS=0x...
npx tsx scripts/roundtrip.ts        # expected last line: roundtrip ok: 42

# 3. OPTIONAL over-limit demonstration (chainMin(40) is expected to revert on the HCU depth limit).
#    A normal --broadcast would abort in its pre-flight simulation, so skip simulation and set an explicit gas limit.
#    Expected (unobserved): a mined tx with status 0; if the node rejects it at estimation, nothing is mined.
forge script script/Probe.s.sol:ProbeOverLimit --rpc-url $BSC_TESTNET_RPC --broadcast --skip-simulation --gas-limit 12000000
```

### Results (run 2026-12-21, deployer `0x72956682DE99c6CFcfd3F6911A89730b467A810a`, 0.1 gwei)

OpProbe `0xbdfd87eD1d71b4A45eFfE2a8212A655Fc7dE3642`, fresh probe for `fanAdd(40)` `0x7a15dB379df363B096f47338421E3DFf31E04D19`.
Receipts: `broadcast/Probe.s.sol/97/run-latest.json`.

| call | gasUsed | status | tx |
|---|---|---|---|
| deploy `OpProbe` | 1,035,649 | success | `0x60cbae4add2a132d520da4ed0f7defd2dbacba60560b142f250221fd82c4c7de` |
| `chainMin(10)` | 294,888 | success | `0x67b276c1d233b64a4d79fd4ca8e9b81640ce3e40e550a7fc97fbae30da9745fb` |
| `chainMin(20)` | 454,809 | success | `0x4bde65b8580579fbcf5bcc6f49fdb5164dd238e542583aa851786d16e23bcd0a` |
| `fanAdd(10)` | 727,202 | success | `0xb59ecb324bd5db93b7361a05680e88fe94ba4a0f59acbf81ac946c1769efc085` |
| `fanAdd(40)` (fresh probe) | 2,718,996 | success | `0xc12db2ac17bb3778e4f6dae1e643c1bc63b766e4f124a2f065182da9a6b20df6` |
| `opEq()` | 113,535 | success | `0xca6bb6f81c726ef4df2da7f48707599db52576b1d5eb1e54de84e41627f07473` |
| `opMinScalar()` | 112,081 | success | `0x510be6f99e36df1130d30bb22bf9823817dfabbe76b0b9355c9cdda06879bb4b` |
| `chainMin(40)` (over-limit demo) | not broadcast | reverts `HCUTransactionDepthLimitExceeded()` (`0xfc344870`) when forge simulates it against chain-97 state | none |

- Chained: (454,809 − 294,888) / 10 = **16.0k gas per op** on chain 97 (local model 20.0k).
- Independent: (2,718,996 − 727,202) / 30 = **66.4k gas per op** on chain 97 (local model 69.1k).
- The depth limit is the same on chain 97 as locally: a 40-deep chain is refused by the HCU meter, not by gas.
- Probe cost: 0.00068 tBNB in total.
- Relayer round-trip (`scripts/roundtrip.ts`): encrypt 42, store it, user-decrypt → 42. It passed.

### Nettle on chain 97 (deploy and seeded rounds, 2026-12-21)

TestUSD `0xe8b31a4CfEFF20Ec50CA7F0452D3b303dD640012` and Nettle `0xf81Dd583820Ba69Ec8E5cef4C326b6dA7aD9D6A2`.
`npx tsx scripts/seed-rounds.ts` recorded every transaction (phase, action, sender, hash, block, gasUsed) in
`deployments/97.json`. Rounds use n = 5 with `publishTotals = true`. The table gives the max gasUsed over all calls,
next to the local n=5 figure.

| function | chain 97 (max) | calls | local n=5 | % of 16.78M cap |
|---|---|---|---|---|
| `submitRow` | 921,009 | 20 | 1,008,839 | 5.5% |
| `reconcileRow` | 782,210 | 10 | 811,351 | 4.7% |
| `computeNet` | 487,980 | 5 | 510,560 | 2.9% |
| `payIn` | 583,492 | 5 | 612,621 | 3.5% |
| `payOut` | 451,688 | 5 | 462,755 | 2.7% |
| `finalizeReconciliation` | 379,795 | 2 | 26,060 | 2.3% |
| `finalizePayIn` | 379,817 | 1 | 26,072 | 2.3% |
| `createRound` | 479,663 | 2 | n/a | 2.9% |
| `accept` | 74,328 | 10 | n/a | 0.4% |
| TestUSD `mint` | 353,096 | 5 | n/a | 2.1% |
| TestUSD `setOperator` | 46,174 | 5 | n/a | 0.3% |

- The FHE-heavy functions cost 3–9% less on chain 97 than on the local stack.
- `finalize*` costs about 380k gas, against the 26k local lower bound. The difference is real KMS signature verification
  (`FHE.checkSignatures`), as predicted above.
- Scaled by the chain-97/local ratio for `submitRow` (0.913), the n=8 worst case is about 1.37M gas, or 8.2% of the cap.
  **`MAX_MEMBERS` stays 8.**

| what | txs | gas | tBNB at 0.1 gwei |
|---|---|---|---|
| deploy TestUSD + Nettle | 2 | 4,492,753 | 0.00045 |
| setup (5 × mint, 5 × setOperator) | 10 | 1,967,001 | 0.00020 |
| round 0, settled (blocks 149833772–149834920) | 38 | 21,027,088 | 0.00210 |
| round 1, failed at reconciliation (blocks 149834926–149835990) | 22 | 13,433,229 | 0.00134 |

A full five-desk settlement costs about **0.0021 tBNB**: 38 transactions, about 21M gas in total.

Notes:
- Some reads from `https://bsc-testnet-rpc.publicnode.com` returned `eth_gasPrice = 0`. A transaction priced from that
  (1 wei) sits in the mempool forever. `script/Deploy.s.sol` is therefore run with `--with-gas-price 100000000`, and
  `scripts/seed-rounds.ts` signs every transaction at an explicit 0.1 gwei.
- `scripts/verify-live.ts` re-checks the seeded rounds read-only. It checks the phases, public totals 4,200,000 / 180,000
  tUSD, desk A reading its own net (80,000), and desk B being refused (`docs/decryption-refusal.md`). Run on 2026-12-21: all passed.
- `npx tsx scripts/audit-acl.ts --live --round 0` reads the ACL events on chain 97 for round 0's block range. Each of the
  5 members has 14/14 decryptable handles, 70 pairs in total, with 0 outsiders and 4 public handles. Exit 0, the same
  result as the local recording (`web/src/audit/recorded-31337.json`).

## Does gas reveal direction?

`npx tsx scripts/gas-by-direction.ts` reads round 0's receipts from `deployments/97.json` (offline) and groups the gas of each
per-member step by whether the desk is a net debtor (A, B, D) or a net creditor (C, E). Run 2026-12-22, exit 0:

| Step | A, owes (first) | B, owes | C, is owed | D, owes | E, is owed (last) |
|---|---|---|---|---|---|
| `reconcileRow` | 763,029 | 745,929 | 745,929 | 745,929 | 782,198 |
| `computeNet` | 462,444 | 419,906 | 419,906 | 419,906 | 487,980 |
| `payIn` | 583,492 | 542,535 | 542,535 | 542,535 | 578,804 |
| `payOut` | 451,688 | 434,588 | 434,588 | 434,588 | 441,722 |

Between the first and the last caller, a debtor and a creditor pay the same gas to the unit. The first and the last differ
because of where they fall in the order, which is public: the last call of each step also moves the round to its next phase.
Limits: one round, and only one creditor (C) falls between the first and last callers, so this is a check on one comparison
per step, not a statistical result. `submitRow` is left out: every desk submits both rows whatever its direction, and its
gas varies by tens of units with the bytes of the ciphertext inputs.

## SDK note

`@zama-fhe/relayer-sdk` 0.4.5 is marked deprecated on npm ("use @zama-fhe/sdk instead"). The plan keeps 0.4.5 for
`scripts/lib/fhe.ts`. Findings (inspected the published `@zama-fhe/sdk` 3.9.2 tarball in a throwaway directory; it is not
installed in the project):

- **Chain 97 support in `@zama-fhe/sdk`:** yes. It exports `bscTestnet` (chain id 97, gatewayChainId 10901, relayer
  `https://relayer.testnet.zama.org`, ACL `0x9Adac873Ae2f737AF011f0778305Cff0B220ac36`, KMS
  `0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB`, InputVerifier `0xDd378841F0125656b97818d9d371e1027Df4c424`,
  verifyingContractAddressDecryption `0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478`,
  verifyingContractAddressInputVerification `0x483b9dE06E4E4C7D35CCf5837A1668487406D955`, wrappers registry
  `0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43`), alongside `mainnet`, `sepolia`, `hoodi`, `polygon`, `polygonAmoy`,
  `hardhat`, `anvil`.
- **fhEVM 0.14 compatibility:** not stated anywhere in the package metadata or README. It depends on `@fhevm/sdk` 0.13.9.
  The addresses above match the brief's chain-97 deployment, so the config is consistent, but protocol-version
  compatibility is unverified until a live run. Its API (`createConfig`, `ZamaSDK`, permits) is different from relayer-sdk,
  so switching is a rewrite of `scripts/lib/fhe.ts`, not a drop-in.
- **relayer-sdk 0.4.5 config for chain 97:** the package exports only `SepoliaConfig` (+`V1`/`V2`) and `MainnetConfig`
  (+`V1`/`V2`) and `createInstance`; there is **no BSC preset**. The config type is `FhevmInstanceConfig`
  (`chainId`, `gatewayChainId`, `relayerUrl`, `network`, `aclContractAddress`, `kmsContractAddress`,
  `inputVerifierContractAddress`, `verifyingContractAddressDecryption`, `verifyingContractAddressInputVerification`).
  `scripts/lib/fhe.ts` therefore builds it by hand from the values above (`bscTestnetConfig`). The two
  `verifyingContractAddress*` values are not in NETTLE_BRIEF.md section 4; they come from the `@zama-fhe/sdk` `bscTestnet`
  definition and must be confirmed by the live round-trip.
- Import path: `@zama-fhe/relayer-sdk/node` (exports map: `./web`, `./bundle`, `./node`).
