# X thread introducing the product

The Zama track asks for "an X thread or article introducing the project"; HackQuest asks for the X post's link. Post this as a thread from your own account (reply to each post with the next), then paste the **first post's** URL into `submission/form.md` and the HackQuest form.

Counts use X's rule (every link counts as 23 characters); each post is under 280.

**Before posting:** open `@BNBCHAIN` and `@zama_fhe` on X to confirm they are the right accounts. No hashtag or handle is required by the rules.

## 1/4 (234)

```
Introducing Nettle: confidential netting for trading desks, on @BNBCHAIN with @zama_fhe.

Five desks owed each other $4.2M. Nettle settled it on testnet by moving $180k, and no desk, observer or block explorer learned who owed whom. 🧵
```

## 2/4 (259)

```
Desks that trade with each other end every period owing in both directions. Settle each debt on a public chain and every book is on the explorer: whom a desk owes, how much, and whether it's short of cash.

That's everything a rival needs to trade against it.
```

## 3/4 (270)

```
How Nettle works, with FHE:
• each desk submits its books encrypted
• the contract checks both sides of every debt agree, and computes each net on ciphertext
• every desk pays in once and is paid out once, in a confidential token
• each desk can decrypt only its own net
```

## 4/4 (183)

```
It's live on BSC testnet. Try it with no wallet: decrypt desk A's net, then watch its key get refused on desk B's.

Demo: https://nettle-orpin.vercel.app
Video (2:54): https://youtu.be/cNwzo2qFvQ0
```

Every figure matches the README. Add the repo link as a reply once the repo is public.
