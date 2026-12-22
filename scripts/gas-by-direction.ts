// Does gas reveal who was a debtor? Reads the receipts recorded for round 0 on chain 97 and compares, for each
// per-member step after submission, the gas paid by net debtors and net creditors. Offline: no RPC, no keys.
//   npx tsx scripts/gas-by-direction.ts
// Exit 1 if, among the callers between the first and the last, any gas figure is paid only by one side.
import { readFileSync } from "node:fs";
import { demoMatrix } from "./demo-matrix";

const dep = JSON.parse(readFileSync("deployments/97.json", "utf8"));
const round = dep.rounds.find((r: { kind: string }) => r.kind === "settled");
const n = demoMatrix.length;
const net = (i: number) => demoMatrix.reduce((s, row, j) => s + row[i] - demoMatrix[i][j], 0n); // > 0: owed to desk i
const deskOf = (subject: string) =>
  dep.desks.findIndex((d: { address: string }) => subject.toLowerCase().startsWith(d.address.toLowerCase()));

let leaks = 0;
console.log(`round ${round.id}, ${n} desks; debtors: ${[...Array(n).keys()].filter((i) => net(i) < 0n).map((i) => "ABCDE"[i]).join(", ")}\n`);
for (const action of ["reconcileRow", "computeNet", "payIn", "payOut"]) {
  const txs = round.txs
    .filter((t: { action: string }) => t.action === action)
    .sort((a: { block: number }, b: { block: number }) => a.block - b.block);
  const rows = txs.map((t: { subject: string; gasUsed: number }, k: number) => {
    const i = deskOf(t.subject);
    return { desk: "ABCDE"[i], side: net(i) < 0n ? "debtor" : "creditor", gas: t.gasUsed, edge: k === 0 ? "first" : k === txs.length - 1 ? "last" : "" };
  });
  const middle = rows.filter((r: { edge: string }) => !r.edge);
  const bySide = (s: string) => new Set(middle.filter((r: { side: string }) => r.side === s).map((r: { gas: number }) => r.gas));
  const d = bySide("debtor"), c = bySide("creditor");
  const oneSided = [...d].filter((g) => !c.has(g)).concat([...c].filter((g) => !d.has(g)));
  const verdict = d.size && c.size ? (oneSided.length ? `LEAK: ${oneSided.join(", ")} paid by one side only` : "same gas for both sides") : "only one side in the middle: no comparison";
  if (oneSided.length && d.size && c.size) leaks++;
  console.log(`${action.padEnd(13)} ${rows.map((r: { desk: string; side: string; gas: number; edge: string }) => `${r.desk} ${r.side} ${r.gas.toLocaleString("en-US")}${r.edge ? ` (${r.edge})` : ""}`).join(" | ")}`);
  console.log(`${"".padEnd(13)} -> ${verdict}`);
}
console.log(`\nThe first and last calls of each step are reported but not compared: their position in the order is public, and they do one-off work.`);
process.exit(leaks ? 1 : 0);
