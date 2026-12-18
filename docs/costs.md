# Nettle cost probe (Task 2)

Numbers come from `forge test --match-contract OpProbe -vv` (fhevm-forge local stack, chain 31337, solc 0.8.28,
`isolate = true` so every top-level call is its own transaction) against `src/probe/OpProbe.sol`.
The local stack deploys the real host contracts (ACL, executor, HCULimit) with limits equal to chain 97:
20,000,000 HCU per transaction and 5,000,000 HCU sequential depth. BSC's separate gas cap is 16,777,216 per transaction.

## Local (fhevm-forge)

### Gas (gasleft delta around one top-level call = one transaction)

| call | k=1 | k=10 | k=20 | k=40 |
|---|---|---|---|---|
| `chainMin(k)` (k sequential enc-enc `min`) | 145,985 | 304,250 | 504,111 | exceeds HCU depth, reverts |
| `fanAdd(k)` (k independent scalar `add`, each stored + `allowThis`) | 135,359 | 717,234 | not run | 2,431,288 |

- Chained gas per op (slope k=1..20): about **18,800 gas/op** (the op itself; result stored once at the end).
- Independent gas per op (slope k=1..40): about **58,900 gas/op**. This includes one SSTORE and one persistent
  `allowThis` ACL write per result, so it is an upper bound for a plain op and a fair model for `submitRow`, which stores every
  cell. Fixed overhead per transaction is roughly 120,000 to 125,000 gas.
- Deviation from the brief: the brief asks for the chain slope at k=40, but `chainMin(40)` exceeds the HCU depth limit
  (see below), so the chain probe tops out at k=20.

### HCU (host meter, `resetHCU()` then one call then `lastHCU()`)

| op (euint64 unless noted) | HCU | evidence |
|---|---|---|
| enc-enc `min` | 219,000 | `chainMin(1)` total = depth = 219,000 |
| enc-enc `add` | 162,000 | `chainAdd(10)` = 1,620,000 |
| scalar `add` | 133,000 | `fanAdd(10)` total 1,330,000, depth 133,000 (independent, depth stays 1 op) |
| `and` on ebool (chained) | about 37,000 | `chainAnd(10)` total 370,032 incl. one `asEbool` + one `eq` setup |

- **HCU chained ceiling: largest `chainMin(k)` that does not revert = 22** (binary search over [1, 2000], each attempt its own
  transaction). Consistent with 5,000,000 / 219,000 = 22.8. The binding limit for a chain is the 5M depth, not gas
  (k=22 costs about 0.6M gas).
- Chained `add` ceiling by the same arithmetic: floor(5,000,000 / 162,000) = 30 sequential adds.

### Sizing rule and result (MAX_MEMBERS)

Rule: largest n <= 8 such that
`submitRow` (4(n-1) ops, (n-1) chained adds) and `reconcileRow` (2(n-1) ops, (n-1) chained ands) each stay under 70% of the
gas cap (11,744,051) and of the HCU depth limit (3,500,000). Total-HCU (14,000,000 at 70% of 20M) is checked too.

Estimated at n = 8, using local numbers (**these are local-stack numbers; the chain-97 run below replaces them**):

| function | ops | gas (58.9k/op + 125k) | % of gas cap | chained depth HCU | % of 5M depth | total HCU | % of 20M |
|---|---|---|---|---|---|---|---|
| `submitRow` | 28, 7 chained adds | about 1.77M | 10.5% | 7 x 162k = 1.13M | 22.7% | 28 x 162k = 4.54M | 22.7% |
| `reconcileRow` | 14, 7 chained ands | about 0.95M | 5.7% | 7 x 37k = 0.26M | 5.2% | 14 x 162k = 2.27M (worst case, all enc-enc add-class) | 11.3% |

Largest n each limit would allow (formula, local numbers): gas about 50, depth about 22 (21 chained adds under 3.5M),
total HCU about 22. All bind far above 8.

**Result: n = 8 passes every limit, so `MAX_MEMBERS` stays 8** (based on local numbers only; to be re-checked against the
chain-97 numbers below, and again in Task 9 with the real functions, whose op mix will differ from the probe).

## Chain 97

**Pending funded run.** No funded key exists yet. Everything is written and compiles (`forge build`, `npx tsc --noEmit`) but
nothing has been broadcast. To run (needs a funded `DEPLOYER_PK`; the faucet gives 0.3 tBNB per 24h, so line up a second
faucet first):

```bash
export DEPLOYER_PK=0x...            # funded on chain 97
export BSC_TESTNET_RPC=https://data-seed-prebsc-1-s1.bnbchain.org:8545

# 1. Deploy OpProbe and call chainMin(10), chainMin(40), fanAdd(10), fanAdd(40)
forge script script/Probe.s.sol --rpc-url $BSC_TESTNET_RPC --broadcast

# 2. gasUsed per transaction is in broadcast/Probe.s.sol/97/run-latest.json (receipts[].gasUsed, status)
#    chainMin(40) is expected to revert (status 0x0) if chain-97 HCU depth matches local (ceiling k=22).

# 3. Relayer round-trip (encrypt 42, store, user-decrypt); PROBE_ADDRESS is the OpProbe printed by step 1
export PROBE_ADDRESS=0x...
npx tsx scripts/roundtrip.ts        # expected last line: roundtrip ok: 42
```

Table to fill in:

| call | gasUsed | status |
|---|---|---|
| deploy `OpProbe` | pending | pending |
| `chainMin(10)` | pending | pending |
| `chainMin(40)` | pending | pending |
| `fanAdd(10)` | pending | pending |
| `fanAdd(40)` | pending | pending |

Then recompute chained gas/op and independent gas/op, and re-run the sizing rule above with the chain-97 values.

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
