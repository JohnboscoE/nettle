// Probe before building on the hackathon's confidential stablecoin (BSC testnet): is cUSDCMock registered, does it wrap
// USDCMock 1:1, and does its encrypted balance decrypt to what was wrapped? Sends three small transactions from the
// deployer (mint 1 USDCMock, approve, wrap 1) and one user decryption. Re-runnable; each run wraps 1 more unit.
//   npx tsx scripts/probe-cusdcmock.ts
import "dotenv/config";
import { createPublicClient, createWalletClient, http, parseAbi, formatUnits, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { BSC_TESTNET_RPC, createFhe, userDecrypt } from "./lib/fhe";

const REGISTRY = "0x84c5B9669b1BA109D31096c64AFEF1473Ac4Db43";
const CUSDC = "0xbD875FBC6048461f703691793049Da082CeF9e78";
const USDC = "0xf468c93b4f9c5fc72698d0674b7c5c61ced124dc";
const ONE = 1_000_000n; // 1.000000 (6 decimals)
const GAS_PRICE = 100_000_000n; // 0.1 gwei

const pk = process.env.DEPLOYER_PK as Hex;
if (!pk) throw new Error("missing env DEPLOYER_PK");
const me = privateKeyToAccount(pk);
const transport = http(BSC_TESTNET_RPC, { retryCount: 8, retryDelay: 1500 });
const pub = createPublicClient({ chain: bscTestnet, transport });
const wallet = createWalletClient({ chain: bscTestnet, transport, account: me });

const registryAbi = parseAbi([
  "function isConfidentialTokenValid(address) view returns (bool)",
  "function getConfidentialTokenAddress(address) view returns (bool, address)",
]);
const erc20 = parseAbi([
  "function mint(address,uint256)", "function approve(address,uint256) returns (bool)",
  "function balanceOf(address) view returns (uint256)", "function symbol() view returns (string)",
]);
const wrapper = parseAbi([
  "function wrap(address,uint256)", "function underlying() view returns (address)", "function rate() view returns (uint256)",
  "function confidentialBalanceOf(address) view returns (bytes32)", "function symbol() view returns (string)",
]);

let failed = false;
const check = (ok: boolean, what: string) => { console.log(`${ok ? "PASS" : "FAIL"}  ${what}`); if (!ok) failed = true; };
async function tx(what: string, address: Hex, abi: typeof erc20 | typeof wrapper, functionName: string, args: unknown[]) {
  const hash = await wallet.writeContract({ address, abi, functionName, args, gasPrice: GAS_PRICE, type: "legacy" } as never);
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 180_000 });
  check(r.status === "success", `${what}  gas ${r.gasUsed}  https://testnet.bscscan.com/tx/${hash}`);
}

async function main() {
  check(await pub.readContract({ address: REGISTRY, abi: registryAbi, functionName: "isConfidentialTokenValid", args: [CUSDC] }),
    "registry: cUSDCMock is a valid confidential token");
  const [found, mapped] = await pub.readContract({ address: REGISTRY, abi: registryAbi, functionName: "getConfidentialTokenAddress", args: [USDC] });
  check(found && mapped.toLowerCase() === CUSDC.toLowerCase(), `registry: USDCMock maps to cUSDCMock (${mapped})`);
  check((await pub.readContract({ address: CUSDC, abi: wrapper, functionName: "underlying" })).toLowerCase() === USDC.toLowerCase(),
    "cUSDCMock wraps USDCMock");
  check((await pub.readContract({ address: CUSDC, abi: wrapper, functionName: "rate" })) === 1n, "wrap rate is 1:1");

  const { instance } = await createFhe(pk);
  const before = await pub.readContract({ address: CUSDC, abi: wrapper, functionName: "confidentialBalanceOf", args: [me.address] });
  const prior = BigInt(before) === 0n ? 0n : BigInt(await userDecrypt(instance, pk, CUSDC, before) as bigint);
  console.log(`      deployer's cUSDCMock before: ${formatUnits(prior, 6)}`);

  await tx("mint 1 USDCMock (public test mint)", USDC, erc20, "mint", [me.address, ONE]);
  await tx("approve cUSDCMock to take 1 USDCMock", USDC, erc20, "approve", [CUSDC, ONE]);
  await tx("wrap 1 USDCMock into cUSDCMock", CUSDC, wrapper, "wrap", [me.address, ONE]);

  const after = await pub.readContract({ address: CUSDC, abi: wrapper, functionName: "confidentialBalanceOf", args: [me.address] });
  const now = BigInt(await userDecrypt(instance, pk, CUSDC, after) as bigint);
  check(now - prior === ONE, `encrypted balance decrypts to ${formatUnits(now, 6)} (+${formatUnits(now - prior, 6)})`);
}

main().then(() => process.exit(failed ? 1 : 0), (e) => { console.error(e); process.exit(1); });
