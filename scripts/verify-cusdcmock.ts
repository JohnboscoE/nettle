// Re-checks the round that settled in the hackathon's cUSDCMock (deployments/97-cusdcmock.json). Read-only.
//   npx tsx scripts/verify-cusdcmock.ts        (needs DESK1_PK … DESK5_PK: the public demo desk keys)
// Beyond the phase, the public totals and desk A's net, it checks that the money really moved in a token we do not
// control: every desk wrapped the same 1,000,000 cUSDCMock, so each desk's own decrypted balance must now be
// 1,000,000 + its net (debtors below, creditors above).
import "dotenv/config";
import { readFileSync } from "node:fs";
import { createPublicClient, http, parseAbi, formatUnits, type Abi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { BSC_TESTNET_RPC, createFhe, userDecrypt } from "./lib/fhe";
import { GROSS, NET, demoMatrix } from "./demo-matrix";

const PHASES = ["Proposed", "Submitting", "Reconciling", "RevealPending", "Netting", "PayingIn", "PaymentRevealPending",
  "PayingOut", "Refunding", "Settled", "Unwound", "Failed"] as const;
const WRAPPED = 1_000_000n * 1_000_000n;
const dep = JSON.parse(readFileSync("deployments/97-cusdcmock.json", "utf8"));
const abi = JSON.parse(readFileSync("out/Nettle.sol/Nettle.json", "utf8")).abi as Abi;
const tokenAbi = parseAbi(["function confidentialBalanceOf(address) view returns (bytes32)", "function symbol() view returns (string)"]);
const pub = createPublicClient({ chain: bscTestnet, transport: http(BSC_TESTNET_RPC, { retryCount: 8, retryDelay: 1500 }) });
const read = <T>(functionName: string, args: unknown[]) =>
  pub.readContract({ address: dep.nettle as Address, abi, functionName, args }) as Promise<T>;
const key = (n: string) => { const v = process.env[n]; if (!v) throw new Error(`missing env ${n}`); return v as Hex; };
const keys = ["DESK1_PK", "DESK2_PK", "DESK3_PK", "DESK4_PK", "DESK5_PK"].map(key);

let failures = 0;
const check = (name: string, ok: boolean, detail: string) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${detail}`);
};

async function main() {
  const round = dep.rounds.find((r: { kind: string }) => r.kind === "settled");
  const symbol = await pub.readContract({ address: dep.token, abi: tokenAbi, functionName: "symbol" });
  check("settlement token", symbol === "cUSDCMock", `${symbol} at ${dep.token}`);
  const phase = PHASES[Number(await read<number>("phaseOf", [BigInt(round.id)]))];
  check(`round ${round.id} phase`, phase === "Settled", phase);

  const { instance } = await createFhe(keys[0]);
  const [g, n] = await read<[Hex, Hex]>("totalsOf", [BigInt(round.id)]);
  const totals = await instance.publicDecrypt([g, n]);
  const gross = BigInt(totals.clearValues[g] as bigint), net = BigInt(totals.clearValues[n] as bigint);
  check("public totals", gross === GROSS && net === NET, `gross ${formatUnits(gross, 6)} net ${formatUnits(net, 6)}`);

  for (const [i, k] of keys.entries()) {
    const who = privateKeyToAccount(k).address;
    const expected = WRAPPED + demoMatrix.reduce((s, row) => s + row[i], 0n) - demoMatrix[i].reduce((s, v) => s + v, 0n);
    const handle = await pub.readContract({ address: dep.token, abi: tokenAbi, functionName: "confidentialBalanceOf", args: [who] });
    const bal = BigInt(await userDecrypt(instance, k, dep.token, handle as Hex) as bigint);
    check(`desk ${"ABCDE"[i]} cUSDCMock balance`, bal === expected, `${formatUnits(bal, 6)} (expected ${formatUnits(expected, 6)})`);
  }

  const deskA = privateKeyToAccount(keys[0]).address;
  const [debitA] = await read<[Hex, Hex]>("netOf", [BigInt(round.id), deskA]);
  try {
    await userDecrypt(instance, keys[1], dep.nettle, debitA);
    check("desk B refused desk A's net", false, "the relayer returned a value");
  } catch (e) {
    check("desk B refused desk A's net", true, (e as Error).message.split("\n")[0].slice(0, 120));
  }
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
