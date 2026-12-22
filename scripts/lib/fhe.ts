import { createInstance, type FhevmInstance, type FhevmInstanceConfig } from "@zama-fhe/relayer-sdk/node";
import { privateKeyToAccount } from "viem/accounts";
import type { Address, Hex } from "viem";
import { permitWindow } from "../../web/src/fhe/permit";

/**
 * Chain 97 (BSC testnet) relayer-sdk config. relayer-sdk 0.4.5 ships only SepoliaConfig / MainnetConfig
 * (no BSC preset), so the values are spelled out. They are identical to the `bscTestnet` chain in
 * `@zama-fhe/sdk` 3.9.2 and to NETTLE_BRIEF.md section 4. Verify with docs/costs.md "SDK note".
 */
export const BSC_TESTNET_CHAIN_ID = 97;
export const BSC_TESTNET_RPC = process.env.BSC_TESTNET_RPC ?? "https://data-seed-prebsc-1-s1.bnbchain.org:8545";

export const bscTestnetConfig: Omit<FhevmInstanceConfig, "network"> = {
  chainId: BSC_TESTNET_CHAIN_ID,
  gatewayChainId: 10901,
  relayerUrl: "https://relayer.testnet.zama.org",
  aclContractAddress: "0x9Adac873Ae2f737AF011f0778305Cff0B220ac36",
  kmsContractAddress: "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB",
  inputVerifierContractAddress: "0xDd378841F0125656b97818d9d371e1027Df4c424",
  verifyingContractAddressDecryption: "0x5D8BD78e2ea6bbE41f26dFe9fdaEAa349e077478",
  verifyingContractAddressInputVerification: "0x483b9dE06E4E4C7D35CCf5837A1668487406D955",
};

export async function createFhe(privateKey: Hex): Promise<{ instance: FhevmInstance; account: Address }> {
  const account = privateKeyToAccount(privateKey).address;
  const instance = await createInstance({ ...bscTestnetConfig, network: BSC_TESTNET_RPC });
  return { instance, account };
}

/** The latest block's timestamp: the clock the relayer judges a permit by (see permitWindow). */
export async function chainNow(rpc: string = BSC_TESTNET_RPC): Promise<number> {
  const res = await fetch(rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_getBlockByNumber", params: ["latest", false] }),
  });
  return Number(BigInt((await res.json()).result.timestamp));
}

/** User-decrypt one handle of `contract` with the key that owns the ACL permission. */
export async function userDecrypt(
  instance: FhevmInstance,
  privateKey: Hex,
  contract: Address,
  handle: Hex,
): Promise<bigint | boolean | Hex> {
  const account = privateKeyToAccount(privateKey);
  const keypair = instance.generateKeypair();
  const { start: startTimestamp, days: durationDays } = permitWindow(Math.floor(Date.now() / 1000), await chainNow());
  const eip712 = instance.createEIP712(keypair.publicKey, [contract], startTimestamp, durationDays);
  const signature = await account.signTypedData({
    domain: eip712.domain,
    types: { UserDecryptRequestVerification: eip712.types.UserDecryptRequestVerification },
    primaryType: "UserDecryptRequestVerification",
    message: eip712.message,
  } as Parameters<typeof account.signTypedData>[0]);
  const result = await instance.userDecrypt(
    [{ handle, contractAddress: contract }],
    keypair.privateKey,
    keypair.publicKey,
    signature.replace("0x", ""),
    [contract],
    account.address,
    startTimestamp,
    durationDays,
  );
  return result[handle];
}
