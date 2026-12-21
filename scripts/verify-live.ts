// Re-checks the seeded rounds on BSC testnet against the relayer and the chain. Read-only: sends no transactions.
//   npx tsx scripts/verify-live.ts            (needs DESK1_PK and DESK2_PK: the public demo desk keys)
// Writes docs/decryption-refusal.md with the verbatim refusal when desk B asks for desk A's net.
import "dotenv/config";
import { readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, http, type Abi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { BSC_TESTNET_RPC, createFhe, userDecrypt } from "./lib/fhe";
import { GROSS, NET } from "./demo-matrix";

const PHASES = ["Proposed", "Submitting", "Reconciling", "RevealPending", "Netting", "PayingIn", "PaymentRevealPending",
  "PayingOut", "Refunding", "Settled", "Unwound", "Failed"];
const dep = JSON.parse(readFileSync("deployments/97.json", "utf8"));
const abi = JSON.parse(readFileSync("out/Nettle.sol/Nettle.json", "utf8")).abi as Abi;
const pub = createPublicClient({ chain: bscTestnet, transport: http(BSC_TESTNET_RPC, { retryCount: 8, retryDelay: 1500 }) });
const read = <T>(functionName: string, args: unknown[]) =>
  pub.readContract({ address: dep.nettle as Address, abi, functionName, args }) as Promise<T>;
const key = (n: string) => { const v = process.env[n]; if (!v) throw new Error(`missing env ${n}`); return v as Hex; };

let failures = 0;
const check = (name: string, ok: boolean, detail: string) => {
  if (!ok) failures++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}: ${detail}`);
};

async function main() {
  const settled = dep.rounds.find((r: { kind: string }) => r.kind === "settled");
  const failed = dep.rounds.find((r: { kind: string }) => r.kind === "failed");
  const p0 = PHASES[Number(await read<number>("phaseOf", [BigInt(settled.id)]))];
  const p1 = PHASES[Number(await read<number>("phaseOf", [BigInt(failed.id)]))];
  check(`round ${settled.id} phase`, p0 === "Settled", p0);
  check(`round ${failed.id} phase`, p1 === "Failed", p1);

  const { instance } = await createFhe(key("DESK1_PK"));
  const [g, n] = await read<[Hex, Hex]>("totalsOf", [BigInt(settled.id)]);
  const totals = await instance.publicDecrypt([g, n]);
  const gross = BigInt(totals.clearValues[g] as bigint), net = BigInt(totals.clearValues[n] as bigint);
  check("public totals", gross === GROSS && net === NET, `gross ${gross} net ${net} (expected ${GROSS} / ${NET})`);

  const deskA = privateKeyToAccount(key("DESK1_PK")).address;
  const [debitA, creditA] = await read<[Hex, Hex]>("netOf", [BigInt(settled.id), deskA]);
  const ownDebit = await userDecrypt(instance, key("DESK1_PK"), dep.nettle, debitA);
  const ownCredit = await userDecrypt(instance, key("DESK1_PK"), dep.nettle, creditA);
  check("desk A reads its own net", ownDebit === 80_000_000_000n && ownCredit === 0n, `netDebit ${ownDebit} netCredit ${ownCredit}`);

  let refusal = "";
  try {
    const v = await userDecrypt(instance, key("DESK2_PK"), dep.nettle, debitA);
    check("desk B refused desk A's net", false, `relayer RETURNED a value: ${String(v)}`);
  } catch (e) {
    const err = e as Error & { cause?: unknown };
    refusal = [`name: ${err.name}`, `message: ${err.message}`, err.cause ? `cause: ${JSON.stringify(err.cause, null, 2)}` : ""]
      .filter(Boolean).join("\n");
    check("desk B refused desk A's net", true, err.message.split("\n")[0]);
  }
  if (refusal) {
    writeFileSync("docs/decryption-refusal.md", `# A real decryption refusal

Recorded ${new Date().toISOString().slice(0, 10)} by \`npx tsx scripts/verify-live.ts\` on BSC testnet (chain 97).

Desk B (\`${privateKeyToAccount(key("DESK2_PK")).address}\`) signed a valid user-decryption request for desk A's
\`netDebit\` handle in round ${settled.id} of Nettle \`${dep.nettle}\`:

\`\`\`
${debitA}
\`\`\`

The refusal, verbatim:

\`\`\`
${refusal}
\`\`\`

Desk A asked for the same handle with its own key in the same run and got \`${ownDebit}\` (80,000 tUSD, 6 decimals).

## Where the refusal comes from

The relayer SDK (\`@zama-fhe/relayer-sdk\` 0.4.5) checks the on-chain ACL before it sends a user-decryption request.
It calls \`persistAllowed(handle, user)\` on the chain-97 ACL contract
(\`0x9Adac873Ae2f737AF011f0778305Cff0B220ac36\`), and that call returned \`false\` for desk B. So this refusal is the
on-chain ACL's answer, read live. It is not a response from Zama's relayer or KMS: the request never reached them.
The KMS applies the same ACL check on its side. This run did not exercise that path, because doing so would mean
bypassing the SDK.

Anyone can repeat the check with one call (it returns \`false\`):

\`\`\`
cast call 0x9Adac873Ae2f737AF011f0778305Cff0B220ac36 "persistAllowed(bytes32,address)(bool)" ${debitA} ${privateKeyToAccount(key("DESK2_PK")).address} --rpc-url https://bsc-testnet-rpc.publicnode.com
\`\`\`
`);
  }
  console.log(failures ? `${failures} check(s) failed` : "all live checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
