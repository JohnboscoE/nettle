# HackQuest submission form answers

Copy-paste answers for the submission form. Where the form's character limit is unknown, there are several lengths; character counts are in brackets. Every figure matches the README.

## Links (all four are required)

| Field | Link |
|---|---|
| Project codebase | https://github.com/JohnboscoE/nettle (**make the repo public before submitting**) |
| App website | https://nettle-orpin.vercel.app |
| X post introducing the product | https://x.com/Johnboscoamaobi/status/2136909532937035778 |
| Video pitch | https://youtu.be/cNwzo2qFvQ0 |

## Project name

Nettle

## Track

BNB Privacy Hackathon · **Zama track: Confidential Onchain Finance**

## One-line description / tagline

- [76] Confidential multilateral netting for trading desks, on BNB Chain with Zama.
- [123] Five desks owed each other $4.2M. Nettle settled it on BNB Chain testnet by moving $180k, and nobody learned who owed whom.
- [202] Nettle settles stablecoin debts between trading desks by netting them under Zama FHE: books stay encrypted, nets are computed on ciphertext, and only each desk can read its own. $4.2M owed, $180k moved.

## What it does

Trading desks that deal with each other end every period owing in both directions. Settling every debt on a public chain publishes each desk's book: whom it owes, how much, and whether it is short of cash, which is exactly what a rival needs to trade against it. Netting first moves far less money, but someone has to see everyone's books to compute it.

Nettle removes that someone. Each desk submits both sides of its books encrypted with Zama's fhEVM. The contract checks under encryption that every pair of desks agrees (if any pair disagrees, the round fails and nothing moves), computes every desk's net on ciphertext, and settles through one pool in a confidential ERC-7984 token: every desk pays in once and is paid out once, with encrypted amounts, so the transfers do not reveal who owed. Each desk can decrypt only its own net; the only public results are whether the books reconciled, whether everyone paid, and (opt-in per round) the gross and net totals, decrypted with Zama KMS signatures.

On BSC testnet, five desks owed each other $4,200,000 and Nettle moved $180,000 (4.3% of gross). A second round, where one desk's entry was off by one unit, failed at reconciliation on chain and moved nothing.

## How we built it

- **Contracts:** Solidity with Foundry, Zama `@fhevm/solidity` 0.14.9 (euint64/ebool arithmetic, ACL grants, `FHE.checkSignatures` for KMS-proven public reveals) and OpenZeppelin confidential contracts (ERC-7984). 83 tests in 14 suites, including fuzz tests that nets balance and settlement conserves funds.
- **Live on BSC testnet (chain 97):** Nettle `0xf81Dd583820Ba69Ec8E5cef4C326b6dA7aD9D6A2` and TestUSD `0xe8b31a4CfEFF20Ec50CA7F0452D3b303dD640012`, source verified on Sourcify (exact match). Two full rounds seeded on chain: one settled, one failed by design.
- **Site:** React, Vite and TypeScript with viem and the Zama relayer SDK. It reads phases from the contract, links every transaction to BscScan, decrypts through the Zama relayer with public demo desk keys, and audits the access list live from chain events (70 grants in round 0, all to the five desks, 0 to outsiders). Judges can check with their own wallet at zero gas.
- **Evidence:** a leakage analysis (`LEAKAGE.md`), a threat model with 11 attacker attempts and their evidence, a gas analysis showing debtors and creditors pay the same gas (542,535 for `payIn`), a mainnet-readiness note (`MAINNET.md`), and a screenshot script that doubles as an end-to-end test of the deployed site.

## Why FHE is essential (if the form asks)

Netting without encryption is self-defeating: to compute the nets in the open you publish the exact obligation graph Nettle exists to protect. With FHE the contract can check that the books agree and compute every net without anyone, including the operator, seeing a single amount.

## Challenges (if the form asks)

- **Proving agreement without revealing it:** both sides of every debt are compared under encryption, and the round's public result is a single bit, so observers learn only that a round failed, not which pair caused it.
- **Settlement that leaks nothing:** a confidential token transfer that fails moves zero instead of reverting, so Nettle collects every pay-in first, reveals one "everyone paid" bit, then pays out or refunds.
- **Debugging decryption on testnet:** what looked like a Zama relayer outage turned out to be our machine's clock running 28.5 hours slow, which expired every decryption permit. We fixed the permits to use chain time and corrected the README in public.

## What's next (if the form asks)

Resubmission after a mismatch, a professional audit, and a production ERC-7984 stablecoin, as listed in `MAINNET.md`.
