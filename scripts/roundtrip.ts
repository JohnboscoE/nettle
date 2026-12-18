// Day-1 relayer round-trip: encrypt 42 for OpProbe, store it, user-decrypt it back.
// Needs a funded DEPLOYER_PK and the deployed OpProbe address (PROBE_ADDRESS, from script/Probe.s.sol output).
//   npx tsx scripts/roundtrip.ts
import "dotenv/config";
import { createPublicClient, createWalletClient, http, toHex, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { BSC_TESTNET_RPC, createFhe, userDecrypt } from "./lib/fhe";

const abi = parseAbi([
  "function store(bytes32 v, bytes proof)",
  "function stored(address) view returns (bytes32)",
]);

function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing env ${name}`);
  return v;
}

async function main() {
  const pk = need("DEPLOYER_PK") as Hex;
  const probe = need("PROBE_ADDRESS") as Address;
  const { instance, account } = await createFhe(pk);

  const input = instance.createEncryptedInput(probe, account);
  input.add64(42n);
  const { handles, inputProof } = await input.encrypt();

  const transport = http(BSC_TESTNET_RPC);
  const pub = createPublicClient({ chain: bscTestnet, transport });
  const wallet = createWalletClient({ chain: bscTestnet, transport, account: privateKeyToAccount(pk) });

  const hash = await wallet.writeContract({
    address: probe,
    abi,
    functionName: "store",
    args: [toHex(handles[0]!), toHex(inputProof)],
  });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`store reverted: ${hash}`);

  const handle = await pub.readContract({ address: probe, abi, functionName: "stored", args: [account] });
  const clear = await userDecrypt(instance, pk, probe, handle);
  if (clear !== 42n) throw new Error(`roundtrip mismatch: ${String(clear)}`);
  console.log(`roundtrip ok: ${clear}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
