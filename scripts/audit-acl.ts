// Re-run the ACL audit.
//   npx tsx scripts/audit-acl.ts --file web/src/audit/recorded-31337.json
//   BSC_TESTNET_RPC=https://97.rpc.thirdweb.com npx tsx scripts/audit-acl.ts --live --round 0
//   (use an RPC that keeps old logs: publicnode prunes them within hours; thirdweb serves them in 1,000-block ranges)
import { readFileSync, existsSync } from "node:fs";
import { createPublicClient, http, type Address } from "viem";
import { bscTestnet } from "viem/chains";
import { runAudit, type AuditInput } from "../web/src/audit/aclAudit.ts";
import { ACL_ADDRESS_97, fetchLiveAuditInput } from "../web/src/audit/live.ts";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(name);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function loadInput(): Promise<AuditInput> {
  const file = arg("--file");
  if (file) return JSON.parse(readFileSync(file, "utf8")) as AuditInput;
  if (process.argv.includes("--live")) {
    const round = Number(arg("--round") ?? "0");
    const path = "deployments/97.json";
    if (!existsSync(path)) {
      throw new Error(`${path} not found: the Nettle contracts are not deployed to BSC testnet (chain 97) yet.`);
    }
    const d = JSON.parse(readFileSync(path, "utf8"));
    const rpc = process.env.BSC_TESTNET_RPC;
    if (!rpc) throw new Error("set BSC_TESTNET_RPC");
    const client = createPublicClient({ chain: bscTestnet, transport: http(rpc) });
    const r = d.rounds?.[round] ?? {};
    const latest = await client.getBlockNumber();
    return fetchLiveAuditInput({
      client: client as never,
      acl: ACL_ADDRESS_97,
      nettle: d.nettle as Address,
      token: d.token as Address,
      round,
      members: (r.members ?? d.members ?? d.desks?.map((x: { address: Address }) => x.address)) as Address[],
      publishTotals: r.publishTotals ?? d.publishTotals ?? true,
      fromBlock: BigInt(r.fromBlock ?? d.deployBlock ?? 0),
      toBlock: BigInt(r.toBlock ?? latest),
    });
  }
  throw new Error("usage: --file <json> | --live --round <r>");
}

async function main() {
  const input = await loadInput();
  const res = runAudit(input);
  console.log(`source=${input.source} chain=${input.chainId} round=${input.round} nettle=${input.nettle}`);
  console.log("member".padEnd(44) + "grants".padStart(7) + "expected".padStart(10) + "  ok");
  for (const m of res.members) {
    console.log(m.member.padEnd(44) + String(m.count).padStart(7) + String(m.expected).padStart(10) + (m.ok ? "  ✓" : "  ✗"));
  }
  console.log(`\ndistinct (handle, EOA) pairs: ${res.totalPairs}`);
  console.log(`outsiders: ${res.outsiders.length}`);
  console.log(`contract-account grants (informational): ${res.contractGrants.length}`);
  console.log(`\npublic handles (${res.publicHandles.length}):`);
  for (const h of res.publicHandles) console.log("  " + h);
  console.log("\nrules:");
  for (const v of res.verdicts) console.log(`  ${v.ok ? "✓" : "✗"} ${v.rule}: ${v.detail}`);
  process.exit(res.ok ? 0 : 1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
