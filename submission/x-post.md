# X post introducing the product

Post one of these from your own account. X counts every link as 23 characters; the counts below use that rule.

**Before posting:** open `@BNBCHAIN` and `@zama_fhe` on X to confirm they are the right accounts, and add any hashtag or handle the hackathon asks for. Then paste the post's URL into `submission/form.md` and the HackQuest form.

## Short version (279 of 280 characters)

```
Introducing Nettle: confidential netting for trading desks on @BNBCHAIN.

Desks submit encrypted books, @zama_fhe FHE nets them, and each desk sees only its own net.

Testnet: $4.2M owed, $180k moved, nobody learned who owed whom.

https://nettle-orpin.vercel.app
https://youtu.be/cNwzo2qFvQ0
```

It is at the limit: adding a hashtag means trimming a few words elsewhere.

## Long version (832 characters, needs an account that allows long posts)

```
Introducing Nettle: confidential multilateral netting for trading desks, built on @BNBCHAIN with @zama_fhe.

Desks that trade with each other end every period owing in both directions. Settle each debt on a public chain and every desk's book is on the explorer: whom it owes, how much, and whether it's short of cash.

Nettle nets those debts without publishing them:
• each desk submits its books encrypted
• the contract checks both sides agree and computes every net on ciphertext
• each desk pays in or is paid out once, in a confidential token
• only each desk can decrypt its own net

Live on BSC testnet: five desks owed each other $4.2M. Nettle settled it by moving $180k, and no desk, observer or block explorer learned who owed whom.

Try it, no wallet needed: https://nettle-orpin.vercel.app
Video (2:54): https://youtu.be/cNwzo2qFvQ0
```

Every figure matches the README. Leave the repo link out until the repo is public.
