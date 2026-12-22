# Prior art

The hackathon asks entrants to identify prior work and describe what is new. This note covers the Zama projects and bounties relevant to Nettle, and what each one does and does not do. Until 2026-12-22 it relied on the build brief alone. On that date we read the repositories of the confidential-finance winners of Zama Developer Program Seasons 1 to 4 (reading only; none of their code is in this repository), which corrected one claim below.

## Confidential lending

- **Ghostlend** (Zama Season 3, Builder track 2nd, `Himess/ghostlend`): confidential lending and leverage. It also contains **GhostGate**, the one piece of netting among prior winners: encrypted deposit intents are netted against withdrawal intents inside the pool, and only the net direction and amount cross to the public vault. That nets one pool's two flows, with no counterparties and nothing to reconcile. Nettle nets obligations between independent desks, checks both sides of every pair, and settles each desk's own net.
- **null402** (PL Genesis): agentic confidential lending.

Both encrypt borrower positions. Both read prices from a public oracle. Neither is about clearing obligations between parties.

## Sealed-bid auctions

- **Zama Bounty Season 7** commissioned a confidential single-price auction. Implementations exist from Palra, RegisGraptin and 0xalexbel.

This is a different problem: a single clearing price for one auction. It is not a netting of obligations between parties.

## Nearest neighbours in this hackathon

- **`zaku`** (`RaphaelC4/zaku`, Zama track): a bilateral dark pool for naira/USDT on BSC testnet. It matches orders between two sides; Nettle nets obligations that already exist across many parties. Bilateral matching, not multilateral netting, and the closest entry we know of.
- **`SQKhanh/hq-ciphersettle`** (NEAR Intents track): a B2B invoice and settlement router. A different track and a different mechanism.

## More sealed-bid auctions in this field

Six sealed-bid entries name this hackathon: `sealedbid-bsc`, `veilclear`, `sealed-bid-fhe`, `blindbid-zama-bnb`, `bidseal-bnb-privacy`, and `sealedlaunch` (on Flap). Like the Season 7 bounty, they solve one clearing price for one auction, not netting between parties. We know them only from the build brief's field survey of 19 December.

## Confidential trading venues

- **Confidential Buybacks** (prior Zama winner): a dark-pool venue.

A dark pool hides orders while trades are matched. Nettle starts after trading: it takes obligations that already exist between desks and reduces them to the minimum set of payments. The two are complementary, not overlapping.

## Settlement layers

- **Tessera** (Zama Season 2, `martinvibes/Tessera`): a private settlement layer for institutions swapping tokenized real-world assets. It settles bilateral swaps; it does not net obligations that already exist. When we read it, its contracts had no decryption or reveal flow.
- **ZamaDrop** (Zama Season 2 special bounty): proves under encryption that per-recipient allocations sum to a public total. Nettle's published `totalGross` is a similar public aggregate over private entries, applied to obligations instead of an airdrop.

## Payments, payroll and token tooling

- **DripPay** (payroll)
- **PrivacyPad** (private launchpad)
- **Cifra** (invoice factoring)
- **AttestRail** (compliance attestations)
- **Vesper** and **Blackout** (token wrappers)

These cover payroll, launchpads, invoice factoring, attestations and token wrapping. Multilateral netting is not among them.

## What is new in Nettle

Netting appears once among prior Zama winners, as Ghostlend's GhostGate (one pool's deposits against its withdrawals). Multilateral netting of obligations between independent parties, with two-sided reconciliation, is absent from both the prior winner set and the current hackathon field, as far as we found. **Correction, 2026-12-22:** this section previously said netting itself was absent from the prior winners; reading Ghostlend's code showed otherwise. Specifically:

1. **FHE applied to multilateral clearing.** Obligations between 4 to 8 desks are submitted encrypted and netted under encryption. Only each desk's own net is decryptable by that desk.
2. **Two-sided encrypted reconciliation.** Debtor and creditor each report every pair. The contract checks under encryption that both sides agree, and publishes one bit (all books match). A single mismatch fails the round, and only the two desks involved can see which of their own pairs disagreed. This stops either side from lying undetectably.
3. **Direction-hiding pool settlement.** Every member pays into a pool and is paid out of it, a net creditor paying an encrypted zero and a net debtor receiving one. The token events look the same for every member, so settlement does not reveal who was a debtor or a creditor.

Netting without FHE is self-defeating — it would publish the exact graph the product exists to protect. Confidential payroll, by contrast, is still payroll when made public. Nettle cannot be built any other way, which is the Zama track's test of whether confidentiality is essential.

What Nettle does not claim: it is not a new token, an escrow, or a payments app, and it reuses the OpenZeppelin ERC-7984 confidential token standard for settlement rather than inventing one. What it leaks, and how that is tested, is in `LEAKAGE.md`; what it would need on mainnet is in `MAINNET.md`.
