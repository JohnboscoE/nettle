# A real decryption refusal

Recorded 2026-12-21 by `npx tsx scripts/verify-live.ts` on BSC testnet (chain 97).

Desk B (`0x6DDB7ceE8dfCaEfD9137BA1015CB9B72dD8641FF`) signed a valid user-decryption request for desk A's
`netDebit` handle in round 0 of Nettle `0xf81Dd583820Ba69Ec8E5cef4C326b6dA7aD9D6A2`:

```
0x2eeb3630f8fa0aa5b1c7a1e5093a888d8c7359997dff00000000000000610500
```

The refusal, verbatim:

```
name: Error
message: User address 0x6DDB7ceE8dfCaEfD9137BA1015CB9B72dD8641FF is not authorized to user decrypt handle 0x2eeb3630f8fa0aa5b1c7a1e5093a888d8c7359997dff00000000000000610500!
```

Desk A asked for the same handle with its own key in the same run and got `80000000000` (80,000 tUSD, 6 decimals).

## Where the refusal comes from

The relayer SDK (`@zama-fhe/relayer-sdk` 0.4.5) checks the on-chain ACL before it sends a user-decryption request.
It calls `persistAllowed(handle, user)` on the chain-97 ACL contract
(`0x9Adac873Ae2f737AF011f0778305Cff0B220ac36`), and that call returned `false` for desk B. So this refusal is the
on-chain ACL's answer, read live. It is not a response from Zama's relayer or KMS: the request never reached them.
The KMS applies the same ACL check on its side. This run did not exercise that path, because doing so would mean
bypassing the SDK.

Anyone can repeat the check with one call (it returns `false`):

```
cast call 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36 "persistAllowed(bytes32,address)(bool)" 0x2eeb3630f8fa0aa5b1c7a1e5093a888d8c7359997dff00000000000000610500 0x6DDB7ceE8dfCaEfD9137BA1015CB9B72dD8641FF --rpc-url https://bsc-testnet-rpc.publicnode.com
```
