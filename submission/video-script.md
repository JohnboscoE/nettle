# Video script (2:54)

**Watch: https://youtu.be/cNwzo2qFvQ0**

The submission video, scene by scene: what the narrator says and what is on screen. The picture is a real recording of the deployed site (https://nettle-orpin.vercel.app) reading BSC testnet and the Zama relayer; nothing is mocked except the opening illustration, which is labelled as one. Waits on the relayer were cut, and every cut is marked on screen with how long it was (for example "cut · N s for the Zama relayer to decrypt desk A's net").

Rendered 2026-12-23. How it was made, and how to rebuild it, is in [`video/README.md`](video/README.md).

| Start | Scene | On screen | Narration |
|---|---|---|---|
| 0:00 | The problem | Illustration: the demo round's eight debts as public transfers, then what a rival learns (A, B and D are short) | Trading desks that deal with each other end every period owing in both directions. Settle each debt on a public chain, and every transfer, amount and counterparty lands on the block explorer. A rival who reads your book knows whom you owe, how much, and whether you're short of cash. That's everything they need to trade against you. |
| 0:21 | The result | Site hero: $4.2M gross, $180k net | Nettle settles those debts without publishing them. In this round, five desks owed each other four point two million dollars. Nettle settled it on BNB Chain testnet by moving one hundred and eighty thousand, four point three percent of gross. No desk, observer or block explorer learned who owed whom. |
| 0:43 | How it works | "How netting works": the loop cancels ("nothing moves"), then the gross and net tables | Each desk submits its debts encrypted with Zama's fully homomorphic encryption. Both sides report every debt, and the contract compares them without decrypting. If any pair disagrees, the round fails and nothing moves. If all agree, the contract computes each desk's net on ciphertext. Every desk pays in once and is paid out once, in a confidential token, so even the transfers don't show who owed. |
| 1:09 | Live rounds | Rounds: round 0 Settled, round 1 Failed, phases read from the contract | These rounds are live on BNB Chain testnet. Round zero settled. In round one, desk C entered one debt a single millionth of a dollar off. Reconciliation failed on chain, and no net was computed or moved. |
| 1:25 | Desk A | Desk switcher: "You owe $80,000", then desk B's net refused, with the SDK's answer verbatim | Switch to desk A. With desk A's key, Zama's relayer decrypts its net: it owes eighty thousand dollars. Ask for desk B's net with the same key, and it's refused. These demo keys are public on purpose. What protects each net is the access list on chain, not a secret key. |
| 1:45 | Failed round, desk B | Round 1, desk B: "B→C disagreed" | In the failed round, desk B sees which of its own pairs disagreed, B to C, and nothing about anyone else's. |
| 1:54 | Public results | Verify: books reconcile, everyone paid, $4,200,000, $180,000 (no wallet) | With no wallet at all, anyone can read the public results: four point two million gross and one hundred and eighty thousand moved, decrypted with signatures from Zama's key management service. |
| 2:08 | The attacker | Privacy model: the attacker table, "Same gas: pay-in cost 542,535…" | Nettle is built against that rival watching the chain. Even gas gives nothing away: paying in cost five hundred and forty-two thousand gas whether a desk owed or was owed. Every attack, and what it gets, is listed with its evidence. |
| 2:24 | Live audit | Audit, LIVE · chain 97: each desk 14 / 14, Outsiders: 0 | You don't have to trust this page. The audit reads the access list events live from BSC testnet: seventy decrypt grants, all to the five desks, and zero to outsiders. |
| 2:37 | Close | Title card: Nettle, the three facts, nettle-orpin.vercel.app | Without encryption, netting would publish the very graph it exists to protect. Nettle: confidential netting for trading desks, on BNB Chain with Zama. Every transaction is linked from the README. Try it yourself at the link on screen. |

Every figure above matches the README: $4,200,000 gross, $180,000 net (4.3%), desk A −$80,000, round 1 off by one unit (0.000001 tUSD), pay-in gas 542,535 for desks B, C and D, 70 grants, 0 to outsiders.
